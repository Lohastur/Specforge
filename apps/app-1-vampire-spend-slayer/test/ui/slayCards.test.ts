import fc from 'fast-check';
import { createCounterClock, evaluate, type AnomalyFinding } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { createSpendFixture } from '../../src/fixtures/seededFixture';
import { parseSpendInput } from '../../src/parsers/parseSpendInput';
import { discoverDomainRules } from '../../src/rules/registry';
import { sortSlayCards, toSlayCards, totalAnnualDrainCents, type SlaySortKey } from '../../src/ui/slayCards';
import { FC_PARAMS } from '../arbitraries';

const findingArb: fc.Arbitrary<AnomalyFinding> = fc.record({
  ruleId: fc.constantFrom('rule-fee-creep', 'rule-duplicate-charge', 'rule-zombie-subscription'),
  monsterClass: fc.constantFrom('vampire', 'zombie'),
  severityWeight: fc.nat({ max: 35 }),
  recordIds: fc.array(fc.constantFrom('t1', 't2', 't3'), { minLength: 1, maxLength: 3 }),
  explanation: fc.string({ maxLength: 10 }),
  evidence: fc.record(
    {
      vendor: fc.constantFrom('Netflix', 'Zoom', 'Notion'),
      drainCents: fc.oneof(fc.nat({ max: 100_000 }), fc.double(), fc.constant('12')),
      annualizedDrainCents: fc.oneof(fc.nat({ max: 1_000_000 }), fc.integer({ min: -5, max: -1 }), fc.double()),
      cadence: fc.constantFrom('monthly', 'one-time', 'yearly'),
    },
    { requiredKeys: [] },
  ),
});

const sortKeyArb = fc.constantFrom<SlaySortKey>('drain', 'weight', 'monster');

describe('slay cards (REQ-APP1-03)', () => {
  it('sorting is a permutation, ordered by the chosen key, and independent of input order', () => {
    fc.assert(
      fc.property(fc.array(findingArb, { maxLength: 25 }), sortKeyArb, fc.boolean(), (findings, by, reverse) => {
        const cards = toSlayCards(findings, 'h');
        const sorted = sortSlayCards(cards, by);
        const fromReversed = sortSlayCards(reverse ? [...cards].reverse() : cards, by);
        expect(fromReversed).toEqual(sorted);
        expect([...sorted].map((c) => c.key).sort()).toEqual(cards.map((c) => c.key).sort());
        for (let i = 1; i < sorted.length; i++) {
          const a = sorted[i - 1]!;
          const b = sorted[i]!;
          if (by === 'drain') expect(a.annualizedDrainCents).toBeGreaterThanOrEqual(b.annualizedDrainCents);
          if (by === 'weight') expect(a.severityWeight).toBeGreaterThanOrEqual(b.severityWeight);
          if (by === 'monster') expect(a.monsterClass <= b.monsterClass).toBe(true);
        }
      }),
      FC_PARAMS,
    );
  });

  it('only shows integer, non-negative cents and the total equals the sum of the cards', () => {
    fc.assert(
      fc.property(fc.array(findingArb, { maxLength: 25 }), (findings) => {
        const cards = toSlayCards(findings, 'h');
        for (const c of cards) {
          expect(Number.isSafeInteger(c.drainCents) && c.drainCents >= 0).toBe(true);
          expect(Number.isSafeInteger(c.annualizedDrainCents) && c.annualizedDrainCents >= 0).toBe(true);
        }
        expect(totalAnnualDrainCents(cards)).toBe(cards.reduce((s, c) => s + c.annualizedDrainCents, 0));
        expect(new Set(cards.map((c) => c.key)).size).toBe(cards.length);
      }),
      FC_PARAMS,
    );
  });

  it('shows the seeded fixture as 5 cards with the exact dollar impact', () => {
    const fixture = createSpendFixture();
    const { records } = parseSpendInput({ bankCsv: fixture.bankCsv, usageText: fixture.usageCsv });
    const result = evaluate(records, discoverDomainRules(), { clock: createCounterClock(1) });
    const cards = sortSlayCards(toSlayCards(result.findings, result.auditEntry.hash), 'drain');
    expect(cards.map((c) => [c.vendor, c.cadence, c.annualizedDrainCents])).toEqual([
      ['Zoom', 'monthly', 19188],
      ['Notion', 'monthly', 12000],
      ['Adobe Creative Cloud', 'monthly', 6000],
      ['Netflix', 'monthly', 3000],
      ['Spotify', 'one-time', 1199],
    ]);
    expect(totalAnnualDrainCents(cards)).toBe(41387);
    expect(cards.every((c) => c.auditHash === result.auditEntry.hash)).toBe(true);
  });
});
