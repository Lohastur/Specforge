import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseAmountCents, parseBankCsv, parseUsageTelemetry, tokenizeCsv } from '../../src/parsers/csvParser';
import { FC_PARAMS } from '../arbitraries';

describe('tokenizeCsv', () => {
  it('handles quotes, escaped quotes, embedded commas/newlines, CRLF and BOM', () => {
    const { rows, warnings } = tokenizeCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\n"multi\nline",z\n');
    expect(warnings).toEqual([]);
    expect(rows.map((r) => r.cells)).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['multi\nline', 'z'],
    ]);
    expect(rows.map((r) => r.line)).toEqual([1, 2, 3]);
  });

  it('reports an unterminated quote instead of throwing', () => {
    const { rows, warnings } = tokenizeCsv('a,b\n"open,1\n');
    expect(rows).toHaveLength(1);
    expect(warnings).toHaveLength(1);
  });
});

describe('parseAmountCents', () => {
  it('parses money strings without float rounding', () => {
    expect(parseAmountCents('15.49')).toBe(1549);
    expect(parseAmountCents('$1,234.5')).toBe(123450);
    expect(parseAmountCents('-0.10')).toBe(10);
    expect(parseAmountCents('(54.99)')).toBe(5499);
    expect(parseAmountCents('0.29')).toBe(29); // 0.29 * 100 = 28.999999999999996 in floats
    expect(parseAmountCents('12.345')).toBeUndefined();
    expect(parseAmountCents('abc')).toBeUndefined();
  });

  it('round-trips every cent value exactly', () => {
    fc.assert(
      fc.property(fc.nat({ max: 10_000_000 }), (cents) => {
        const text = `${Math.floor(cents / 100)}.${(cents % 100).toString().padStart(2, '0')}`;
        expect(parseAmountCents(text)).toBe(cents);
      }),
      FC_PARAMS,
    );
  });
});

describe('parseBankCsv', () => {
  it('normalizes rows and reports bad ones with their line numbers', () => {
    const csv = [
      'Transaction ID,Date,Merchant,Amount,Plan Upgrade',
      'T1,2026-08-01,  Netflix  ,15.49,no',
      'T2,not-a-date,Netflix,15.49,',
      'T3,2026-08-02,,15.49,',
      'T4,2026-08-03 10:30,Slack,"1,050.00",yes',
      'T5,2026-08-04,Zoom,ten dollars,',
    ].join('\n');
    const { records, warnings } = parseBankCsv(csv);
    expect(records).toEqual([
      {
        id: 'T1',
        timestamp: Date.UTC(2026, 7, 1),
        source: 'bank_csv',
        payload: { vendor: 'netflix', vendorLabel: 'Netflix', amountCents: 1549, description: '', planUpgrade: false },
      },
      {
        id: 'T4',
        timestamp: Date.UTC(2026, 7, 3, 10, 30),
        source: 'bank_csv',
        payload: { vendor: 'slack', vendorLabel: 'Slack', amountCents: 105000, description: '', planUpgrade: true },
      },
    ]);
    expect(warnings.map((w) => w.line)).toEqual([3, 4, 6]);
  });

  it('refuses files without the required columns', () => {
    const { records, warnings } = parseBankCsv('foo,bar\n1,2\n');
    expect(records).toEqual([]);
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('never throws on arbitrary input (parser resilience)', () => {
    const header = fc.constantFrom('', 'id,date,vendor,amount\n', 'date,vendor,amount,plan_upgrade\n');
    const csvish = fc.array(fc.oneof(fc.string(), fc.constantFrom(',', '"', '\n', '\r\n', '""', '2026-01-01', '9.99')), { maxLength: 40 }).map((p) => p.join(''));
    fc.assert(
      fc.property(header, fc.oneof(fc.string(), csvish), (h, body) => {
        const result = parseBankCsv(h + body);
        for (const r of result.records) expect(Number.isFinite(r.timestamp)).toBe(true);
      }),
      FC_PARAMS,
    );
  });
});

describe('parseUsageTelemetry', () => {
  it('accepts CSV, JSON arrays and JSONL', () => {
    const csv = parseUsageTelemetry('vendor,active_seats,days_since_last_login\nZoom,0,12\n');
    const json = parseUsageTelemetry('[{"vendor":"Zoom","activeSeats":0,"daysSinceLastLogin":12}]');
    const jsonl = parseUsageTelemetry('{"vendor":"Zoom","activeSeats":0,"daysSinceLastLogin":12}\n{bad json}\n');
    for (const result of [csv, json, jsonl]) {
      expect(result.records).toHaveLength(1);
      expect(result.records[0]?.payload).toEqual({ vendor: 'zoom', vendorLabel: 'Zoom', activeSeats: 0, daysSinceLastLogin: 12 });
    }
    expect(jsonl.warnings).toHaveLength(1);
    expect(parseUsageTelemetry('   ')).toEqual({ records: [], warnings: [] });
  });

  it('never throws on arbitrary input (parser resilience)', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.json(), fc.jsonValue().map((v) => JSON.stringify([v, v]))), (text) => {
        parseUsageTelemetry(text);
      }),
      FC_PARAMS,
    );
  });
});
