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
