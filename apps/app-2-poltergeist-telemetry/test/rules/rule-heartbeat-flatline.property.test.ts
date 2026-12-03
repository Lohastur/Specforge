import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createFixedClock, evaluate, type NormalizedRecord } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_EXPECTED_INTERVAL_MS, FLATLINE_FACTOR, rule } from '../../src/rules/rule-heartbeat-flatline';
import { FC_PARAMS, heartbeatRecordArb, junkRecordArb, shuffledPairArb, telemetryRecordsArb } from '../arbitraries';

const run = (records: readonly NormalizedRecord[]) => evaluate(records, [rule], { clock: createFixedClock(0) });

const beat = (id: string, timestamp: number, serviceId = 'billing-worker', expectedIntervalMs?: number): NormalizedRecord => ({
  id,
  timestamp,
  source: 'heartbeat',
  payload: expectedIntervalMs === undefined ? { serviceId } : { serviceId, expectedIntervalMs },
});

describe('rule-heartbeat-flatline', () => {
  it('emits only non-negative integer weights (25 per gap) for gaps above 3x the interval', () => {
    fc.assert(
      fc.property(telemetryRecordsArb, (records) => {
        for (const f of run(records).findings) {
          assert.ok(Number.isSafeInteger(f.severityWeight) && f.severityWeight >= 0);
          assert.equal(f.severityWeight, 25);
          const { gapMs, expectedIntervalMs } = f.evidence as { gapMs: number; expectedIntervalMs: number };
          assert.ok(Number.isInteger(expectedIntervalMs) && expectedIntervalMs > 0);
          assert.ok(gapMs > FLATLINE_FACTOR * expectedIntervalMs);
          assert.equal(f.recordIds.length, 2);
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

  it('a single heartbeat per service never fires, and junk never throws', () => {
    fc.assert(
      fc.property(fc.uniqueArray(heartbeatRecordArb, { selector: (r) => r.payload.serviceId, maxLength: 2 }), fc.array(junkRecordArb, { maxLength: 30 }), (beats, junk) => {
        const withoutHeartbeatJunk = junk.filter((r) => r.source !== 'heartbeat');
        assert.equal(run([...beats, ...withoutHeartbeatJunk]).findings.length, 0);
        run(junk);
      }),
      FC_PARAMS,
    );
  });

  it('fires strictly above 3x the default 10 s interval: 30 000 ms is fine, 30 001 ms is a flatline', () => {
    expect(DEFAULT_EXPECTED_INTERVAL_MS).toBe(10_000);
    expect(run([beat('a', 0), beat('b', 29_999)]).findings).toHaveLength(0);
    expect(run([beat('a', 0), beat('b', 30_000)]).findings).toHaveLength(0);
    const [flat] = run([beat('a', 0), beat('b', 30_001)]).findings;
    expect(flat?.recordIds).toEqual(['a', 'b']);
    expect(flat?.evidence).toMatchObject({ serviceId: 'billing-worker', gapMs: 30_001, expectedIntervalMs: 10_000, missedBeats: 2 });
  });

  it('uses the interval promised by the earlier heartbeat, falling back to the default when invalid', () => {
    expect(run([beat('a', 0, 'svc', 30_000), beat('b', 90_000, 'svc', 1)]).findings).toHaveLength(0);
    expect(run([beat('a', 0, 'svc', 30_000), beat('b', 90_001, 'svc')]).findings).toHaveLength(1);
    expect(run([beat('a', 0, 'svc', -5), beat('b', 30_001, 'svc')]).findings).toHaveLength(1);
  });

  it('groups by service and reports each gap once', () => {
    const records = [beat('a1', 0, 'a'), beat('b1', 5_000, 'b'), beat('b2', 15_000, 'b'), beat('a2', 40_000, 'a'), beat('a3', 80_000, 'a')];
    const findings = run(records).findings;
    expect(findings.map((f) => f.recordIds)).toEqual(expect.arrayContaining([['a1', 'a2'], ['a2', 'a3']]));
    expect(findings).toHaveLength(2);
  });
});
