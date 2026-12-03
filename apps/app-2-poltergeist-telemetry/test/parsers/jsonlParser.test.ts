import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseTelemetryJsonl } from '../../src/parsers/jsonlParser';
import { FC_PARAMS } from '../arbitraries';

describe('parseTelemetryJsonl (REQ-APP2-01)', () => {
  it('normalizes the three event types and accepts common field aliases', () => {
    const text = [
      '{"id":"w1","ts":"2026-10-31T23:00:00Z","type":"webhook","endpoint":"/hooks/stripe","statusCode":503,"attempt":2}',
      '{"eventId":7,"timestamp":1793487600000,"kind":"heartbeat","service":"billing-worker","intervalMs":"30000"}',
      '{"id":"p1","time":"2026-10-31 23:00:05","type":"payload","schema":"order.created","status":"ok","body":{"orderId":"o-1"}}',
    ].join('\r\n');
    const { records, warnings } = parseTelemetryJsonl(text);
    expect(warnings).toEqual([]);
    expect(records).toEqual([
      { id: 'w1', timestamp: Date.UTC(2026, 9, 31, 23), source: 'webhook', payload: { endpoint: '/hooks/stripe', statusCode: 503, attempt: 2 } },
      { id: '7', timestamp: 1793487600000, source: 'heartbeat', payload: { serviceId: 'billing-worker', expectedIntervalMs: 30000 } },
      { id: 'p1', timestamp: Date.UTC(2026, 9, 31, 23, 0, 5), source: 'payload_event', payload: { schema: 'order.created', status: 'ok', data: { orderId: 'o-1' } } },
    ]);
  });

  it('reports each bad line with its line number and keeps going', () => {
    const text = [
      '{"id":"ok","ts":0,"type":"heartbeat","serviceId":"a"}',
      '{not json',
      '[1,2]',
      '{"id":"x","ts":0,"type":"mystery"}',
      '{"id":"y","type":"heartbeat","serviceId":"a"}',
      '{"id":"z","ts":0,"type":"webhook","endpoint":"/e"}',
      '',
      '{"id":"q","ts":0,"type":"payload_event","status":"ok","data":[1]}',
    ].join('\n');
    const { records, warnings } = parseTelemetryJsonl(text);
    expect(records.map((r) => r.id)).toEqual(['ok']);
    expect(warnings.map((w) => w.line)).toEqual([2, 3, 4, 5, 6, 8]);
  });

  it('never throws on arbitrary input, and every line is either a record or a warning (parser resilience)', () => {
    const jsonish = fc.oneof(
      fc.string(),
      fc.json(),
      fc.record({ id: fc.string(), ts: fc.oneof(fc.integer(), fc.string()), type: fc.constantFrom('webhook', 'heartbeat', 'payload_event', 'x') }, { requiredKeys: [] }).map((o) => JSON.stringify(o)),
    );
    fc.assert(
      fc.property(fc.array(jsonish, { maxLength: 30 }), (lines) => {
        const text = lines.map((l) => l.replace(/[\r\n]/g, ' ')).join('\n');
        const { records, warnings } = parseTelemetryJsonl(text);
        const nonEmpty = text.split('\n').filter((l) => l.trim() !== '' && !l.trim().startsWith('//')).length;
        expect(records.length + warnings.length).toBe(nonEmpty);
        for (const r of records) expect(Number.isFinite(r.timestamp)).toBe(true);
      }),
      FC_PARAMS,
    );
  });
});
