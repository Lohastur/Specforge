import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createFixedClock, evaluate } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { createTelemetryFixture } from '../../src/fixtures/seededFixture';
import { parseTelemetryJsonl } from '../../src/parsers/jsonlParser';
import { discoverDomainRules } from '../../src/rules/registry';
import { BASELINE_SIZE } from '../../src/rules/rule-schema-drift';
import { schemaBaselines } from '../../src/ui/schemaBaselines';
import { FC_PARAMS, payloadRecordArb, telemetryRecordsArb } from '../arbitraries';

const rules = discoverDomainRules();
const windowArb = fc.oneof(telemetryRecordsArb, fc.array(payloadRecordArb, { maxLength: 40 }));

describe('schema baseline inspector (spec 06 REQ-APP2-04)', () => {
  it('flags exactly the keys the rule reported, each with the baseline type the rule expected', () => {
    fc.assert(
      fc.property(windowArb, (window) => {
        const { findings } = evaluate(window, rules, { clock: createFixedClock(0) });
        const views = schemaBaselines(window, findings);
        const flagged = views.flatMap((v) => v.keys.filter((k) => k.drift).map((k) => `${v.schema}/${k.key}:${k.type}`)).sort();
        const reported = findings
          .filter((f) => f.ruleId === 'rule-schema-drift')
          .map((f) => `${String(f.evidence.schema)}/${String(f.evidence.key)}:${String(f.evidence.expectedType)}`)
          .sort();
        assert.deepStrictEqual(flagged, reported);
      }),
      FC_PARAMS,
    );
  });

  it('is calibrating until 5 healthy events and does not depend on input order', () => {
    fc.assert(
      fc.property(windowArb, fc.boolean(), (window, reverse) => {
        const { findings } = evaluate(window, rules, { clock: createFixedClock(0) });
        const views = schemaBaselines(window, findings);
        assert.deepStrictEqual(schemaBaselines(reverse ? [...window].reverse() : window, findings), views);
        for (const v of views) {
          assert.equal(v.calibrated, v.healthySeen >= BASELINE_SIZE);
          if (!v.calibrated) assert.equal(v.keys.length, 0);
          else assert.equal(v.baselineEventIds.length, BASELINE_SIZE);
        }
      }),
      FC_PARAMS,
    );
  });

  it('shows the seeded fixture baseline with the two drift mutations', () => {
    const { records } = parseTelemetryJsonl(createTelemetryFixture());
    const { findings } = evaluate(records, rules, { clock: createFixedClock(0) });
    const views = schemaBaselines(records, findings);
    expect(views.length).toBeGreaterThan(0);
    expect(views.every((v) => v.calibrated)).toBe(true);
    expect(views.flatMap((v) => v.keys).filter((k) => k.drift)).toHaveLength(findings.filter((f) => f.ruleId === 'rule-schema-drift').length);
  });
});
