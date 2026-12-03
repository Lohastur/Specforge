import type { NormalizedRecord } from '@specforge/skeleton-core';
import { normalizeKey, parseJsonlRecords, parseTimestamp, type ParseResult } from '@specforge/skeleton-ui';
import { HEARTBEAT_SOURCE, PAYLOAD_SOURCE, WEBHOOK_SOURCE } from '../domain/telemetry';

export type { ParseResult, ParseWarning } from '@specforge/skeleton-ui';

const TYPE_ALIASES: Readonly<Record<string, string>> = {
  webhook: WEBHOOK_SOURCE,
  webhookdelivery: WEBHOOK_SOURCE,
  heartbeat: HEARTBEAT_SOURCE,
  payloadevent: PAYLOAD_SOURCE,
  payload: PAYLOAD_SOURCE,
  event: PAYLOAD_SOURCE,
};

const FIELD_ALIASES: Readonly<Record<string, readonly string[]>> = {
  id: ['id', 'eventid', 'uuid'],
  ts: ['ts', 'timestamp', 'time', 'at', 'occurredat'],
  type: ['type', 'kind', 'source'],
  endpoint: ['endpoint', 'url', 'path', 'route'],
  statusCode: ['statuscode', 'httpstatus', 'code'],
  status: ['status', 'outcome', 'result'],
  attempt: ['attempt', 'retry', 'try'],
  serviceId: ['serviceid', 'service', 'worker'],
  expectedIntervalMs: ['expectedintervalms', 'intervalms'],
  schema: ['schema', 'eventtype', 'name'],
  data: ['data', 'body', 'payload'],
};

function field(obj: Record<string, unknown>, name: keyof typeof FIELD_ALIASES): unknown {
  const aliases = FIELD_ALIASES[name] as readonly string[];
  for (const alias of aliases) {
    for (const [key, value] of Object.entries(obj)) if (normalizeKey(key) === alias) return value;
  }
  return undefined;
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined);
const int = (v: unknown) => {
  if (typeof v === 'number' && Number.isSafeInteger(v)) return v;
  if (typeof v === 'string' && /^\d{1,9}$/.test(v.trim())) return Number(v.trim());
  return undefined;
};

function toRecord(obj: Record<string, unknown>, line: number): NormalizedRecord | string {
  const rawType = str(field(obj, 'type'));
  const source = rawType ? TYPE_ALIASES[normalizeKey(rawType)] : undefined;
  if (!source) return `Unknown event type ${rawType ? `"${rawType}"` : '(missing)'}; line skipped`;
  const timestamp = parseTimestamp(field(obj, 'ts'));
  if (timestamp === undefined) return 'Missing or unrecognised timestamp; line skipped';
  const rawId = field(obj, 'id');
  const id = typeof rawId === 'number' && Number.isFinite(rawId) ? String(rawId) : (str(rawId) ?? `line-${line}`);

  const payload: Record<string, unknown> = {};
  if (source === WEBHOOK_SOURCE) {
    const endpoint = str(field(obj, 'endpoint'));
    if (!endpoint) return 'Webhook event without endpoint; line skipped';
    payload.endpoint = endpoint;
    const statusCode = int(field(obj, 'statusCode'));
    const status = str(field(obj, 'status'));
    if (statusCode === undefined && status === undefined) return 'Webhook event without statusCode or status; line skipped';
    if (statusCode !== undefined) payload.statusCode = statusCode;
    if (status !== undefined) payload.status = status;
    const attempt = int(field(obj, 'attempt'));
    if (attempt !== undefined) payload.attempt = attempt;
  } else if (source === HEARTBEAT_SOURCE) {
    const serviceId = str(field(obj, 'serviceId'));
    if (!serviceId) return 'Heartbeat without serviceId; line skipped';
    payload.serviceId = serviceId;
    const interval = int(field(obj, 'expectedIntervalMs'));
    if (interval !== undefined && interval > 0) payload.expectedIntervalMs = interval;
  } else {
    const data = field(obj, 'data');
    const status = str(field(obj, 'status'));
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return 'Payload event without a data object; line skipped';
    if (!status) return 'Payload event without status; line skipped';
    payload.schema = str(field(obj, 'schema')) ?? 'default';
    payload.status = status;
    payload.data = data;
  }
  return { id, timestamp, source, payload };
}

/** REQ-APP2-01: JSONL telemetry → NormalizedRecord[]. Bad lines are skipped and reported, never thrown. */
export function parseTelemetryJsonl(text: string): ParseResult {
  return parseJsonlRecords(text, { toRecord });
}
