import type { NormalizedRecord } from '@specforge/skeleton-core';
import { normalizeKey, parseTimestamp } from '@specforge/skeleton-ui';
import { BANK_SOURCE, USAGE_SOURCE, normalizeVendor } from '../domain/spend';

export interface ParseWarning {
  /** 1-based physical line where the row starts (0 for file-level problems). */
  readonly line: number;
  readonly message: string;
}

export interface ParseResult {
  readonly records: NormalizedRecord[];
  readonly warnings: ParseWarning[];
}

interface CsvRow {
  readonly line: number;
  readonly cells: string[];
}

/**
 * RFC 4180 tokenizer: quoted fields, "" escapes, embedded commas and newlines,
 * CRLF or LF. Never throws; an unterminated quote is reported and the partial
 * row is dropped.
 */
export function tokenizeCsv(text: string): { rows: CsvRow[]; warnings: ParseWarning[] } {
  const rows: CsvRow[] = [];
  const warnings: ParseWarning[] = [];
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  let cells: string[] = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowStart = 1;
  let rowHasContent = false;

  const endRow = () => {
    cells.push(field);
    if (rowHasContent || cells.length > 1 || field !== '') rows.push({ line: rowStart, cells });
    cells = [];
    field = '';
    rowHasContent = false;
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line++;
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      rowHasContent = true;
    } else if (ch === ',') {
      cells.push(field);
      field = '';
      rowHasContent = true;
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      endRow();
      line++;
      rowStart = line;
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    warnings.push({ line: rowStart, message: 'Unterminated quoted field; row skipped' });
  } else if (field !== '' || cells.length > 0 || rowHasContent) {
    endRow();
  }
  return { rows, warnings };
}

type ColumnMap = Map<string, number>;

function columnIndex(header: readonly string[], aliases: readonly string[]): number | undefined {
  const normalized = header.map(normalizeKey);
  for (const alias of aliases) {
    const idx = normalized.indexOf(alias);
    if (idx !== -1) return idx;
  }
  return undefined;
}

function buildColumns(header: readonly string[], spec: Readonly<Record<string, readonly string[]>>): ColumnMap {
  const map: ColumnMap = new Map();
  for (const [name, aliases] of Object.entries(spec)) {
    const idx = columnIndex(header, aliases);
    if (idx !== undefined) map.set(name, idx);
  }
  return map;
}

function cell(row: CsvRow, columns: ColumnMap, name: string): string | undefined {
  const idx = columns.get(name);
  if (idx === undefined) return undefined;
  const value = row.cells[idx];
  return value === undefined ? undefined : value.trim();
}

const MONEY = /^\(?-?\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\)?$/;

/**
 * "$1,234.5" -> 123450 cents using string arithmetic only (no float rounding).
 * Debits are often exported as negative or (parenthesised) numbers; the sign
 * is dropped because every bank row is treated as money leaving the account.
 */
export function parseAmountCents(raw: string): number | undefined {
  const match = MONEY.exec(raw.replace(/\s+/g, ''));
  if (!match) return undefined;
  const whole = Number(match[1]!.replace(/,/g, ''));
  const fraction = Number((match[2] ?? '').padEnd(2, '0'));
  const cents = whole * 100 + fraction;
  return Number.isSafeInteger(cents) ? cents : undefined;
}

function parseBool(raw: string | undefined): boolean {
  return raw !== undefined && /^(true|yes|y|1)$/i.test(raw);
}

function parseNonNegativeInt(raw: string | undefined): number | undefined {
  if (raw === undefined || !/^\d{1,9}$/.test(raw)) return undefined;
  return Number(raw);
}

const BANK_COLUMNS = {
  id: ['id', 'transactionid', 'txid', 'reference'],
  date: ['date', 'posteddate', 'postedat', 'timestamp', 'transactiondate'],
  vendor: ['vendor', 'merchant', 'payee', 'name'],
  amount: ['amount', 'amountusd', 'debit', 'charge'],
  description: ['description', 'memo', 'details'],
  planUpgrade: ['planupgrade', 'upgrade'],
} as const;

/** Bank / card statement CSV -> `bank_csv` records. */
export function parseBankCsv(text: string): ParseResult {
  const { rows, warnings } = tokenizeCsv(text);
  const records: NormalizedRecord[] = [];
  const [header, ...body] = rows;
  if (!header) return { records, warnings };

  const columns = buildColumns(header.cells, BANK_COLUMNS);
  for (const required of ['date', 'vendor', 'amount'] as const) {
    if (!columns.has(required)) {
      warnings.push({ line: header.line, message: `Missing required column "${required}"` });
    }
  }
  if (warnings.some((w) => w.message.startsWith('Missing required column'))) return { records, warnings };

  for (const row of body) {
    const timestamp = parseTimestamp(cell(row, columns, 'date'));
    const vendor = cell(row, columns, 'vendor') ?? '';
    const rawAmount = cell(row, columns, 'amount') ?? '';
    const amountCents = parseAmountCents(rawAmount);
    if (timestamp === undefined) {
      warnings.push({ line: row.line, message: 'Unrecognised date; row skipped' });
      continue;
    }
    if (normalizeVendor(vendor) === '') {
      warnings.push({ line: row.line, message: 'Empty vendor; row skipped' });
      continue;
    }
    if (amountCents === undefined) {
      warnings.push({ line: row.line, message: `Unrecognised amount "${rawAmount}"; row skipped` });
      continue;
    }
    records.push({
      id: cell(row, columns, 'id') || `row-${row.line}`,
      timestamp,
      source: BANK_SOURCE,
      payload: {
        vendor: normalizeVendor(vendor),
        vendorLabel: vendor.trim(),
        amountCents,
        description: cell(row, columns, 'description') ?? '',
        planUpgrade: parseBool(cell(row, columns, 'planUpgrade')),
      },
    });
  }
  return { records, warnings };
}

