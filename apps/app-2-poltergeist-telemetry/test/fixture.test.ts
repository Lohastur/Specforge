import { createCounterClock, evaluate } from '@specforge/skeleton-core';
import { timedEvaluate } from '@specforge/skeleton-ui';
import { describe, expect, it } from 'vitest';
import { createTelemetryFixture } from '../src/fixtures/seededFixture';
import { parseTelemetryJsonl } from '../src/parsers/jsonlParser';
import { discoverDomainRules } from '../src/rules/registry';

const load = () => parseTelemetryJsonl(createTelemetryFixture());

describe('registry (REQ-AUTO-01)', () => {
  it('auto-discovers every rule-*.ts module, sorted by path', () => {
    expect(discoverDomainRules().map((r) => r.id)).toEqual(['rule-heartbeat-flatline', 'rule-retry-storm', 'rule-schema-drift']);
  });
});

describe('seeded telemetry fixture (REQ-FIX-01)', () => {
  it('is byte-for-byte deterministic', () => {
    expect(createTelemetryFixture()).toBe(createTelemetryFixture());
    expect(createTelemetryFixture(1)).not.toBe(createTelemetryFixture());
  });

  it('parses cleanly into 60 events: 5 baseline orders first, in chronological order', () => {
    const { records, warnings } = load();
    expect(warnings).toEqual([]);
    expect(records).toHaveLength(60);
    const counts = Object.fromEntries(['webhook', 'heartbeat', 'payload_event'].map((s) => [s, records.filter((r) => r.source === s).length]));
    expect(counts).toEqual({ webhook: 21, heartbeat: 27, payload_event: 12 });
    const timestamps = records.map((r) => r.timestamp);
    expect([...timestamps].sort((a, b) => a - b)).toEqual(timestamps);
  });

  it('contains exactly the planted anomalies: 1 retry storm, 1 flatline, 2 schema drifts', () => {
    const result = evaluate(load().records, discoverDomainRules(), { clock: createCounterClock(1) });
    const summary = result.findings.map((f) => `${f.ruleId}:${String(f.evidence.key ?? f.evidence.service)}`).sort();
    expect(summary).toEqual([
      'rule-heartbeat-flatline:billing-worker',
      'rule-retry-storm:/hooks/stripe',
      'rule-schema-drift:amountCents',
      'rule-schema-drift:currency',
    ]);
    const storm = result.findings.find((f) => f.ruleId === 'rule-retry-storm');
    expect(storm?.evidence).toMatchObject({ failureCount: 6, ongoing: false });
    expect(result.totalWeight).toBe(95);
    expect(result.hauntScore).toBe(85);
  });

  it('reproduces the same audit hash regardless of input order', () => {
    const { records } = load();
    const a = evaluate(records, discoverDomainRules(), { clock: createCounterClock(1) });
    const b = evaluate([...records].reverse(), discoverDomainRules(), { clock: createCounterClock(1) });
    expect(b.auditEntry.hash).toBe(a.auditEntry.hash);
  });

  it('evaluates in under 100 ms (REQ-PERF-01)', () => {
    const { records } = load();
    const rules = discoverDomainRules();
    timedEvaluate(records, rules, createCounterClock());
    expect(timedEvaluate(records, rules, createCounterClock()).elapsedMs).toBeLessThan(100);
  });
});
