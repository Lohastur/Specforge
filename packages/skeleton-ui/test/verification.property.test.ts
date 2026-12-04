import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  DEFAULT_SEED,
  computeHauntScore,
  createCounterClock,
  evaluate,
  verifyLedgerChain,
  type AnomalyFinding,
  type AnomalyRule,
  type AuditEntry,
  type EvaluationResult,
  type NormalizedRecord,
} from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { checkOrderInvariance, dataSourceLabel, explainHauntScore, permuteRecords, tamperedCopy } from '../src/verification';

const FC_PARAMS = { numRuns: 500, seed: 20261031 } as const;

// Small pools so (timestamp, id) ties and same-key groups are common.
const recordArb: fc.Arbitrary<NormalizedRecord> = fc.record({
  id: fc.constantFrom('a', 'b', 'c', 'tx-1', 'tx-2', 'u-1'),
  timestamp: fc.integer({ min: 0, max: 12 }),
  source: fc.constantFrom('bank_csv', 'usage_telemetry', 'webhook'),
  payload: fc.record({ vendor: fc.constantFrom('acme', 'zeta'), cents: fc.integer({ min: 0, max: 5_000 }), w: fc.nat({ max: 30 }) }, { requiredKeys: [] }),
});
const recordsArb = fc.array(recordArb, { maxLength: 40 });

const finding = (ruleId: string, severityWeight: number, recordIds: string[], evidence: Record<string, unknown> = {}): AnomalyFinding => ({
  ruleId,
  monsterClass: 'vampire',
  severityWeight,
  recordIds,
  explanation: `${ruleId} fired`,
  evidence,
});

/** Rules that look at neighbours and the first record: only order invariant because the engine sorts. */
const RULES: readonly AnomalyRule[] = [
  {
    id: 'rule-weight',
    name: 'Weight',
    monsterClass: 'vampire',
    evaluate: (rs) => rs.filter((r) => typeof r.payload.w === 'number' && r.payload.w > 0).map((r) => finding('rule-weight', r.payload.w as number, [r.id])),
  },
  {
    id: 'rule-pairs',
    name: 'Same vendor pairs',
    monsterClass: 'zombie',
    evaluate: (rs) =>
      rs.slice(1).flatMap((r, i) => {
        const prev = rs[i] as NormalizedRecord;
        return prev.payload.vendor === r.payload.vendor ? [finding('rule-pairs', 3, [prev.id, r.id], { at: i })] : [];
      }),
  },
  {
    id: 'rule-first',
    name: 'First',
    monsterClass: 'banshee',
    evaluate: (rs) => (rs[0] ? [finding('rule-first', 1, [rs[0].id], { payload: rs[0].payload })] : []),
  },
];

/** Evaluates a few batches like an app session and returns the displayed (last) result. */
function session(batches: readonly (readonly NormalizedRecord[])[]): EvaluationResult {
  const clock = createCounterClock(1);
  let ledger: readonly AuditEntry[] = [];
  let last: EvaluationResult | undefined;
  for (const records of batches) {
    last = evaluate(records, RULES, { clock, ledger });
    ledger = last.ledger;
  }
  assert.ok(last);
  return last;
}

const sessionArb = fc.array(recordsArb, { minLength: 1, maxLength: 3 });

describe('permuteRecords', () => {
  it('is a deterministic permutation for a given seed', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { maxLength: 50 }), fc.integer(), (items, seed) => {
        const a = permuteRecords(items, seed);
        expect(a).toEqual(permuteRecords(items, seed));
        expect([...a].sort((x, y) => x - y)).toEqual([...items].sort((x, y) => x - y));
      }),
      FC_PARAMS,
    );
  });

  it('actually reorders a realistic dataset', () => {
    const ids = Array.from({ length: 48 }, (_, i) => i);
    expect(permuteRecords(ids, DEFAULT_SEED + 1)).not.toEqual(ids);
    expect(permuteRecords(ids, DEFAULT_SEED + 1)).not.toEqual(permuteRecords(ids, DEFAULT_SEED + 2));
  });
});

