import fc from 'fast-check';
import type { NormalizedRecord } from '@specforge/skeleton-core';
import { parseEventJsonl } from '@specforge/skeleton-ui';
import sample from '../src/fixtures/sample.jsonl?raw';

export const FC_PARAMS = { numRuns: 500, seed: 20261031 } as const;

/** The app's sample events, parsed exactly as the UI parses them. */
export const sampleRecords: readonly NormalizedRecord[] = parseEventJsonl(sample).records;

const ID_POOL = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'];
const t0 = sampleRecords.reduce((min, r) => Math.min(min, r.timestamp), Number.POSITIVE_INFINITY);
const BASE_TIME = Number.isFinite(t0) ? t0 : 0;

/**
 * Domain-shaped records: copies of sample events with ids and timestamps from
 * small pools (so ties and collisions happen) and the occasional dropped or
 * corrupted payload field (so rules must handle bad data).
 */
export const sampleLikeRecordArb: fc.Arbitrary<NormalizedRecord> =
  sampleRecords.length === 0
    ? fc.constant({ id: 'r1', timestamp: BASE_TIME, source: 'event', payload: {} })
    : fc
        .record({
          base: fc.constantFrom(...sampleRecords),
          keepId: fc.boolean(),
          id: fc.constantFrom(...ID_POOL),
          shift: fc.oneof(fc.constant(0), fc.integer({ min: -3, max: 3 }).map((n) => n * 60_000), fc.integer({ min: -600_000, max: 600_000 })),
          corrupt: fc.option(fc.tuple(fc.nat(), fc.oneof(fc.constant(undefined), fc.constant(null), fc.string({ maxLength: 3 }), fc.integer({ min: -9, max: 9 }))), { freq: 4 }),
        })
        .map(({ base, keepId, id, shift, corrupt }) => {
          const payload: Record<string, unknown> = { ...base.payload };
          if (corrupt) {
            const keys = Object.keys(payload);
            const [index, value] = corrupt;
            if (keys.length > 0) {
              const key = keys[index % keys.length]!;
              if (value === undefined) delete payload[key];
              else payload[key] = value;
            }
          }
          return { id: keepId ? base.id : id, timestamp: base.timestamp + shift, source: base.source, payload };
        });

/** Records the rules must ignore without throwing. */
export const junkRecordArb: fc.Arbitrary<NormalizedRecord> = fc.record({
  id: fc.string({ maxLength: 3 }),
  timestamp: fc.integer({ min: BASE_TIME - 600_000, max: BASE_TIME + 600_000 }),
  source: fc.constantFrom('event', 'other', ...new Set(sampleRecords.map((r) => r.source))),
  payload: fc.dictionary(fc.string({ maxLength: 8 }), fc.oneof(fc.string({ maxLength: 4 }), fc.double(), fc.integer(), fc.boolean(), fc.constant(null))),
});

export const recordsArb = fc.array(fc.oneof({ arbitrary: sampleLikeRecordArb, weight: 5 }, junkRecordArb), { maxLength: 40 });

export const shuffledPairArb = recordsArb.chain((records) =>
  fc.tuple(fc.constant(records), fc.shuffledSubarray(records, { minLength: records.length, maxLength: records.length })),
);
