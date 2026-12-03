import { createCounterClock, evaluate } from '@specforge/skeleton-core';
import { timedEvaluate } from '@specforge/skeleton-ui';
import { describe, expect, it } from 'vitest';
import { createSpendFixture } from '../src/fixtures/seededFixture';
import { parseBankCsv, parseUsageTelemetry } from '../src/parsers/csvParser';
import { discoverDomainRules } from '../src/rules/registry';

function loadFixtureRecords() {
  const fixture = createSpendFixture();
  const bank = parseBankCsv(fixture.bankCsv);
  const usage = parseUsageTelemetry(fixture.usageCsv);
  return { fixture, bank, usage, records: [...bank.records, ...usage.records] };
}

describe('registry (REQ-AUTO-01)', () => {
  it('auto-discovers every rule-*.ts module, sorted by path', () => {
    expect(discoverDomainRules().map((r) => r.id)).toEqual(['rule-duplicate-charge', 'rule-fee-creep', 'rule-zombie-subscription']);
  });
});

describe('seeded fixture (REQ-FIX-01)', () => {
  it('is byte-for-byte deterministic', () => {
    expect(createSpendFixture()).toEqual(createSpendFixture());
    expect(createSpendFixture(1)).not.toEqual(createSpendFixture());
  });

  it('parses cleanly into 40 bank rows and 8 usage rows', () => {
    const { bank, usage } = loadFixtureRecords();
    expect(bank.warnings).toEqual([]);
    expect(usage.warnings).toEqual([]);
    expect(bank.records).toHaveLength(40);
    expect(usage.records).toHaveLength(8);
  });

  it('contains exactly the planted anomalies: 2 fee creeps, 1 duplicate, 2 zombies', () => {
    const { records } = loadFixtureRecords();
    const result = evaluate(records, discoverDomainRules(), { clock: createCounterClock() });
    const summary = result.findings.map((f) => `${f.ruleId}:${String(f.evidence.vendor)}`).sort();
    expect(summary).toEqual([
      'rule-duplicate-charge:Spotify',
      'rule-fee-creep:Adobe Creative Cloud',
      'rule-fee-creep:Netflix',
      'rule-zombie-subscription:Notion',
      'rule-zombie-subscription:Zoom',
    ]);
    expect(result.totalWeight).toBe(91);
    expect(result.hauntScore).toBe(84);
  });

  it('reproduces the same audit hash on every run', () => {
    const { records } = loadFixtureRecords();
    const a = evaluate(records, discoverDomainRules(), { clock: createCounterClock() });
    const b = evaluate([...records].reverse(), discoverDomainRules(), { clock: createCounterClock() });
    expect(b.auditEntry.hash).toBe(a.auditEntry.hash);
  });

  it('evaluates in under 100 ms (REQ-PERF-01)', () => {
    const { records } = loadFixtureRecords();
    const rules = discoverDomainRules();
    timedEvaluate(records, rules, createCounterClock()); // warm-up
    const { elapsedMs } = timedEvaluate(records, rules, createCounterClock());
    expect(elapsedMs).toBeLessThan(100);
  });
});
