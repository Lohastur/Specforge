import assert from 'node:assert/strict';
import { createCounterClock, evaluate } from '@specforge/skeleton-core';
import { timedEvaluate } from '@specforge/skeleton-ui';
import { describe, expect, it } from 'vitest';
import { createSpendFixture } from '../src/fixtures/seededFixture';
import { app } from '../src/headless';
import { parseSpendInput } from '../src/parsers/parseSpendInput';
import { discoverDomainRules } from '../src/rules/registry';

/** Spec 05 REQ-MCP-04: the MCP server evaluates exactly what the page evaluates. */
describe('headless entry (MCP parity)', () => {
  it('exposes the discovered rules under the app slug', () => {
    expect(app.slug).toBe('app-1-vampire-spend-slayer');
    expect(app.rules.map((r) => r.id)).toEqual(discoverDomainRules().map((r) => r.id));
  });

  it('evaluates the seeded fixture like the first evaluation in a fresh tab, hash included', () => {
    const fixture = createSpendFixture();
    const page = timedEvaluate(
      parseSpendInput({ bankCsv: fixture.bankCsv, usageText: fixture.usageCsv }).records,
      discoverDomainRules(),
      createCounterClock(1),
      [],
    ).result;
    const headless = evaluate(app.parse(app.fixture()).records, app.rules, { clock: createCounterClock(1) });
    assert.deepStrictEqual(headless, page);
    expect(headless.findings.length).toBeGreaterThan(0);
  });

  it('reports bank and telemetry parse warnings together and treats missing telemetry as none', () => {
    const parsed = app.parse({ primary: 'date,vendor,amount\nnot-a-date,Acme,1.00\n' });
    expect(parsed.records).toEqual([]);
    expect(parsed.warnings.length).toBeGreaterThan(0);
  });
});
