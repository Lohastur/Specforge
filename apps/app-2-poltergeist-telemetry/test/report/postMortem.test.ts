import fc from 'fast-check';
import { createCounterClock, evaluate } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { createTelemetryFixture } from '../../src/fixtures/seededFixture';
import { parseTelemetryJsonl } from '../../src/parsers/jsonlParser';
import { buildPostMortem, severityFor } from '../../src/report/postMortem';
import { discoverDomainRules } from '../../src/rules/registry';
import { FC_PARAMS, shuffledPairArb } from '../arbitraries';

const rules = discoverDomainRules();

function report(records: Parameters<typeof evaluate>[0]) {
  const result = evaluate(records, rules, { clock: createCounterClock(7) });
  return { result, markdown: buildPostMortem({ result, ledger: result.ledger, eventsReceived: records.length, eventsTotal: records.length }) };
}

describe('Incident Post-Mortem (REQ-APP2-03)', () => {
  it('is byte-identical for any input order', () => {
    fc.assert(
      fc.property(shuffledPairArb, ([records, shuffled]) => {
        expect(report(shuffled).markdown).toBe(report(records).markdown);
      }),
      FC_PARAMS,
    );
  });

  it('contains every ledger hash and the verification status', () => {
    fc.assert(
      fc.property(shuffledPairArb, ([records]) => {
        const { result, markdown } = report(records);
        for (const e of result.ledger) {
          expect(markdown).toContain(e.hash);
          expect(markdown).toContain(e.prevHash);
        }
        expect(markdown).toContain('Chain verification: **VALID**');
      }),
      FC_PARAMS,
    );
  });

  it('reports the seeded incident: SEV-1, both endpoints/services, chronological timeline', () => {
    const records = parseTelemetryJsonl(createTelemetryFixture()).records;
    const { markdown } = report(records);
    expect(markdown).toMatch(/^# Incident Post-Mortem — SEV-1\n/);
    expect(markdown).toContain('| Haunt Score | 85 / 100 (total weight 95) |');
    expect(markdown).toContain('`/hooks/stripe`');
    expect(markdown).toContain('`billing-worker`');
    expect(markdown).toContain('`order.created`');
    const timeline = markdown.split('## Timeline (UTC)')[1]!.split('## Root-cause notes')[0]!;
    const starts = [...timeline.matchAll(/^\| (2026-[^ ]+) \|/gm)].map((m) => m[1]!);
    expect(starts).toHaveLength(4);
    expect([...starts].sort()).toEqual(starts);
    expect(markdown).toContain('Schema drift');
  });

  it('flags a tampered ledger as BROKEN', () => {
    const records = parseTelemetryJsonl(createTelemetryFixture()).records;
    const result = evaluate(records, rules, { clock: createCounterClock(1) });
    const tampered = result.ledger.map((e) => ({ ...e, hauntScore: e.hauntScore - 1 }));
    expect(buildPostMortem({ result, ledger: tampered, eventsReceived: 60, eventsTotal: 60 })).toContain('**BROKEN**');
  });

  it('maps scores to severity bands', () => {
    expect([severityFor(0, 0), severityFor(10, 1), severityFor(25, 1), severityFor(50, 2), severityFor(75, 3), severityFor(99, 0)]).toEqual([
      'NONE',
      'SEV-4',
      'SEV-3',
      'SEV-2',
      'SEV-1',
      'NONE',
    ]);
  });

  it('escapes user-controlled text so it cannot break the Markdown tables or inject HTML', () => {
    const records = Array.from({ length: 5 }, (_, i) => ({
      id: `x|${i}`,
      timestamp: i * 1000,
      source: 'webhook',
      payload: { endpoint: '/a|b`*_<script>', statusCode: 503 },
    }));
    const { markdown } = report(records);
    const cells = (row: string) => row.split(/(?<!\\)\|/).length;
    const lines = markdown.split('\n');
    expect(cells(lines.find((l) => l.startsWith('| 1970-'))!)).toBe(7);
    expect(cells(lines.find((l) => l.startsWith('| Affected endpoints'))!)).toBe(4);
    // Raw HTML may only appear inside code spans, where Markdown renders it as text.
    const outsideCode = markdown.replace(/`[^`\n]*`/g, '');
    expect(outsideCode).not.toMatch(/(?<!\\)<script/);
  });
});
