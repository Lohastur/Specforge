import type { NormalizedRecord } from '@specforge/skeleton-core';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/;
const ZONED_DATE_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/i;
const EPOCH_MS = /^-?\d{1,16}$/;

/**
 * Parses a timestamp to epoch ms without depending on the viewer's timezone:
 * ISO dates and zone-less ISO date-times are read as UTC, explicit offsets are
 * honoured, and integers are taken as epoch ms. Anything else is rejected so
 * that two users never get different scores from the same file.
 */
export function parseTimestamp(raw: unknown): number | undefined {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined;
  if (typeof raw !== 'string') return undefined;
  const s = raw.trim();
  let ms: number;
  if (EPOCH_MS.test(s)) ms = Number(s);
  else if (DATE_ONLY.test(s)) ms = Date.parse(`${s}T00:00:00Z`);
  else if (LOCAL_DATE_TIME.test(s)) ms = Date.parse(`${s.replace(' ', 'T')}Z`);
  else if (ZONED_DATE_TIME.test(s)) ms = Date.parse(s.replace(' ', 'T'));
  else return undefined;
  return Number.isFinite(ms) ? ms : undefined;
}

/** Lower-cases and strips everything but letters and digits: "Active Seats" and "active_seats" both become "activeseats". */
export function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export interface ParseWarning {
  /** 1-based physical line where the problem starts (0 for file-level problems). */
  readonly line: number;
  readonly message: string;
}

export interface ParseResult {
  readonly records: NormalizedRecord[];
  readonly warnings: ParseWarning[];
}

export interface JsonlOptions {
  /**
   * Maps one parsed JSON object to a record, or returns a warning message to
   * skip the line. `line` is 1-based. May throw; that is reported as a warning.
   */
  readonly toRecord: (value: Record<string, unknown>, line: number) => NormalizedRecord | string;
}

/**
 * Newline-delimited JSON → records. Never throws: invalid JSON, non-object
 * values and rejected objects become warnings with their line number.
 */
export function parseJsonlRecords(text: string, { toRecord }: JsonlOptions): ParseResult {
  const records: NormalizedRecord[] = [];
  const warnings: ParseWarning[] = [];
  const lines = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = (lines[i] as string).trim();
    if (raw === '' || raw.startsWith('//')) continue;
    const line = i + 1;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      warnings.push({ line, message: 'Invalid JSON; line skipped' });
      continue;
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      warnings.push({ line, message: 'Line is not a JSON object; skipped' });
      continue;
    }
    let result: NormalizedRecord | string;
    try {
      result = toRecord(value as Record<string, unknown>, line);
    } catch (error) {
      result = error instanceof Error ? error.message : String(error);
    }
    if (typeof result === 'string') warnings.push({ line, message: result });
    else records.push(result);
  }
  return { records, warnings };
}

const EVENT_ID_KEYS = ['id', 'eventid', 'runid', 'uuid'];
const EVENT_TIME_KEYS = ['ts', 'timestamp', 'time', 'at', 'occurredat', 'startedat'];
const EVENT_SOURCE_KEYS = ['type', 'source', 'kind'];

function takeField(obj: Record<string, unknown>, aliases: readonly string[]): [string, unknown] | undefined {
  for (const alias of aliases) {
    for (const [key, value] of Object.entries(obj)) if (normalizeKey(key) === alias) return [key, value];
  }
  return undefined;
}

/**
 * Generic JSONL for new domain apps: every line is one event with an id, a
 * timestamp and a type. The type becomes `source`; all other fields become the
 * payload unchanged, so rules read exactly what the producer wrote.
 */
export function parseEventJsonl(text: string, defaultSource = 'event'): ParseResult {
  return parseJsonlRecords(text, {
    toRecord(obj, line) {
      const time = takeField(obj, EVENT_TIME_KEYS);
      const timestamp = parseTimestamp(time?.[1]);
      if (timestamp === undefined) return 'Missing or unrecognised timestamp (ts); line skipped';
      const id = takeField(obj, EVENT_ID_KEYS);
      const source = takeField(obj, EVENT_SOURCE_KEYS);
      const payload: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(obj)) {
        if (key !== time?.[0] && key !== id?.[0] && key !== source?.[0]) payload[key] = value;
      }
      const idValue = id?.[1];
      return {
        id: typeof idValue === 'string' && idValue.trim() !== '' ? idValue.trim() : typeof idValue === 'number' && Number.isFinite(idValue) ? String(idValue) : `line-${line}`,
        timestamp,
        source: typeof source?.[1] === 'string' && source[1].trim() !== '' ? source[1].trim() : defaultSource,
        payload,
      };
    },
  });
}
