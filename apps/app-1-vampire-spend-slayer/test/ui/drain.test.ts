import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createCounterClock, evaluate, type AnomalyFinding } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { createSpendFixture } from '../../src/fixtures/seededFixture';
import { parseSpendInput } from '../../src/parsers/parseSpendInput';
import { discoverDomainRules } from '../../src/rules/registry';
import { disputeSummary } from '../../src/ui/dispute';
import { FILTER_RULE, SLAY_FILTERS, drainBreakdown, filterCounts, filterSlayCards } from '../../src/ui/drain';
import { toSlayCards, totalAnnualDrainCents } from '../../src/ui/slayCards';
import { FC_PARAMS } from '../arbitraries';

const findingArb: fc.Arbitrary<AnomalyFinding> = fc.record({
  ruleId: fc.constantFrom('rule-fee-creep', 'rule-duplicate-charge', 'rule-zombie-subscription', 'rule-future-thing'),
  monsterClass: fc.constantFrom('vampire', 'zombie'),
  severityWeight: fc.nat({ max: 35 }),
  recordIds: fc.array(fc.constantFrom('TX-1', 'TX-2', 'USE-1'), { minLength: 1, maxLength: 4 }),
  explanation: fc.string({ maxLength: 20 }),
  evidence: fc.record(
    {
      vendor: fc.constantFrom('Netflix', 'Zoom', 'Notion'),
      drainCents: fc.oneof(fc.nat({ max: 100_000 }), fc.double()),
      annualizedDrainCents: fc.oneof(fc.nat({ max: 1_000_000 }), fc.integer({ min: -5, max: -1 }), fc.constant('9')),
      cadence: fc.constantFrom('monthly', 'one-time', 'yearly', 'irregular'),
    },
    { requiredKeys: [] },
  ),
});
const cardsArb = fc.array(findingArb, { maxLength: 25 }).map((findings) => toSlayCards(findings, 'a'.repeat(64)));

function fixtureCards(useTelemetry: boolean) {
  const fixture = createSpendFixture();
  const { records } = parseSpendInput({ bankCsv: fixture.bankCsv, usageText: useTelemetry ? fixture.usageCsv : '' });
  const result = evaluate(records, discoverDomainRules(), { clock: createCounterClock(1) });
  return { result, cards: toSlayCards(result.findings, result.auditEntry.hash) };
}

describe('drain breakdown (spec 06 REQ-APP1-04)', () => {
  it('parts are non-negative integers that sum exactly to the Slay Cards total', () => {
    fc.assert(
      fc.property(cardsArb, (cards) => {
        const b = drainBreakdown(cards);
        for (const part of [b.feeCreepCents, b.zombieCents, b.duplicateCents, b.otherCents]) assert.ok(Number.isSafeInteger(part) && part >= 0);
        assert.equal(b.feeCreepCents + b.zombieCents + b.duplicateCents + b.otherCents, b.totalCents);
        assert.equal(b.totalCents, totalAnnualDrainCents(cards));
      }),
      FC_PARAMS,
    );
  });

  it('splits the seeded fixture by rule with nothing left over', () => {
    const b = drainBreakdown(fixtureCards(true).cards);
    expect(b.otherCents).toBe(0);
    expect(b.feeCreepCents).toBeGreaterThan(0);
    expect(b.zombieCents).toBeGreaterThan(0);
    expect(b.duplicateCents).toBeGreaterThan(0);
  });
});

describe('Slay Card filters (spec 06 REQ-APP1-05)', () => {
  it('each filter keeps only its rule, All keeps everything, and counts match', () => {
    fc.assert(
      fc.property(cardsArb, (cards) => {
        const counts = filterCounts(cards);
        assert.equal(counts.all, cards.length);
        assert.deepStrictEqual(filterSlayCards(cards, 'all'), cards);
        for (const filter of SLAY_FILTERS) {
          if (filter === 'all') continue;
          const kept = filterSlayCards(cards, filter);
          assert.equal(kept.length, counts[filter]);
          assert.ok(kept.every((c) => c.ruleId === FILTER_RULE[filter]));
        }
        const known = counts['fee-creep'] + counts.duplicate + counts.zombie;
        assert.equal(known + cards.filter((c) => !Object.values(FILTER_RULE).includes(c.ruleId)).length, counts.all);
      }),
      FC_PARAMS,
    );
  });
});

describe('dispute summary (spec 06 REQ-APP1-06)', () => {
  it('is deterministic and names the vendor, every transaction and the audit hash', () => {
    fc.assert(
      fc.property(cardsArb, (cards) => {
        for (const card of cards) {
          const text = disputeSummary(card);
          assert.equal(text, disputeSummary({ ...card }));
          assert.ok(text.includes(`Vendor: ${card.vendor}`));
          assert.ok(text.includes(card.auditHash));
          assert.ok(text.includes(`${card.ruleId}, severity weight ${card.severityWeight}`));
          for (const id of card.recordIds) assert.ok(text.includes(id));
        }
      }),
      FC_PARAMS,
    );
  });

  it('reads well for a recurring and a one-time card', () => {
    const { cards } = fixtureCards(true);
    const zombie = cards.find((c) => c.ruleId === 'rule-zombie-subscription');
    const duplicate = cards.find((c) => c.ruleId === 'rule-duplicate-charge');
    expect(zombie && disputeSummary(zombie)).toMatch(/Impact: \$[\d,]+\.\d\d per year \(\$[\d,]+\.\d\d per charge, billed monthly\)/);
    expect(duplicate && disputeSummary(duplicate)).toMatch(/Impact: \$[\d,]+\.\d\d refund due \(one-time\)/);
  });
});

describe('telemetry toggle (spec 06 REQ-APP1-07)', () => {
  it('without telemetry the zombie rule reports nothing and every other finding is unchanged', () => {
    const withTelemetry = fixtureCards(true).result.findings;
    const without = fixtureCards(false).result.findings;
    expect(withTelemetry.some((f) => f.ruleId === 'rule-zombie-subscription')).toBe(true);
    expect(without.some((f) => f.ruleId === 'rule-zombie-subscription')).toBe(false);
    assert.deepStrictEqual(
      without,
      withTelemetry.filter((f) => f.ruleId !== 'rule-zombie-subscription'),
    );
  });
});
