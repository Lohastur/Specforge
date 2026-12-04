import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createFixedClock, evaluate, type NormalizedRecord } from '@specforge/skeleton-core';
import { describe, it } from 'vitest';
import { rule } from '../../src/rules/rule-flaky-retry';
import { FC_PARAMS } from '../arbitraries';

const run = (records: readonly NormalizedRecord[]) => evaluate(records, [rule], { clock: createFixedClock(0) });

const T0 = Date.UTC(2026, 9, 31, 22, 0, 0);

const ci = (id: string, minute: number, jobId: string, commitSha: string, attempt: number, status: unknown): NormalizedRecord => ({
  id,
  timestamp: T0 + minute * 60_000,
  source: 'ci_run',
  payload: { jobId, commitSha, attempt, status, durationMs: 1000 },
});

// Small pools so same-group collisions and timestamp ties are common. Ids are unique per record.
const validBodyArb = fc.record({
  minute: fc.integer({ min: 0, max: 4 }),
  jobId: fc.constantFrom('j1', 'j2'),
  commitSha: fc.constantFrom('c1', 'c2'),
  attempt: fc.integer({ min: 1, max: 3 }),
  status: fc.constantFrom('pass', 'fail'),
});

const junkBodyArb = fc.oneof(
  fc.record({ minute: fc.integer({ min: 0, max: 4 }), source: fc.constantFrom('event', 'other'), payload: fc.constant({ jobId: 'j1', commitSha: 'c1', attempt: 1, status: 'fail' }) }),
  fc.record({ minute: fc.integer({ min: 0, max: 4 }), source: fc.constant('ci_run'), payload: fc.constantFrom<Record<string, unknown>>({}, { jobId: 'j1' }, { jobId: 'j1', commitSha: 'c1', attempt: '1', status: 'fail' }, { jobId: 'j1', commitSha: 'c1', attempt: 1, status: 'flaky' }, { jobId: 7, commitSha: 'c1', attempt: 1, status: 'pass' }) }),
);

const recordsArb: fc.Arbitrary<NormalizedRecord[]> = fc
  .array(fc.oneof({ arbitrary: validBodyArb.map((b) => ({ kind: 'ci' as const, b })), weight: 5 }, junkBodyArb.map((b) => ({ kind: 'junk' as const, b }))), { maxLength: 30 })
  .map((items) =>
    items.map((item, i): NormalizedRecord =>
      item.kind === 'ci'
        ? ci(`r${i}`, item.b.minute, item.b.jobId, item.b.commitSha, item.b.attempt, item.b.status)
        : { id: `r${i}`, timestamp: T0 + item.b.minute * 60_000, source: item.b.source, payload: item.b.payload },
    ),
  );

const shuffledPairArb = recordsArb.chain((records) =>
  fc.tuple(fc.constant(records), fc.shuffledSubarray(records, { minLength: records.length, maxLength: records.length })),
);

describe('rule-flaky-retry', () => {
  it('emits only non-negative integer weights (15 per flaky group)', () => {
    fc.assert(
      fc.property(recordsArb, (records) => {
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
      fc.property(shuffledPairArb, ([records, shuffled]) => {
        assert.deepStrictEqual(run(shuffled).findings, run(records).findings);
      }),
      FC_PARAMS,
    );
  });

  it('is deterministic, including the audit hash', () => {
    fc.assert(
      fc.property(recordsArb, (records) => {
        const a = run(records);
        const b = run(records);
        assert.deepStrictEqual(b, a);
        assert.equal(b.auditEntry.hash, a.auditEntry.hash);
      }),
      FC_PARAMS,
    );
  });

  it('never throws on junk and finds nothing in it', () => {
    const junkOnly = fc.array(junkBodyArb, { maxLength: 20 }).map((items) =>
      items.map((b, i): NormalizedRecord => ({ id: `j${i}`, timestamp: T0 + b.minute * 60_000, source: b.source, payload: b.payload })),
    );
    fc.assert(
      fc.property(junkOnly, (records) => {
        assert.deepStrictEqual(run(records).findings, []);
      }),
      FC_PARAMS,
    );
  });

  it('flags a fail followed by a pass on the same commit', () => {
    const { findings } = run([ci('a', 0, 'e2e', 'abc', 1, 'fail'), ci('b', 1, 'e2e', 'abc', 2, 'fail'), ci('c', 2, 'e2e', 'abc', 3, 'pass')]);
    assert.equal(findings.length, 1);
    assert.equal(findings[0]!.severityWeight, 15);
    assert.deepStrictEqual(findings[0]!.recordIds, ['a', 'b', 'c']);
    assert.equal(findings[0]!.evidence.failures, 2);
    assert.equal(findings[0]!.evidence.attempts, 3);
    assert.equal(findings[0]!.explanation, 'e2e failed 2 times on commit abc then passed on attempt 3 (2026-10-31T22:02:00.000Z): flaky.');
  });

  it('does not flag all passes, all fails, a pass then a fail, or fail/pass across commits', () => {
    assert.equal(run([ci('a', 0, 'j', 'c1', 1, 'pass'), ci('b', 1, 'j', 'c1', 2, 'pass')]).findings.length, 0);
    assert.equal(run([ci('a', 0, 'j', 'c1', 1, 'fail'), ci('b', 1, 'j', 'c1', 2, 'fail')]).findings.length, 0);
    assert.equal(run([ci('a', 0, 'j', 'c1', 1, 'pass'), ci('b', 1, 'j', 'c1', 2, 'fail')]).findings.length, 0);
    assert.equal(run([ci('a', 0, 'j', 'c1', 1, 'fail'), ci('b', 1, 'j', 'c2', 1, 'pass')]).findings.length, 0);
  });
});
