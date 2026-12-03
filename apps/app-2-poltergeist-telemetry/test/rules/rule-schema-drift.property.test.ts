import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createFixedClock, evaluate, type NormalizedRecord } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { BASELINE_SIZE, rule } from '../../src/rules/rule-schema-drift';
import { FC_PARAMS, junkRecordArb, payloadRecordArb, shuffledPairArb, telemetryRecordsArb } from '../arbitraries';

const run = (records: readonly NormalizedRecord[]) => evaluate(records, [rule], { clock: createFixedClock(0) });

const HEALTHY = { orderId: 'o-1', amountCents: 1299, currency: 'USD' };

const order = (id: string, timestamp: number, data: Record<string, unknown>, status = 'ok', schema = 'order.created'): NormalizedRecord => ({
  id,
  timestamp,
  source: 'payload_event',
  payload: { schema, status, data },
});

/** BASELINE_SIZE healthy events at t = 0..4 s. */
const baseline = (schema = 'order.created') => Array.from({ length: BASELINE_SIZE }, (_, i) => order(`${schema}-b${i}`, i * 1_000, HEALTHY, 'ok', schema));

describe('rule-schema-drift', () => {
  it('emits only non-negative integer weights (20 per drifted key), at most one finding per schema and key', () => {
    fc.assert(
      fc.property(telemetryRecordsArb, (records) => {
        const seen = new Set<string>();
        for (const f of run(records).findings) {
          assert.ok(Number.isSafeInteger(f.severityWeight) && f.severityWeight >= 0);
          assert.equal(f.severityWeight, 20);
          const key = `${String(f.evidence.schema)}::${String(f.evidence.key)}`;
          assert.ok(!seen.has(key), `duplicate finding for ${key}`);
          seen.add(key);
          assert.ok((f.evidence.observedTypes as string[]).every((t) => t !== f.evidence.expectedType));
          assert.equal(f.recordIds.length, f.evidence.driftedEvents);
          assert.equal((f.evidence.baselineEventIds as string[]).length, BASELINE_SIZE);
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

  it('never fires with 5 or fewer healthy events of a schema, whatever their shape', () => {
    fc.assert(
      fc.property(fc.array(payloadRecordArb, { maxLength: BASELINE_SIZE }), fc.array(junkRecordArb, { maxLength: 20 }), (events, junk) => {
        assert.equal(run([...events, ...junk.filter((r) => r.source !== 'payload_event')]).findings.length, 0);
        run(junk);
      }),
      FC_PARAMS,
    );
  });

  it('the baseline is exactly the first 5 healthy events: event 6 is the first that can drift', () => {
    const fourPlusDrift = [...baseline().slice(0, 4), order('d', 10_000, { orderId: 'o-2', amountCents: '12.99', currency: 'USD' })];
    expect(run(fourPlusDrift).findings).toHaveLength(0); // the odd event is part of the baseline, so amountCents is not enforced
    expect(run(baseline()).findings).toHaveLength(0);
    const [drift] = run([...baseline(), order('d', 10_000, { orderId: 'o-2', amountCents: '12.99', currency: 'USD' })]).findings;
    expect(drift?.recordIds).toEqual(['d']);
    expect(drift?.evidence).toMatchObject({ key: 'amountCents', expectedType: 'number', observedTypes: ['string'], driftedEvents: 1 });
  });

  it('caps at one finding per key, and reports different keys separately', () => {
    const later = [
      order('m1', 10_000, { orderId: 'o-2', amountCents: 100 }), // currency missing
      order('m2', 11_000, { orderId: 'o-3', amountCents: 200, currency: null }), // currency type changed
      order('t1', 12_000, { orderId: 4, amountCents: 300, currency: 'USD' }), // orderId type changed
    ];
    const findings = run([...baseline(), ...later]).findings;
    expect(findings).toHaveLength(2);
    const byKey = Object.fromEntries(findings.map((f) => [f.evidence.key, f]));
    expect(byKey.currency?.recordIds).toEqual(['m1', 'm2']);
    expect(byKey.currency?.evidence.observedTypes).toEqual(['missing', 'null']);
    expect(byKey.orderId?.recordIds).toEqual(['t1']);
  });

  it('ignores unhealthy events, extra keys, polymorphic baseline keys, and keeps schemas apart', () => {
    expect(run([...baseline(), order('e', 10_000, {}, 'error')]).findings).toHaveLength(0);
    expect(run([...baseline(), order('x', 10_000, { ...HEALTHY, extra: true })]).findings).toHaveLength(0);
    const mixed = baseline().map((r, i) => (i === 2 ? order(r.id, r.timestamp, { ...HEALTHY, amountCents: '9.99' }) : r));
    expect(run([...mixed, order('s', 10_000, { ...HEALTHY, amountCents: 'oops' })]).findings).toHaveLength(0);
    const otherSchema = [order('r1', 10_000, { refundId: 'r-1' }, 'ok', 'refund.issued')];
    expect(run([...baseline(), ...otherSchema]).findings).toHaveLength(0);
  });
});
