import type { AnomalyFinding, AnomalyRule } from '@specforge/skeleton-core';
import { chargesByVendor, formatCents, latestUsageByVendor, recurringCadence } from '../domain/spend';

const RULE_ID = 'rule-zombie-subscription';
export const INACTIVE_DAYS_THRESHOLD = 60;

/**
 * Zombie: a recurring subscription (charges more than 48 h apart) that is still billing while
 * its paired usage telemetry shows zero active seats or no login for 60+ days.
 * Vendors without telemetry never fire, so bank-only CSVs give no false positives.
 */
export const rule: AnomalyRule = {
  id: RULE_ID,
  name: 'Zombie subscription',
  monsterClass: 'zombie',
  evaluate(sortedRecords) {
    const usage = latestUsageByVendor(sortedRecords);
    if (usage.size === 0) return [];

    const findings: AnomalyFinding[] = [];
    for (const [vendor, charges] of chargesByVendor(sortedRecords)) {
      const snapshot = usage.get(vendor);
      const cadence = recurringCadence(charges);
      if (!snapshot || !cadence) continue;

      const noSeats = snapshot.activeSeats === 0;
      const stale = snapshot.daysSinceLastLogin !== undefined && snapshot.daysSinceLastLogin > INACTIVE_DAYS_THRESHOLD;
      if (!noSeats && !stale) continue;

      const last = charges[charges.length - 1]!;
      const annualizedDrainCents = last.amountCents * cadence.periodsPerYear;
      const reason = noSeats ? '0 active seats' : `no login for ${snapshot.daysSinceLastLogin} days`;

      findings.push({
        ruleId: RULE_ID,
        monsterClass: 'zombie',
        severityWeight: 20,
        recordIds: [...charges.map((c) => c.id), snapshot.id],
        explanation:
          `${last.vendorLabel} still bills ${formatCents(last.amountCents)} ${cadence.label} but usage telemetry reports ` +
          `${reason}. Cancelling saves ${formatCents(annualizedDrainCents)} per year.`,
        evidence: {
          vendor: last.vendorLabel,
          chargeCount: charges.length,
          lastAmountCents: last.amountCents,
          activeSeats: snapshot.activeSeats ?? null,
          daysSinceLastLogin: snapshot.daysSinceLastLogin ?? null,
          cadence: cadence.label,
          drainCents: last.amountCents,
          annualizedDrainCents,
        },
      });
    }
    return findings;
  },
};