const USAGE_COLUMNS = {
  id: ['id', 'snapshotid'],
  date: ['date', 'reportedat', 'timestamp', 'asof'],
  vendor: ['vendor', 'app', 'product', 'service'],
  activeSeats: ['activeseats', 'seatsactive', 'activeusers'],
  daysSinceLastLogin: ['dayssincelastlogin', 'dayssincelogin', 'lastlogindays', 'idledays'],
} as const;

interface UsageFields {
  id?: string | undefined;
  date?: unknown;
  vendor?: unknown;
  activeSeats?: unknown;
  daysSinceLastLogin?: unknown;
}

function usageRecord(fields: UsageFields, line: number, warnings: ParseWarning[]): NormalizedRecord | undefined {
  const vendor = typeof fields.vendor === 'string' ? fields.vendor : '';
  if (normalizeVendor(vendor) === '') {
    warnings.push({ line, message: 'Usage row without vendor; skipped' });
    return undefined;
  }
  const timestamp = fields.date === undefined || fields.date === '' ? 0 : parseTimestamp(fields.date);
  if (timestamp === undefined) {
    warnings.push({ line, message: 'Unrecognised usage date; row skipped' });
    return undefined;
  }
  const toInt = (v: unknown) => (typeof v === 'number' ? (Number.isSafeInteger(v) && v >= 0 ? v : undefined) : parseNonNegativeInt(typeof v === 'string' ? v.trim() : undefined));
  const activeSeats = toInt(fields.activeSeats);
  const daysSinceLastLogin = toInt(fields.daysSinceLastLogin);
  if (activeSeats === undefined && daysSinceLastLogin === undefined) {
    warnings.push({ line, message: `Usage row for "${vendor.trim()}" has neither activeSeats nor daysSinceLastLogin; skipped` });
    return undefined;
  }
  const payload: Record<string, unknown> = { vendor: normalizeVendor(vendor), vendorLabel: vendor.trim() };
  if (activeSeats !== undefined) payload.activeSeats = activeSeats;
  if (daysSinceLastLogin !== undefined) payload.daysSinceLastLogin = daysSinceLastLogin;
  return { id: fields.id || `usage-${line}`, timestamp, source: USAGE_SOURCE, payload };
}

function pickField(obj: Record<string, unknown>, aliases: readonly string[]): unknown {
  for (const [key, value] of Object.entries(obj)) {
    if (aliases.includes(normalizeKey(key))) return value;
  }
  return undefined;
}

/**
 * Seat / usage telemetry as CSV, a JSON array of objects, or JSONL.
 * Empty input is valid and yields no records (the zombie rule then stays silent).
 */
export function parseUsageTelemetry(text: string): ParseResult {
  const trimmed = text.trim();
  const records: NormalizedRecord[] = [];
  const warnings: ParseWarning[] = [];
  if (trimmed === '') return { records, warnings };

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let items: unknown[] = [];
    try {
      const parsed: unknown = JSON.parse(trimmed);
      items = Array.isArray(parsed) ? parsed : [parsed];
    } catch {
      items = [];
      trimmed.split(/\r?\n/).forEach((lineText, i) => {
        if (lineText.trim() === '') return;
        try {
          items[i] = JSON.parse(lineText);
        } catch {
          warnings.push({ line: i + 1, message: 'Invalid JSON; line skipped' });
        }
      });
    }
    items.forEach((item, i) => {
      if (item === undefined) return;
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        warnings.push({ line: i + 1, message: 'Usage entry is not an object; skipped' });
        return;
      }
      const obj = item as Record<string, unknown>;
      const rawId = pickField(obj, USAGE_COLUMNS.id);
      const record = usageRecord(
        {
          id: typeof rawId === 'string' ? rawId : undefined,
          date: pickField(obj, USAGE_COLUMNS.date),
          vendor: pickField(obj, USAGE_COLUMNS.vendor),
          activeSeats: pickField(obj, USAGE_COLUMNS.activeSeats),
          daysSinceLastLogin: pickField(obj, USAGE_COLUMNS.daysSinceLastLogin),
        },
        i + 1,
        warnings,
      );
      if (record) records.push(record);
    });
    return { records, warnings };
  }

  const { rows, warnings: csvWarnings } = tokenizeCsv(trimmed);
  warnings.push(...csvWarnings);
  const [header, ...body] = rows;
  if (!header) return { records, warnings };
  const columns = buildColumns(header.cells, USAGE_COLUMNS);
  if (!columns.has('vendor')) {
    warnings.push({ line: header.line, message: 'Missing required column "vendor"' });
    return { records, warnings };
  }
  for (const row of body) {
    const record = usageRecord(
      {
        id: cell(row, columns, 'id'),
        date: cell(row, columns, 'date'),
        vendor: cell(row, columns, 'vendor'),
        activeSeats: cell(row, columns, 'activeSeats'),
        daysSinceLastLogin: cell(row, columns, 'daysSinceLastLogin'),
      },
      row.line,
      warnings,
    );
    if (record) records.push(record);
  }
  return { records, warnings };
}
