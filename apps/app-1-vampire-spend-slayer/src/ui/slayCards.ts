import { compareStrings, type AnomalyFinding } from '@specforge/skeleton-core';

export type SlaySortKey = 'drain' | 'weight' | 'monster';

export interface SlayCard {
  /** Unique and stable for a given evaluation. */
  readonly key: string;
  readonly ruleId: string;
  readonly monsterClass: string;
  readonly vendor: string;
  readonly severityWeight: number;
  /** Money lost per cycle (or once, for a duplicate), in integer cents. */
  readonly drainCents: number;
  /** Money lost per year (or once, for a duplicate), in integer cents. */
  readonly annualizedDrainCents: number;
  readonly cadence: string;
  readonly recordIds: readonly string[];
  readonly explanation: string;
  readonly auditHash: string;
}

export const SORT_LABELS: Readonly<Record<SlaySortKey, string>> = {
  drain: 'Annual drain (highest first)',
  weight: 'Severity weight (highest first)',
  monster: 'Monster class (A–Z)',
};

function nonNegativeCents(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/** Turns engine findings into card view models. Money comes only from integer-cent evidence. */
export function toSlayCards(findings: readonly AnomalyFinding[], auditHash: string): SlayCard[] {
  return findings.map((finding, index) => ({
    key: `${finding.ruleId}:${finding.recordIds.join('+')}:${index}`,
    ruleId: finding.ruleId,
    monsterClass: finding.monsterClass,
    vendor: typeof finding.evidence.vendor === 'string' ? finding.evidence.vendor : 'Unknown vendor',
    severityWeight: finding.severityWeight,
    drainCents: nonNegativeCents(finding.evidence.drainCents),
    annualizedDrainCents: nonNegativeCents(finding.evidence.annualizedDrainCents),
    cadence: typeof finding.evidence.cadence === 'string' ? finding.evidence.cadence : 'irregular',
    recordIds: finding.recordIds,
    explanation: finding.explanation,
    auditHash,
  }));
}

const COMPARATORS: Readonly<Record<SlaySortKey, (a: SlayCard, b: SlayCard) => number>> = {
  drain: (a, b) => b.annualizedDrainCents - a.annualizedDrainCents,
  weight: (a, b) => b.severityWeight - a.severityWeight,
  monster: (a, b) => compareStrings(a.monsterClass, b.monsterClass),
};

/** Returns a new sorted array; ties fall back to vendor, then key, so the order is total. */
export function sortSlayCards(cards: readonly SlayCard[], by: SlaySortKey): SlayCard[] {
  const primary = COMPARATORS[by];
  return [...cards].sort((a, b) => primary(a, b) || compareStrings(a.vendor, b.vendor) || compareStrings(a.key, b.key));
}

export function totalAnnualDrainCents(cards: readonly SlayCard[]): number {
  return cards.reduce((sum, card) => sum + card.annualizedDrainCents, 0);
}
