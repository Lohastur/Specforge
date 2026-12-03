import type { NormalizedRecord } from '@specforge/skeleton-core';

export const DAY_MS = 86_400_000;
export const BANK_SOURCE = 'bank_csv';
export const USAGE_SOURCE = 'usage_telemetry';

export interface Charge {
  readonly id: string;
  readonly timestamp: number;
  readonly vendor: string;
  readonly vendorLabel: string;
  readonly amountCents: number;
  readonly planUpgrade: boolean;
}

export interface UsageSnapshot {
  readonly id: string;
  readonly timestamp: number;
  readonly vendor: string;
  readonly activeSeats: number | undefined;
  readonly daysSinceLastLogin: number | undefined;
}

export interface Cadence {
  readonly label: 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'irregular';
  readonly periodsPerYear: number;
}

/** Gaps at or under this are treated as re-billing noise (duplicates, retries), not a billing cycle. */
export const MIN_CYCLE_GAP_MS = 2 * DAY_MS;
const IRREGULAR: Cadence = { label: 'irregular', periodsPerYear: 1 };

/** Canonical vendor key: case, surrounding space and repeated whitespace do not matter. */
export function normalizeVendor(vendor: string): string {
  return vendor.trim().toLowerCase().replace(/\s+/g, ' ');
}

function nonNegativeInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function toCharge(record: NormalizedRecord): Charge | undefined {
  if (record.source !== BANK_SOURCE) return undefined;
  const { vendor, vendorLabel, amountCents, planUpgrade } = record.payload;
  const cents = nonNegativeInt(amountCents);
  if (typeof vendor !== 'string' || normalizeVendor(vendor) === '' || cents === undefined) return undefined;
  return {
    id: record.id,
    timestamp: record.timestamp,
    vendor: normalizeVendor(vendor),
    vendorLabel: typeof vendorLabel === 'string' && vendorLabel.trim() !== '' ? vendorLabel.trim() : vendor.trim(),
    amountCents: cents,
    planUpgrade: planUpgrade === true,
  };
}

/** Valid bank charges grouped by vendor, each group in the engine's (timestamp, id) order. */
export function chargesByVendor(sortedRecords: readonly NormalizedRecord[]): Map<string, Charge[]> {
  const groups = new Map<string, Charge[]>();
  for (const record of sortedRecords) {
    const charge = toCharge(record);
    if (!charge) continue;
    const group = groups.get(charge.vendor);
    if (group) group.push(charge);
    else groups.set(charge.vendor, [charge]);
  }
  return groups;
}

/** Most recent usage snapshot per vendor (last one in sorted order). */
export function latestUsageByVendor(sortedRecords: readonly NormalizedRecord[]): Map<string, UsageSnapshot> {
  const latest = new Map<string, UsageSnapshot>();
  for (const record of sortedRecords) {
    if (record.source !== USAGE_SOURCE) continue;
    const { vendor, activeSeats, daysSinceLastLogin } = record.payload;
    if (typeof vendor !== 'string' || normalizeVendor(vendor) === '') continue;
    const key = normalizeVendor(vendor);
    latest.set(key, {
      id: record.id,
      timestamp: record.timestamp,
      vendor: key,
      activeSeats: nonNegativeInt(activeSeats),
      daysSinceLastLogin: nonNegativeInt(daysSinceLastLogin),
    });
  }
  return latest;
}

/** Classifies the gap between two charges into a billing cadence. */
export function cadenceFromGap(gapMs: number): Cadence {
  const days = gapMs / DAY_MS;
  if (days <= 10) return { label: 'weekly', periodsPerYear: 52 };
  if (days <= 45) return { label: 'monthly', periodsPerYear: 12 };
  if (days <= 120) return { label: 'quarterly', periodsPerYear: 4 };
  return { label: 'yearly', periodsPerYear: 1 };
}

/**
 * Billing cadence of a vendor from the lower median of its gaps longer than
 * 48 h. Returns undefined when there is no such gap, i.e. not recurring.
 */
export function recurringCadence(charges: readonly Charge[]): Cadence | undefined {
  const gaps: number[] = [];
  for (let i = 1; i < charges.length; i++) {
    const gap = charges[i]!.timestamp - charges[i - 1]!.timestamp;
    if (gap > MIN_CYCLE_GAP_MS) gaps.push(gap);
  }
  if (gaps.length === 0) return undefined;
  gaps.sort((a, b) => a - b);
  return cadenceFromGap(gaps[Math.floor((gaps.length - 1) / 2)]!);
}

/** Cadence for annualizing a one-off delta: the vendor's cycle if it has one, otherwise counted once. */
export function cadenceOrIrregular(charges: readonly Charge[]): Cadence {
  return recurringCadence(charges) ?? IRREGULAR;
}

/** Locale-independent "$1,234.56". Findings are hashed, so formatting must not vary by browser locale. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  const dollars = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}$${dollars}.${(abs % 100).toString().padStart(2, '0')}`;
}
