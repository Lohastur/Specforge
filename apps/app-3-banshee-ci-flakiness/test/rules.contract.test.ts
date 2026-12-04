import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createCounterClock, createFixedClock, evaluate } from '@specforge/skeleton-core';
import { timedEvaluate } from '@specforge/skeleton-ui';
import { describe, expect, it } from 'vitest';
import { discoverDomainRules } from '../src/rules/registry';
import { FC_PARAMS, sampleRecords, shuffledPairArb } from './arbitraries';

const rules = discoverDomainRules();

/**
 * Safety net for every rule in src/rules, including ones added later: the
 * PostFileCreate hook writes a rule-specific property test, and this contract
 * still holds if it does not.
 */
describe('rule contract (all discovered rules)', () => {
  it('rule ids are unique and every rule is described', () => {
    expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
    for (const r of rules) {
      expect(r.id).toMatch(/^rule-[a-z0-9-]+$/);
      expect(r.name.trim()).not.toBe('');
      expect(r.monsterClass.trim()).not.toBe('');
    }
  });

  it('weights are non-negative integers, results are order invariant and deterministic', () => {
    for (const rule of rules) {
      fc.assert(
        fc.property(shuffledPairArb, ([records, shuffled]) => {
          const a = evaluate(records, [rule], { clock: createFixedClock(0) });
          for (const f of a.findings) assert.ok(Number.isSafeInteger(f.severityWeight) && f.severityWeight >= 0, `${rule.id}: weight ${f.severityWeight}`);
          assert.deepStrictEqual(evaluate(shuffled, [rule], { clock: createFixedClock(0) }).findings, a.findings, `${rule.id} depends on input order`);
          assert.deepStrictEqual(evaluate(records, [rule], { clock: createFixedClock(0) }), a, `${rule.id} is not deterministic`);
        }),
        FC_PARAMS,
      );
    }
  });

  it('the sample parses cleanly and evaluates in under 100 ms', () => {
    expect(sampleRecords.length).toBeGreaterThan(0);
    timedEvaluate(sampleRecords, rules, createCounterClock());
    expect(timedEvaluate(sampleRecords, rules, createCounterClock()).elapsedMs).toBeLessThan(100);
  });
});
