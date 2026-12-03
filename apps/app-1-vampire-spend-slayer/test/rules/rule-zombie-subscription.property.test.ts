import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createFixedClock, evaluate, type NormalizedRecord } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { BANK_SOURCE, DAY_MS, USAGE_SOURCE } from '../../src/domain/spend';
import { rule } from '../../src/rules/rule-zombie-subscription';
import { FC_PARAMS, bankRecordArb, shuffledPairArb, spendRecordsArb } from '../arbitraries';

const run = (records: readonly NormalizedRecord[]) => evaluate(records, [rule], { clock: createFixedClock(0) });

const charge = (id: string, day: number): NormalizedRecord => ({
  id,
  timestamp: day * DAY_MS,
  source: BANK_SOURCE,
  payload: { vendor: 'zoom', vendorLabel: 'Zoom', amountCents: 1599 },
});
const usage = (activeSeats: number, daysSinceLastLogin: number): NormalizedRecord => ({
  id: 'u1',
  timestamp: 100 * DAY_MS,
  source: USAGE_SOURCE,
  payload: { vendor: 'Zoom', activeSeats, daysSinceLastLogin },
});

describe('rule-zombie-subscription', () => {
  it('emits weight 20 and always cites a usage record', () => {
    fc.assert(
      fc.property(spendRecordsArb, (records) => {
        const usageIds = new Set(records.filter((r) => r.source === USAGE_SOURCE).map((r) => r.id));
        for (const f of run(records).findings) {
          assert.equal(f.severityWeight, 20);
          assert.ok(usageIds.has(f.recordIds[f.recordIds.length - 1]!));
        }
      }),
      FC_PARAMS,
    );
  });

  it('emits 0 findings on bank-only data (no false positives)', () => {
    fc.assert(
      fc.property(fc.array(bankRecordArb, { maxLength: 40 }), (records) => {
        assert.equal(run(records).findings.length, 0);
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

  it('fires on 0 seats or > 60 idle days, only for recurring charges', () => {
    const twoCycles = [charge('a', 0), charge('b', 31)];
    expect(run([...twoCycles, usage(0, 1)]).findings).toHaveLength(1);
    expect(run([...twoCycles, usage(2, 61)]).findings).toHaveLength(1);
    expect(run([...twoCycles, usage(2, 60)]).findings).toHaveLength(0);
    expect(run([charge('a', 0), usage(0, 90)]).findings).toHaveLength(0); // single charge: not recurring
    expect(run([charge('a', 0), charge('b', 1), usage(0, 90)]).findings).toHaveLength(0); // 24 h apart: duplicate, not a cycle
    const [finding] = run([...twoCycles, usage(0, 1)]).findings;
    expect(finding?.evidence).toMatchObject({ cadence: 'monthly', annualizedDrainCents: 1599 * 12 });
  });
});
