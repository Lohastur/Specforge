import type { AnomalyFinding, AnomalyRule } from '@specforge/skeleton-core';
import { cadenceOrIrregular, chargesByVendor, formatCents } from '../domain/spend';

const RULE_ID = 'rule-fee-creep';

/**
 * Vampire: a recurring charge that grows more than 5% between consecutive
 * billing cycles without a plan upgrade on record.
 */
export const rule: AnomalyRule = {
  id: RULE_ID,
  name: 'Fee creep',
  monsterClass: 'vampire',
  evaluate(sortedRecords) {
    const findings: AnomalyFinding[] = [];
    for (const charges of chargesByVendor(sortedRecords).values()) {
      const cadence = cadenceOrIrregular(charges);
      for (let i = 1; i < charges.length; i++) {
        const prev = charges[i - 1]!;
        const next = charges[i]!;
        // Integer form of next > prev * 1.05, so float rounding can never flip the decision.
        if (prev.amountCents <= 0 || next.planUpgrade || next.amountCents * 100 <= prev.amountCents * 105) continue;

        const deltaCents = next.amountCents - prev.amountCents;
        const pctIncrease = Math.round((deltaCents * 100) / prev.amountCents);
        const annualizedDrainCents = deltaCents * cadence.periodsPerYear;

        findings.push({
          ruleId: RULE_ID,
          monsterClass: 'vampire',
          severityWeight: Math.min(35, Math.max(10, pctIncrease)),
          recordIds: [prev.id, next.id],
          explanation:
            `${next.vendorLabel} went from ${formatCents(prev.amountCents)} to ${formatCents(next.amountCents)} ` +
            `(+${pctIncrease}%) with no plan upgrade on record: ${formatCents(annualizedDrainCents)} more per year ` +
            `(${cadence.label} billing).`,
          evidence: {
            vendor: next.vendorLabel,
            prevAmountCents: prev.amountCents,
            nextAmountCents: next.amountCents,
            pctIncrease,
            cadence: cadence.label,
            drainCents: deltaCents,
            annualizedDrainCents,
          },
        });
      }
    }
    return findings;
  },
};
