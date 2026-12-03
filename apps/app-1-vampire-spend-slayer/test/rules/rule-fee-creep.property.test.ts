import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createFixedClock, evaluate, type NormalizedRecord } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { DAY_MS } from '../../src/domain/spend';
import { rule } from '../../src/rules/rule-fee-creep';
import { FC_PARAMS, shuffledPairArb, spendRecordsArb } from '../arbitraries';

const run = (records: readonly NormalizedRecord[]) => evaluate(records, [rule], { clock: createFixedClock(0) });

const charge = (id: string, day: number, amountCents: number, planUpgrade = false): NormalizedRecord => ({
  id,
  timestamp: day * DAY_MS,
  source: 'bank_csv',
  payload: { vendor: 'netflix', vendorLabel: 'Netflix', amountCents, planUpgrade },
});

describe('rule-fee-creep', () => {
  it('emits non-negative integer weights clamped to [10, 35]', () => {
    fc.assert(
      fc.property(spendRecordsArb, (records) => {
        for (const f of run(records).findings) {
          assert.ok(Number.isInteger(f.severityWeight) && f.severityWeight >= 10 && f.severityWeight <= 35, String(f.severityWeight));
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

  it('only fires on increases strictly above 5%', () => {
    fc.assert(
      fc.property(spendRecordsArb, (records) => {
        for (const f of run(records).findings) {
          const evidence = f.evidence as { prevAmountCents: number; nextAmountCents: number };
          assert.ok(evidence.nextAmountCents * 100 > evidence.prevAmountCents * 105);
        }
      }),
      FC_PARAMS,
    );
  });

  it('uses the exact 5% boundary with integer arithmetic', () => {
    expect(run([charge('a', 0, 1000), charge('b', 30, 1050)]).findings).toHaveLength(0); // exactly +5%
    expect(run([charge('a', 0, 1000), charge('b', 30, 1051)]).findings).toHaveLength(1); // +5.1%
    expect(run([charge('a', 0, 1000), charge('b', 30, 2000, true)]).findings).toHaveLength(0); // upgrade
  });

  it('annualizes by billing cadence and clamps weight', () => {
    const [finding] = run([charge('a', 0, 1549), charge('b', 30, 1549), charge('c', 61, 1799)]).findings;
    expect(finding?.severityWeight).toBe(16);
    expect(finding?.evidence).toMatchObject({ cadence: 'monthly', drainCents: 250, annualizedDrainCents: 3000 });
    const [huge] = run([charge('a', 0, 1000), charge('b', 30, 9000)]).findings;
    expect(huge?.severityWeight).toBe(35);
  });
});
