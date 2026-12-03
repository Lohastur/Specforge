import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createFixedClock, evaluate, type NormalizedRecord } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { STORM_MIN_FAILURES, STORM_WINDOW_MS, rule } from '../../src/rules/rule-retry-storm';
import { FC_PARAMS, junkRecordArb, shuffledPairArb, telemetryRecordsArb } from '../arbitraries';

const run = (records: readonly NormalizedRecord[]) => evaluate(records, [rule], { clock: createFixedClock(0) });

const delivery = (id: string, timestamp: number, statusCode: number, endpoint = '/hooks/stripe'): NormalizedRecord => ({
  id,
  timestamp,
  source: 'webhook',
  payload: { endpoint, statusCode },
});

/** n failures on one endpoint, `gapMs` apart, starting at t = 0. */
const failures = (n: number, gapMs: number, endpoint = '/hooks/stripe') =>
  Array.from({ length: n }, (_, i) => delivery(`f${i}`, i * gapMs, i % 2 === 0 ? 503 : 500, endpoint));

describe('rule-retry-storm', () => {
  it('emits only non-negative integer weights (30 per storm)', () => {
    fc.assert(
      fc.property(telemetryRecordsArb, (records) => {
        for (const f of run(records).findings) {
          assert.ok(Number.isSafeInteger(f.severityWeight) && f.severityWeight >= 0);
          assert.equal(f.severityWeight, 30);
          assert.ok(f.recordIds.length >= STORM_MIN_FAILURES);
          assert.ok((f.evidence.tightestBurstMs as number) <= STORM_WINDOW_MS);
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
      fc.property(telemetryRecordsArb, (records) => {
        const a = run(records);
        const b = run(records);
        assert.deepStrictEqual(b, a);
        assert.equal(b.auditEntry.hash, a.auditEntry.hash);
      }),
      FC_PARAMS,
    );
  });

  it('never forms a storm from junk records alone, and never throws on them', () => {
    fc.assert(
      fc.property(fc.array(junkRecordArb, { maxLength: 40 }), (records) => {
        // Junk payloads rarely have both an endpoint string and a 5xx status; when they do, they still need 5 in a row.
        const webhookLike = records.filter((r) => r.source === 'webhook' && typeof r.payload.endpoint === 'string');
        const findings = run(records).findings;
        if (webhookLike.length < STORM_MIN_FAILURES) assert.equal(findings.length, 0);
      }),
      FC_PARAMS,
    );
  });

  it('needs 5 consecutive failures: 4 is not a storm, 5 is', () => {
    expect(run(failures(4, 1_000)).findings).toHaveLength(0);
    const [storm] = run(failures(5, 1_000)).findings;
    expect(storm?.recordIds).toEqual(['f0', 'f1', 'f2', 'f3', 'f4']);
    expect(storm?.evidence).toMatchObject({ endpoint: '/hooks/stripe', failureCount: 5, tightestBurstMs: 4_000, ongoing: true });
  });

  it('uses an inclusive 60 s window: 5 failures over exactly 60 000 ms fire, 60 001 ms do not', () => {
    expect(run(failures(5, 15_000)).findings).toHaveLength(1); // span 60 000
    expect(run(failures(5, 15_000).map((r, i) => (i === 4 ? { ...r, timestamp: 60_001 } : r))).findings).toHaveLength(0);
  });

  it('a successful delivery breaks the run, 4xx is not a failure, timeouts are', () => {
    const broken = [...failures(4, 1_000), delivery('ok', 4_500, 200), delivery('f9', 5_000, 503)];
    expect(run(broken).findings).toHaveLength(0);
    const clientErrors = Array.from({ length: 6 }, (_, i) => delivery(`c${i}`, i * 1_000, 429));
    expect(run(clientErrors).findings).toHaveLength(0);
    const timeouts = Array.from({ length: 5 }, (_, i): NormalizedRecord => ({
      id: `t${i}`,
      timestamp: i * 1_000,
      source: 'webhook',
      payload: { endpoint: '/hooks/github', status: 'timeout' },
    }));
    expect(run(timeouts).findings).toHaveLength(1);
  });

  it('reports one finding per run and per endpoint, and marks recovered storms', () => {
    const a = failures(6, 2_000, '/hooks/stripe');
    const b = failures(5, 2_000, '/hooks/github').map((r) => ({ ...r, id: `g-${r.id}` }));
    const recovered = [...a, delivery('ok', 20_000, 200)];
    const findings = run([...recovered, ...b]).findings;
    expect(findings.map((f) => [f.evidence.endpoint, f.recordIds.length, f.evidence.ongoing])).toEqual(
      expect.arrayContaining([
        ['/hooks/stripe', 6, false],
        ['/hooks/github', 5, true],
      ]),
    );
    expect(findings).toHaveLength(2);
  });
});
