import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCounterClock, evaluate } from '@specforge/skeleton-core';
import { parseEventJsonl, timedEvaluate } from '@specforge/skeleton-ui';
import { describe, expect, it } from 'vitest';
import sample from '../src/fixtures/sample.jsonl?raw';
import { app } from '../src/headless';
import { discoverDomainRules } from '../src/rules/registry';

/** Spec 05 §3.4: every scaffolded app can be evaluated by the SpecForge MCP server with no extra work. */
describe('headless entry (MCP parity)', () => {
  it('uses the package name as slug and the discovered rules', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { name: string };
    expect(app.slug).toBe(pkg.name);
    expect(app.rules.map((r) => r.id)).toEqual(discoverDomainRules().map((r) => r.id));
  });

  it('evaluates the sample like the first "Load sample" in a fresh tab, hash included', () => {
    const page = timedEvaluate(parseEventJsonl(sample).records, discoverDomainRules(), createCounterClock(1), []).result;
    const headless = evaluate(app.parse(app.fixture()).records, app.rules, { clock: createCounterClock(1) });
    assert.deepStrictEqual(headless, page);
    expect(headless.recordCount).toBeGreaterThan(0);
  });
});
