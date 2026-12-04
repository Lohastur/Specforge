import { totalAnnualDrainCents, type SlayCard } from './slayCards';

/** Slay Card filters (spec 06 REQ-APP1-05), each bound to one rule id. */
export const SLAY_FILTERS = ['all', 'fee-creep', 'duplicate', 'zombie'] as const;
export type SlayFilter = (typeof SLAY_FILTERS)[number];

export const FILTER_RULE: Readonly<Record<Exclude<SlayFilter, 'all'>, string>> = {
  'fee-creep': 'rule-fee-creep',
  duplicate: 'rule-duplicate-charge',
  zombie: 'rule-zombie-subscription',
};

export const FILTER_LABELS: Readonly<Record<SlayFilter, string>> = {
  all: 'All',
  'fee-creep': 'Fee creep',
  duplicate: 'Duplicate',
  zombie: 'Zombie',
};

export function filterSlayCards(cards: readonly SlayCard[], filter: SlayFilter): SlayCard[] {
  return filter === 'all' ? [...cards] : cards.filter((card) => card.ruleId === FILTER_RULE[filter]);
}

export function filterCounts(cards: readonly SlayCard[]): Readonly<Record<SlayFilter, number>> {
  const counts: Record<SlayFilter, number> = { all: cards.length, 'fee-creep': 0, duplicate: 0, zombie: 0 };
  for (const filter of SLAY_FILTERS) if (filter !== 'all') counts[filter] = filterSlayCards(cards, filter).length;
  return counts;
}

export interface DrainBreakdown {
  /** Fee creep, per year, in integer cents. */
  readonly feeCreepCents: number;
  /** Zombie subscriptions, per year. */
  readonly zombieCents: number;
  /** One-time refunds for duplicate charges. */
  readonly duplicateCents: number;
  /** Cards from rules added later, so the parts always add up to the total. */
  readonly otherCents: number;
  readonly totalCents: number;
}

/** Splits the total recoverable drain by rule (spec 06 REQ-APP1-04). The parts sum exactly to the Slay Cards total. */
export function drainBreakdown(cards: readonly SlayCard[]): DrainBreakdown {
  const sum = (filter: Exclude<SlayFilter, 'all'>) => totalAnnualDrainCents(filterSlayCards(cards, filter));
  const totalCents = totalAnnualDrainCents(cards);
  const feeCreepCents = sum('fee-creep');
  const zombieCents = sum('zombie');
  const duplicateCents = sum('duplicate');
  return { feeCreepCents, zombieCents, duplicateCents, otherCents: totalCents - feeCreepCents - zombieCents - duplicateCents, totalCents };
}
