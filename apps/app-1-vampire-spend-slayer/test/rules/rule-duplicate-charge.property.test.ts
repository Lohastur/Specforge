import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createFixedClock, evaluate, type NormalizedRecord } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { normalizeVendor } from '../../src/domain/spend';
import { DUPLICATE_WINDOW_MS, rule } from '../../src/rules/rule-duplicate-charge';
import { FC_PARAMS, shuffledPairArb, spendRecordsArb } from '../arbitraries';

const run = (records: readonly NormalizedRecord[]) => evaluate(records, [rule], { clock: createFixedClock(0) });

const charge = (id: string, timestamp: number, amountCents: number): NormalizedRecord => ({
  id,
  timestamp,
  source: 'bank_csv',
  payload: { vendor: 'spotify', amountCents },
});

describe('rule-duplicate-charge', () => {
  it('emits weight 25 for distinct ids, same vendor and amount, within 48 h', () => {
    fc.assert(
      fc.property(spendRecordsArb, (records) => {
        const byId = new Map<string, NormalizedRecord[]>();
        for (const r of records) byId.set(r.id, [...(byId.get(r.id) ?? []), r]);
        for (const f of run(records).findings) {
          assert.equal(f.severityWeight, 25);
          const [a, b] = f.recordIds;
          assert.notEqual(a, b);
          const evidence = f.evidence as { gapMs: number; amountCents: number; vendor: string };
          assert.ok(evidence.gapMs >= 0 && evidence.gapMs <= DUPLICATE_WINDOW_MS);
          assert.ok(Number.isInteger(evidence.amountCents) && evidence.amountCents > 0);
          assert.ok(normalizeVendor(evidence.vendor) !== '');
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

  it('respects the 48 h window and ignores the same id imported twice', () => {
    expect(run([charge('a', 0, 1199), charge('b', DUPLICATE_WINDOW_MS, 1199)]).findings).toHaveLength(1);
    expect(run([charge('a', 0, 1199), charge('b', DUPLICATE_WINDOW_MS + 1, 1199)]).findings).toHaveLength(0);
    expect(run([charge('a', 0, 1199), charge('a', 1000, 1199)]).findings).toHaveLength(0);
    expect(run([charge('a', 0, 1199), charge('b', 1000, 1200)]).findings).toHaveLength(0);
  });
});
