import type { NormalizedRecord } from '@specforge/skeleton-core';

export const WEBHOOK_SOURCE = 'webhook';
export const HEARTBEAT_SOURCE = 'heartbeat';
export const PAYLOAD_SOURCE = 'payload_event';
export const SOURCES = [WEBHOOK_SOURCE, HEARTBEAT_SOURCE, PAYLOAD_SOURCE] as const;
export type TelemetrySource = (typeof SOURCES)[number];

export interface WebhookEvent {
  readonly id: string;
  readonly timestamp: number;
  readonly endpoint: string;
  readonly statusCode: number | undefined;
  readonly status: string | undefined;
  /** 5xx or timeout. */
  readonly failed: boolean;
}

export interface Heartbeat {
  readonly id: string;
  readonly timestamp: number;
  readonly serviceId: string;
  readonly expectedIntervalMs: number | undefined;
}

export interface PayloadEvent {
  readonly id: string;
  readonly timestamp: number;
  readonly schema: string;
  readonly status: string;
  readonly data: Readonly<Record<string, unknown>>;
}

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const positiveInt = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : undefined);
const httpStatus = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 100 && v <= 599 ? v : undefined);

/** Webhook deliveries in sorted order. Deliveries with neither a status code nor a status are ignored. */
export function webhookEvents(sortedRecords: readonly NormalizedRecord[]): WebhookEvent[] {
  const out: WebhookEvent[] = [];
  for (const r of sortedRecords) {
    if (r.source !== WEBHOOK_SOURCE || !nonEmpty(r.payload.endpoint)) continue;
    const statusCode = httpStatus(r.payload.statusCode);
    const status = nonEmpty(r.payload.status) ? r.payload.status.trim().toLowerCase() : undefined;
    if (statusCode === undefined && status === undefined) continue;
    out.push({
      id: r.id,
      timestamp: r.timestamp,
      endpoint: r.payload.endpoint.trim(),
      statusCode,
      status,
      failed: (statusCode !== undefined && statusCode >= 500) || status === 'timeout',
    });
  }
  return out;
}

export function heartbeats(sortedRecords: readonly NormalizedRecord[]): Heartbeat[] {
  const out: Heartbeat[] = [];
  for (const r of sortedRecords) {
    if (r.source !== HEARTBEAT_SOURCE || !nonEmpty(r.payload.serviceId)) continue;
    out.push({ id: r.id, timestamp: r.timestamp, serviceId: r.payload.serviceId.trim(), expectedIntervalMs: positiveInt(r.payload.expectedIntervalMs) });
  }
  return out;
}

export function payloadEvents(sortedRecords: readonly NormalizedRecord[]): PayloadEvent[] {
  const out: PayloadEvent[] = [];
  for (const r of sortedRecords) {
    const { data, status, schema } = r.payload;
    if (r.source !== PAYLOAD_SOURCE || !nonEmpty(status) || typeof data !== 'object' || data === null || Array.isArray(data)) continue;
    out.push({
      id: r.id,
      timestamp: r.timestamp,
      schema: nonEmpty(schema) ? schema.trim() : 'default',
      status: status.trim().toLowerCase(),
      data: data as Record<string, unknown>,
    });
  }
  return out;
}

/** Groups items by key, keeping each group in input (i.e. sorted) order. */
export function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

/** typeof, but with 'null' and 'array' told apart from 'object'. */
export function valueType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

/** Locale-independent ISO-8601 UTC, e.g. 2026-10-31T23:04:05.000Z. */
export function isoUtc(ms: number): string {
  return Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? new Date(ms).toISOString() : String(ms);
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 120) return `${Number.isInteger(s) ? s : s.toFixed(1)} s`;
  const m = Math.floor(s / 60);
  const rest = Math.round(s - m * 60);
  return rest === 0 ? `${m} min` : `${m} min ${rest} s`;
}
