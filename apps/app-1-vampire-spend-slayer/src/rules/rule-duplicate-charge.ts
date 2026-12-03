import type { AnomalyFinding, AnomalyRule } from '@specforge/skeleton-core';
import { chargesByVendor, formatCents } from '../domain/spend';

const RULE_ID = 'rule-duplicate-charge';
export const DUPLICATE_WINDOW_MS = 172_800_000; // 48 hours

/** Vampire: the same vendor charging the exact same amount twice within 48 hours. */
export const rule: AnomalyRule = {
  id: RULE_ID,
  name: 'Duplicate charge',
  monsterClass: 'vampire',
  evaluate(sortedRecords) {
    const findings: AnomalyFinding[] = [];
    for (const charges of chargesByVendor(sortedRecords).values()) {
      for (let i = 1; i < charges.length; i++) {
        const prev = charges[i - 1]!;
        const next = charges[i]!;
        const gapMs = next.timestamp - prev.timestamp;
        if (prev.id === next.id || prev.amountCents !== next.amountCents || prev.amountCents === 0 || gapMs > DUPLICATE_WINDOW_MS) {
          continue;
        }
        const hours = Math.round(gapMs / 3_600_000);
        findings.push({
          ruleId: RULE_ID,
          monsterClass: 'vampire',
          severityWeight: 25,
          recordIds: [prev.id, next.id],
          explanation:
            `${next.vendorLabel} charged ${formatCents(next.amountCents)} twice within ${hours} h ` +
            `(${prev.id} and ${next.id}). Request a refund for the duplicate.`,
          evidence: {
            vendor: next.vendorLabel,
            amountCents: next.amountCents,
            gapMs,
            cadence: 'one-time',
            drainCents: next.amountCents,
            annualizedDrainCents: next.amountCents,
          },
        });
      }
    }
    return findings;
  },
};
