import fc from 'fast-check';
import type { NormalizedRecord } from '@specforge/skeleton-core';
import { BANK_SOURCE, DAY_MS, USAGE_SOURCE } from '../src/domain/spend';

export const FC_PARAMS = { numRuns: 500, seed: 20261031 } as const;

// Small vendor and id pools so that groups, ties and duplicates are frequent.
const vendorArb = fc.constantFrom('Netflix', 'netflix ', 'Zoom', 'Notion', 'Spotify');
const idArb = fc.constantFrom('t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8');

export const bankRecordArb: fc.Arbitrary<NormalizedRecord> = fc.record({
  id: idArb,
  timestamp: fc.oneof(fc.integer({ min: 0, max: 200 }).map((d) => d * DAY_MS), fc.integer({ min: 0, max: 200 * DAY_MS })),
  source: fc.constant(BANK_SOURCE),
  payload: fc.record({
    vendor: vendorArb,
    amountCents: fc.oneof(fc.constantFrom(999, 1049, 1050, 1051, 1599, 2000), fc.nat({ max: 50_000 })),
    planUpgrade: fc.boolean(),
  }),
});

export const usageRecordArb: fc.Arbitrary<NormalizedRecord> = fc.record({
  id: fc.constantFrom('u1', 'u2', 'u3'),
  timestamp: fc.integer({ min: 0, max: 200 * DAY_MS }),
  source: fc.constant(USAGE_SOURCE),
  payload: fc.record(
    {
      vendor: vendorArb,
      activeSeats: fc.nat({ max: 5 }),
      daysSinceLastLogin: fc.nat({ max: 120 }),
    },
    { requiredKeys: ['vendor'] },
  ),
});

/** Records the rules must ignore without crashing: wrong sources and malformed payloads. */
export const junkRecordArb: fc.Arbitrary<NormalizedRecord> = fc.record({
  id: fc.string({ maxLength: 4 }),
  timestamp: fc.integer({ min: 0, max: 200 * DAY_MS }),
  source: fc.constantFrom(BANK_SOURCE, USAGE_SOURCE, 'other'),
  payload: fc.dictionary(
    fc.constantFrom('vendor', 'amountCents', 'activeSeats', 'daysSinceLastLogin', 'planUpgrade'),
    fc.oneof(fc.string({ maxLength: 4 }), fc.double(), fc.integer({ min: -100, max: 100 }), fc.constant(null)),
  ),
});

export const spendRecordsArb = fc.array(fc.oneof({ arbitrary: bankRecordArb, weight: 5 }, usageRecordArb, junkRecordArb), {
  maxLength: 40,
});

export const shuffledPairArb = spendRecordsArb.chain((records) =>
  fc.tuple(fc.constant(records), fc.shuffledSubarray(records, { minLength: records.length, maxLength: records.length })),
);
