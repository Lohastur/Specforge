import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createFixedClock, evaluate, type NormalizedRecord } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { rule } from '../../src/rules/rule-flaky-retry';
import { FC_PARAMS, junkRecordArb, recordsArb, shuffledPairArb } from '../arbitraries';

const run = (records: readonly NormalizedRecord[]) => evaluate(records, [rule], { clock: createFixedClock(0) });

const T0 = Date.parse('2026-10-31T22:00:00Z');

const ci = (
  id: string,
  minute: number,
  jobId: string,
  commitSha: string,
  attempt: number,
  status: 'pass' | 'fail',
): NormalizedRecord => ({
  id,
  timestamp: T0 + minute * 60_000,
  source: 'ci_run',
  payload: { jobId, commitSha, attempt, status, durationMs: 1000 },
});

// Local generator with small pools so same-group collisions are common.
const ciRunArb: fc.Arbitrary<NormalizedRecord> = fc
  .record({
    id: fc.constantFrom('r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8'),
    minute: fc.integer({ min: 0, max: 5 }),
    jobId: fc.constantFrom('j1', 'j2'),
    commitSha: fc.constantFrom('c1', 'c2'),
    attempt: fc.integer({ min: 1, max: 3 }),
    status: fc.constantFrom('pass' as const, 'fail' as const),
  })
  .map((r) => ci(r.id, r.minute, r.jobId, r.commitSha, r.attempt, r.status));

const mixedArb = fc.array(fc.oneof({ arbitrary: ciRunArb, weight: 5 }, junkRecordArb), { maxLength: 30 });
const mixedPairArb = mixedArb.chain((records) =>
  fc.tuple(fc.constant(records), fc.shuffledSubarray(records, { minLength: records.length, maxLength: records.length })),
);

describe('rule-flaky-retry', () => {
  it('emits only non-negative integer weights (15 per flaky group)', () => {
    fc.assert(
      fc.property(fc.oneof(mixedArb, recordsArb), (records) => {
        for (const f of run(records).findings) {
          assert.ok(Number.isSafeInteger(f.severityWeight) && f.severityWeight >= 0);
          assert.equal(f.severityWeight, 15);
        }
      }),
      FC_PARAMS,
    );
  });

  it('is order invariant', () => {
    fc.assert(
      fc.property(mixedPairArb, ([records, shuffled]) => {
        assert.deepStrictEqual(run(shuffled).findings, run(records).findings);
      }),
      FC_PARAMS,
    );
    fc.assert(
      fc.property(shuffledPairArb, ([records, shuffled]) => {
        assert.deepStrictEqual(run(shuffled).findings, run(records).findings);
      }),
      FC_PARAMS,
    );
  });

  it('is deterministic, including the audit hash', () => {
    fc.assert(
      fc.property(mixedArb, (records) => {
        const a = run(records);
        const b = run(records);
        assert.deepStrictEqual(b, a);
        assert.equal(b.auditEntry.hash, a.auditEntry.hash);
      }),
      FC_PARAMS,
    );
  });

  it('ignores records with the wrong source and never throws on them', () => {
    const wrongSource = ciRunArb.map((r) => ({ ...r, source: 'other' }));
    fc.assert(
      fc.property(fc.array(wrongSource, { maxLength: 20 }), (records) => {
        assert.equal(run(records).findings.length, 0);
      }),
      FC_PARAMS,
    );
  });

  it('skips ci_run records with missing or mistyped fields', () => {
    const bad = (payload: Record<string, unknown>): NormalizedRecord => ({ id: 'x', timestamp: T0, source: 'ci_run', payload });
    const records = [
      ci('a', 0, 'j', 'c', 1, 'fail'),
      bad({ jobId: 'j', commitSha: 'c', attempt: '2', status: 'pass' }),
      bad({ jobId: 'j', commitSha: 'c', attempt: 2, status: 'ok' }),
      bad({ jobId: 7, commitSha: 'c', attempt: 2, status: 'pass' }),
      bad({}),
    ];
    expect(run(records).findings).toHaveLength(0);
  });

  it('flags fail then pass on the same commit, with the documented evidence', () => {
    const { findings } = run([
      ci('a', 0, 'e2e-checkout', '9f3c2e1', 1, 'fail'),
      ci('b', 2, 'e2e-checkout', '9f3c2e1', 2, 'fail'),
      ci('c', 4, 'e2e-checkout', '9f3c2e1', 3, 'pass'),
    ]);
    expect(findings).toHaveLength(1);
    const f = findings[0]!;
    expect(f.severityWeight).toBe(15);
    expect(f.recordIds).toEqual(['a', 'b', 'c']);
    expect(f.evidence).toEqual({
      jobId: 'e2e-checkout',
      commitSha: '9f3c2e1',
      failures: 2,
      attempts: 3,
      firstFailAt: '2026-10-31T22:00:00.000Z',
      passedAt: '2026-10-31T22:04:00.000Z',
    });
    expect(f.explanation).toBe(
      'e2e-checkout failed 2 times on commit 9f3c2e1 then passed on attempt 3 (2026-10-31T22:04:00.000Z): flaky.',
    );
  });

  it('is not flaky when all pass, all fail, or a pass is followed by a fail', () => {
    expect(run([ci('a', 0, 'j', 'c', 1, 'pass'), ci('b', 1, 'j', 'c', 2, 'pass')]).findings).toHaveLength(0);
    expect(run([ci('a', 0, 'j', 'c', 1, 'fail'), ci('b', 1, 'j', 'c', 2, 'fail')]).findings).toHaveLength(0);
    expect(run([ci('a', 0, 'j', 'c', 1, 'pass'), ci('b', 1, 'j', 'c', 2, 'fail')]).findings).toHaveLength(0);
  });

  it('does not join a failure and a pass across different commits or jobs', () => {
    expect(run([ci('a', 0, 'j', 'c1', 1, 'fail'), ci('b', 1, 'j', 'c2', 1, 'pass')]).findings).toHaveLength(0);
    expect(run([ci('a', 0, 'j1', 'c', 1, 'fail'), ci('b', 1, 'j2', 'c', 2, 'pass')]).findings).toHaveLength(0);
  });
});
