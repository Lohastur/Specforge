import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseEventJsonl, parseJsonlRecords, parseTimestamp } from '../src/parsing';

const FC_PARAMS = { numRuns: 500, seed: 20261031 } as const;

describe('parseTimestamp', () => {
  it('reads ISO dates as UTC regardless of the local timezone', () => {
    expect(parseTimestamp('2026-10-31')).toBe(Date.UTC(2026, 9, 31));
    expect(parseTimestamp('2026-10-31 23:00')).toBe(Date.UTC(2026, 9, 31, 23));
    expect(parseTimestamp('2026-10-31T23:00:00.250Z')).toBe(Date.UTC(2026, 9, 31, 23, 0, 0, 250));
    expect(parseTimestamp('2026-10-31T18:00:00-05:00')).toBe(Date.UTC(2026, 9, 31, 23));
    expect(parseTimestamp(1793487600000)).toBe(1793487600000);
    expect(parseTimestamp('1793487600000')).toBe(1793487600000);
  });

  it('rejects ambiguous or invalid values', () => {
    for (const v of ['10/31/2026', 'yesterday', '', '2026-13-40', NaN, Infinity, null, {}]) expect(parseTimestamp(v)).toBeUndefined();
  });
});

describe('parseJsonlRecords', () => {
  it('never throws, even when toRecord throws, and accounts for every non-empty line', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.string(), fc.json()), { maxLength: 30 }), fc.boolean(), (lines, explode) => {
        const text = lines.map((l) => l.replace(/[\r\n]/g, ' ')).join('\n');
        const result = parseJsonlRecords(text, {
          toRecord: (value, line) => {
            if (explode && line % 2 === 0) throw new Error('boom');
            return { id: String(line), timestamp: line, source: 'x', payload: value };
          },
        });
        const nonEmpty = text.split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('//')).length;
        expect(result.records.length + result.warnings.length).toBe(nonEmpty);
      }),
      FC_PARAMS,
    );
  });
});

describe('parseEventJsonl (generic domain apps)', () => {
  it('maps id, ts and type and passes every other field through unchanged', () => {
    const { records, warnings } = parseEventJsonl(
      ['{"id":"run-01","ts":"2026-10-31T22:00:00Z","type":"ci_run","jobId":"e2e","attempt":2,"meta":{"a":[1]}}', '{"ts":0,"jobId":"x"}', '{"id":"y","type":"t"}'].join('\n'),
    );
    expect(records).toEqual([
      { id: 'run-01', timestamp: Date.UTC(2026, 9, 31, 22), source: 'ci_run', payload: { jobId: 'e2e', attempt: 2, meta: { a: [1] } } },
      { id: 'line-2', timestamp: 0, source: 'event', payload: { jobId: 'x' } },
    ]);
    expect(warnings).toEqual([{ line: 3, message: 'Missing or unrecognised timestamp (ts); line skipped' }]);
  });

  it('never throws on arbitrary objects', () => {
    fc.assert(
      fc.property(fc.array(fc.object(), { maxLength: 20 }), (objects) => {
        const text = objects.map((o) => JSON.stringify(o)).join('\n');
        const { records, warnings } = parseEventJsonl(text);
        expect(records.length + warnings.length).toBe(objects.length);
      }),
      FC_PARAMS,
    );
  });
});
