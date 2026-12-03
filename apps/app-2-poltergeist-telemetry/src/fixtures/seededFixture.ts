import { DEFAULT_SEED, createSeededRng, type SeededRng } from '@specforge/skeleton-core';

/**
 * Deterministic JSONL event stream (seed 20261031): 60 events over 10 minutes
 * of Halloween night. Planted anomalies:
 *   - 1 retry storm: /hooks/stripe fails 6 times in a row within ~40 s
 *   - 1 heartbeat flatline: billing-worker is silent for ~3 min (expects 30 s)
 *   - 2 schema drifts in order.created: `currency` dropped, `amountCents` sent as a string
 * Everything else is noise that must not trip any rule: jittered heartbeats,
 * isolated webhook failures and 4xx responses, an `error` payload event, and
 * healthy orders.
 */
export const FIXTURE_START = Date.UTC(2026, 9, 31, 23, 0, 0);

interface RawEvent {
  readonly t: number;
  readonly body: Record<string, unknown>;
}

const S = 1_000;

function heartbeatsFor(rng: SeededRng, serviceId: string, intervalMs: number, times: readonly number[]): RawEvent[] {
  return times.map((t) => ({
    t: Math.max(0, t + rng.int(-1_500, 1_500)),
    body: { type: 'heartbeat', serviceId, expectedIntervalMs: intervalMs },
  }));
}

function webhook(rng: SeededRng, t: number, endpoint: string, statusCode: number | 'timeout', attempt = 1): RawEvent {
  const body: Record<string, unknown> = { type: 'webhook', endpoint, attempt };
  if (statusCode === 'timeout') {
    body.status = 'timeout';
  } else {
    body.statusCode = statusCode;
    body.status = statusCode < 400 ? 'ok' : 'error';
  }
  return { t: t + rng.int(-800, 800), body };
}

function order(rng: SeededRng, t: number, n: number, mutate?: (data: Record<string, unknown>) => void): RawEvent {
  const data: Record<string, unknown> = {
    orderId: `ord-${1000 + n}`,
    customerId: `cus-${rng.int(100, 999)}`,
    amountCents: rng.int(500, 25_000),
    currency: 'USD',
    items: rng.int(1, 5),
  };
  mutate?.(data);
  return { t: t + rng.int(-1_000, 1_000), body: { type: 'payload_event', schema: 'order.created', status: 'ok', data } };
}

const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

export function createTelemetryFixture(seed: number = DEFAULT_SEED): string {
  const rng = createSeededRng(seed);
  const events: RawEvent[] = [];

  // Heartbeats (27): billing-worker every 30 s with a gap from 150 s to 330 s; email-worker every 60 s.
  events.push(...heartbeatsFor(rng, 'billing-worker', 30 * S, [...range(0, 150 * S, 30 * S), ...range(330 * S, 600 * S, 30 * S)]));
  events.push(...heartbeatsFor(rng, 'email-worker', 60 * S, range(0, 600 * S, 60 * S)));

  // Orders (12): 5 healthy baseline events, 6 later healthy ones (2 drifted), 1 error event.
  let n = 0;
  for (const t of [5, 25, 45, 70, 95, 140, 200, 320, 450]) events.push(order(rng, t * S, ++n));
  events.push(order(rng, 260 * S, ++n, (d) => delete d.currency));
  events.push(order(rng, 380 * S, ++n, (d) => (d.amountCents = `${Math.floor(Number(d.amountCents) / 100)}.99`)));
  events.push({ t: 300 * S, body: { type: 'payload_event', schema: 'order.created', status: 'error', data: { error: 'card_declined' } } });

  // Stripe webhooks (13): healthy, then a 6-failure storm with retries, then recovery.
  for (const t of [10, 50, 100, 160]) events.push(webhook(rng, t * S, '/hooks/stripe', 200));
  const storm: (number | 'timeout')[] = [503, 503, 'timeout', 502, 503, 504];
  storm.forEach((code, i) => events.push(webhook(rng, (210 + i * 8) * S, '/hooks/stripe', code, i + 1)));
  for (const t of [280, 400, 520]) events.push(webhook(rng, t * S, '/hooks/stripe', 200));

  // GitHub webhooks (8): one isolated 500 that recovers, one 404; never a storm.
  for (const t of [30, 130, 230, 330, 360, 480]) events.push(webhook(rng, t * S, '/hooks/github', 200));
  events.push(webhook(rng, 300 * S, '/hooks/github', 500));
  events.push(webhook(rng, 420 * S, '/hooks/github', 404));

  // Chronological log order; ids follow it.
  const sorted = events.map((e, i) => ({ ...e, i })).sort((a, b) => a.t - b.t || a.i - b.i);
  return `${sorted
    .map((e, idx) => JSON.stringify({ id: `evt-${String(idx + 1).padStart(4, '0')}`, ts: new Date(FIXTURE_START + e.t).toISOString(), ...e.body }))
    .join('\n')}\n`;
}