describe('checkOrderInvariance (REQ-VER-01)', () => {
  it('reports identical score, digest and hash for every session, permutation and attempt', () => {
    fc.assert(
      fc.property(sessionArb, fc.nat({ max: 1_000 }), (batches, attempt) => {
        const displayed = session(batches);
        const records = batches[batches.length - 1] as NormalizedRecord[];
        const check = checkOrderInvariance(records, RULES, displayed, attempt);
        assert.equal(check.identical, true);
        assert.deepStrictEqual(check.shuffled, check.displayed);
        assert.equal(check.permutationSeed, DEFAULT_SEED + attempt);
        assert.equal(check.recordCount, records.length);
        assert.deepStrictEqual(check.orderBefore, records.slice(0, 3).map((r) => r.id));
        for (const id of check.orderAfter) assert.ok(records.some((r) => r.id === id));
      }),
      FC_PARAMS,
    );
  });

  it('never touches the displayed ledger', () => {
    fc.assert(
      fc.property(sessionArb, (batches) => {
        const displayed = session(batches);
        const before = JSON.stringify(displayed.ledger);
        checkOrderInvariance(batches[batches.length - 1] as NormalizedRecord[], RULES, displayed, 1);
        assert.equal(JSON.stringify(displayed.ledger), before);
      }),
      FC_PARAMS,
    );
  });

  it('is not a tautology: a displayed result that differs from the data is reported', () => {
    const records = [
      { id: 'a', timestamp: 1, source: 'bank_csv', payload: { w: 5, vendor: 'acme' } },
      { id: 'b', timestamp: 2, source: 'bank_csv', payload: { w: 7, vendor: 'acme' } },
    ];
    const displayed = session([records]);
    const forgedScore = { ...displayed, hauntScore: displayed.hauntScore + 1 };
    expect(checkOrderInvariance(records, RULES, forgedScore, 1).identical).toBe(false);
    const forgedDigest = { ...displayed, auditEntry: { ...displayed.auditEntry, findingsDigest: '0'.repeat(64) } };
    expect(checkOrderInvariance(records, RULES, forgedDigest, 1).identical).toBe(false);
    // Different data behind the same displayed result.
    expect(checkOrderInvariance([records[0] as NormalizedRecord], RULES, displayed, 1).identical).toBe(false);
  });
});

describe('tamperedCopy (REQ-VER-02)', () => {
  it('moves one score by exactly 1 within [0, 100], breaks the copy at that entry and leaves the input intact', () => {
    fc.assert(
      fc.property(sessionArb, fc.nat(), (batches, seed) => {
        const { ledger } = session(batches);
        const snapshot = JSON.stringify(ledger);
        const index = seed % ledger.length;
        const t = tamperedCopy(ledger, index);
        assert.equal(Math.abs(t.after - t.before), 1);
        assert.ok(t.after >= 0 && t.after <= 100);
        assert.equal(t.ledger[index]?.hauntScore, t.after);
        assert.deepStrictEqual(t.inspection, { valid: false, length: ledger.length, firstInvalidIndex: index, reason: 'hash' });
        assert.equal(JSON.stringify(ledger), snapshot);
        assert.equal(verifyLedgerChain(ledger), true);
      }),
      FC_PARAMS,
    );
  });

  it('moves a score of 100 down and rejects indexes outside the ledger', () => {
    const { ledger } = session([[{ id: 'a', timestamp: 1, source: 'x', payload: {} }]]);
    const maxed = ledger.map((e) => ({ ...e, hauntScore: 100 }));
    expect(tamperedCopy(maxed, 0).after).toBe(99);
    expect(() => tamperedCopy(ledger, 1)).toThrow(RangeError);
    expect(() => tamperedCopy(ledger, -1)).toThrow(RangeError);
  });
});

describe('explainHauntScore (REQ-VER-03)', () => {
  it('shows the weight, k and the score the engine computes', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000 }), fc.integer({ min: 1, max: 500 }), (w, k) => {
        const e = explainHauntScore(w, k);
        assert.equal(e.score, computeHauntScore(w, k));
        assert.equal(e.text, `Total weight ${w} → 100 × (1 − e^(−${w}/${k})) = ${e.score}`);
      }),
      FC_PARAMS,
    );
    expect(explainHauntScore(90).text).toBe('Total weight 90 → 100 × (1 − e^(−90/50)) = 83');
  });
});

describe('dataSourceLabel (REQ-UX-02)', () => {
  it('names the seed for seeded fixtures', () => {
    expect(dataSourceLabel('seeded')).toBe('Seed 20261031');
    expect(dataSourceLabel('sample')).toBe('Bundled sample');
    expect(dataSourceLabel('user')).toBe('Your data');
  });
});
