import fc from 'fast-check';
import type { NormalizedRecord } from '@specforge/skeleton-core';
import { HEARTBEAT_SOURCE, PAYLOAD_SOURCE, WEBHOOK_SOURCE } from '../src/domain/telemetry';

export const FC_PARAMS = { numRuns: 500, seed: 20261031 } as const;

// Timestamps on a coarse 5 s grid most of the time, so ties and exact window boundaries are common.
const tsArb = fc.oneof(
  { arbitrary: fc.integer({ min: 0, max: 40 }).map((n) => n * 5_000), weight: 3 },
  { arbitrary: fc.integer({ min: 0, max: 200_000 }), weight: 1 },
);
const idArb = (prefix: string) => fc.constantFrom(...Array.from({ length: 8 }, (_, i) => `${prefix}${i + 1}`));

export const webhookRecordArb: fc.Arbitrary<NormalizedRecord> = fc.record({
  id: idArb('w'),
  timestamp: tsArb,
  source: fc.constant(WEBHOOK_SOURCE),
  payload: fc.record(
    {
      endpoint: fc.constantFrom('/hooks/stripe', '/hooks/github'),
      // Failures are over-represented so storms actually occur.
      statusCode: fc.oneof({ arbitrary: fc.constantFrom(500, 502, 503, 504), weight: 4 }, fc.constantFrom(200, 202, 404, 429)),
      status: fc.constantFrom('ok', 'timeout', 'error'),
      attempt: fc.integer({ min: 1, max: 6 }),
    },
    { requiredKeys: ['endpoint'] },
  ),
});

export const heartbeatRecordArb: fc.Arbitrary<NormalizedRecord> = fc.record({
  id: idArb('h'),
  timestamp: fc.oneof(fc.integer({ min: 0, max: 30 }).map((n) => n * 10_000), fc.integer({ min: 0, max: 300_000 })),
  source: fc.constant(HEARTBEAT_SOURCE),
  payload: fc.record(
    {
      serviceId: fc.constantFrom('billing-worker', 'email-worker'),
      expectedIntervalMs: fc.constantFrom(10_000, 20_000, 0, -5),
    },
    { requiredKeys: ['serviceId'] },
  ),
});

const dataArb = fc.record(
  {
    orderId: fc.oneof({ arbitrary: fc.constantFrom('o-1', 'o-2'), weight: 5 }, fc.integer()),
    amountCents: fc.oneof({ arbitrary: fc.nat({ max: 10_000 }), weight: 5 }, fc.constant('12.99'), fc.constant(null)),
    currency: fc.oneof({ arbitrary: fc.constant('USD'), weight: 5 }, fc.constant(840)),
    tags: fc.oneof({ arbitrary: fc.constant(['new']), weight: 5 }, fc.constant('new')),
  },
  // Keys go missing now and then so drift really occurs.
  { requiredKeys: [] },
);

export const payloadRecordArb: fc.Arbitrary<NormalizedRecord> = fc.record({
  id: idArb('p'),
  timestamp: tsArb,
  source: fc.constant(PAYLOAD_SOURCE),
  payload: fc.record({
    schema: fc.constantFrom('order.created', 'order.created', 'refund.issued'),
    status: fc.oneof({ arbitrary: fc.constant('ok'), weight: 5 }, fc.constant('error')),
    data: dataArb,
  }),
});

/** Records every rule must ignore without throwing: unknown sources and malformed payloads. */
export const junkRecordArb: fc.Arbitrary<NormalizedRecord> = fc.record({
  id: fc.string({ maxLength: 3 }),
  timestamp: fc.integer({ min: 0, max: 200_000 }),
  source: fc.constantFrom(WEBHOOK_SOURCE, HEARTBEAT_SOURCE, PAYLOAD_SOURCE, 'bank_csv'),
  payload: fc.dictionary(
    fc.constantFrom('endpoint', 'statusCode', 'status', 'serviceId', 'expectedIntervalMs', 'schema', 'data'),
    fc.oneof(fc.string({ maxLength: 3 }), fc.double(), fc.integer({ min: -600, max: 600 }), fc.constant(null), fc.array(fc.nat(), { maxLength: 2 })),
  ),
});

export const telemetryRecordsArb = fc.array(
  fc.oneof({ arbitrary: webhookRecordArb, weight: 4 }, { arbitrary: heartbeatRecordArb, weight: 3 }, { arbitrary: payloadRecordArb, weight: 4 }, junkRecordArb),
  { maxLength: 60 },
);

export const shuffledPairArb = telemetryRecordsArb.chain((records) =>
  fc.tuple(fc.constant(records), fc.shuffledSubarray(records, { minLength: records.length, maxLength: records.length })),
);
