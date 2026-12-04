import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  computeEntryHash,
  computeHauntScore,
  createCounterClock,
  createFixedClock,
  evaluate,
  inspectLedgerChain,
  verifyLedgerChain,
  type AnomalyFinding,
  type AnomalyRule,
  type AuditEntry,
  type LedgerBreakReason,
  type NormalizedRecord,
} from '../src/index';

const FC_PARAMS = { numRuns: 1000, seed: 20261031 } as const;

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

// Narrow id/timestamp ranges on purpose so that (timestamp, id) ties are common.
const recordArb: fc.Arbitrary<NormalizedRecord> = fc.record({
  id: fc.constantFrom('a', 'b', 'c', 'd', 'e', 'tx-1', 'tx-2'),
  timestamp: fc.integer({ min: 0, max: 20 }),
  source: fc.constantFrom('bank', 'usage', 'webhook'),
  payload: fc.record(
    {
      w: fc.nat({ max: 20 }),
      amount: fc.integer({ min: -10_000, max: 10_000 }),
      tag: fc.string({ maxLength: 4 }),
    },
    { requiredKeys: [] },
  ),
});

const recordsArb = fc.array(recordArb, { maxLength: 30 });

const recordsWithPermutationArb = recordsArb.chain((records) =>
  fc.tuple(fc.constant(records), fc.shuffledSubarray(records, { minLength: records.length, maxLength: records.length })),
);

// ---------------------------------------------------------------------------
// Test rules. Several are deliberately sensitive to input order, so they only
// pass Prop 1 because the engine sorts before evaluating.
// ---------------------------------------------------------------------------

function finding(ruleId: string, weight: number, recordIds: string[], evidence: Record<string, unknown> = {}): AnomalyFinding {
  return { ruleId, monsterClass: 'poltergeist', severityWeight: weight, recordIds, explanation: `${ruleId} fired`, evidence };
}

const payloadWeightRule: AnomalyRule = {
  id: 'rule-payload-weight',
  name: 'Payload weight',
  monsterClass: 'vampire',
  evaluate: (records) =>
    records.filter((r) => typeof r.payload.w === 'number' && r.payload.w > 0).map((r) => finding('rule-payload-weight', r.payload.w as number, [r.id])),
};

const firstRecordRule: AnomalyRule = {
  id: 'rule-first-record',
  name: 'First record',
  monsterClass: 'banshee',
  evaluate: (records) => (records[0] ? [finding('rule-first-record', 3, [records[0].id], { payload: records[0].payload })] : []),
};

const consecutivePairRule: AnomalyRule = {
  id: 'rule-consecutive-pair',
  name: 'Consecutive same-source pair',
  monsterClass: 'zombie',
  evaluate: (records) => {
    const out: AnomalyFinding[] = [];
    for (let i = 1; i < records.length; i++) {
      const prev = records[i - 1] as NormalizedRecord;
      const curr = records[i] as NormalizedRecord;
      if (prev.source === curr.source) {
        const amountDelta = Math.abs(Number(curr.payload.amount ?? 0) - Number(prev.payload.amount ?? 0));
        out.push(finding('rule-consecutive-pair', amountDelta % 7, [prev.id, curr.id], { index: i, amountDelta }));
      }
    }
    return out;
  },
};

const ORDER_SENSITIVE_RULES: readonly AnomalyRule[] = [payloadWeightRule, firstRecordRule, consecutivePairRule];

/** A rule that ignores records and emits one finding per given weight. */
function constantWeightsRule(id: string, weights: readonly number[]): AnomalyRule {
  return {
    id,
    name: id,
    monsterClass: 'poltergeist',
    evaluate: () => weights.map((w, i) => finding(id, w, [`synthetic-${i}`])),
  };
}

const weightArb = fc.oneof(fc.nat({ max: 100 }), fc.nat({ max: 10_000 }), fc.maxSafeNat());
const weightsArb = fc.array(weightArb, { maxLength: 20 });
const kArb = fc.oneof(fc.constant(50), fc.integer({ min: 1, max: 10_000 }));

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

describe('@specforge/skeleton-core engine properties', () => {
  it('Prop 1 - order invariance: any permutation of records yields deepStrictEqual results', () => {
    fc.assert(
      fc.property(recordsWithPermutationArb, ([records, permuted]) => {
        const a = evaluate(records, ORDER_SENSITIVE_RULES, { clock: createFixedClock(1) });
        const b = evaluate(permuted, [...ORDER_SENSITIVE_RULES].reverse(), { clock: createFixedClock(1) });
        assert.deepStrictEqual(b.findings, a.findings);
        assert.equal(b.hauntScore, a.hauntScore);
        assert.deepStrictEqual(b.ledger, a.ledger);
      }),
      FC_PARAMS,
    );
  });

  it('Prop 2 - idempotency: same inputs and a reset LogicalClock yield deepStrictEqual results and ledger hashes', () => {
    fc.assert(
      fc.property(fc.array(recordsArb, { minLength: 1, maxLength: 4 }), fc.integer(), (batches, start) => {
        const run = () => {
          const clock = createCounterClock(start);
          let ledger: readonly AuditEntry[] = [];
          return batches.map((records) => {
            const result = evaluate(records, ORDER_SENSITIVE_RULES, { clock, ledger });
            ledger = result.ledger;
            return result;
          });
        };
        const first = run();
        const second = run();
        assert.deepStrictEqual(second, first);
        assert.deepStrictEqual(
          second.map((r) => r.auditEntry.hash),
          first.map((r) => r.auditEntry.hash),
        );
      }),
      FC_PARAMS,
    );
  });

  it('Prop 3 - strict bounds: hauntScore is an integer in [0, 100]', () => {
    fc.assert(
      fc.property(recordsArb, fc.array(weightsArb, { maxLength: 4 }), kArb, (records, weightGroups, k) => {
        const rules = [...ORDER_SENSITIVE_RULES, ...weightGroups.map((ws, i) => constantWeightsRule(`rule-const-${i}`, ws))];
        const { hauntScore, totalWeight } = evaluate(records, rules, { clock: createFixedClock(0), k });
        assert.ok(Number.isInteger(hauntScore), `hauntScore ${hauntScore} is not an integer`);
        assert.ok(hauntScore >= 0 && hauntScore <= 100, `hauntScore ${hauntScore} out of bounds`);
        assert.equal(hauntScore, computeHauntScore(totalWeight, k));
      }),
      FC_PARAMS,
    );
  });

  it('Prop 4 - monotonicity: adding a non-negative finding never decreases hauntScore', () => {
    fc.assert(
      fc.property(recordsArb, weightsArb, weightArb, kArb, (records, baseWeights, extra, k) => {
        const clock = createFixedClock(0);
        const before = evaluate(records, [...ORDER_SENSITIVE_RULES, constantWeightsRule('rule-const', baseWeights)], { clock, k });
        const after = evaluate(records, [...ORDER_SENSITIVE_RULES, constantWeightsRule('rule-const', [...baseWeights, extra])], {
          clock,
          k,
        });
        assert.ok(after.totalWeight >= before.totalWeight);
        assert.ok(after.hauntScore >= before.hauntScore, `${after.hauntScore} < ${before.hauntScore} after adding weight ${extra}`);
      }),
      FC_PARAMS,
    );
  });

  it('Prop 5 - tamper-evident chain: modifying any field of any entry invalidates verifyLedgerChain', () => {
    type Field = keyof AuditEntry;
    const numericFields: Field[] = ['index', 'logicalTime', 'recordCount', 'hauntScore', 'findingCount'];
    const hexFields: Field[] = ['prevHash', 'hash', 'findingsDigest'];

    fc.assert(
      fc.property(
        fc.array(recordsArb, { minLength: 2, maxLength: 5 }),
        fc.nat(),
        fc.constantFrom(...numericFields, ...hexFields),
        fc.integer({ min: 1, max: 1_000 }),
        fc.nat({ max: 63 }),
        (batches, entrySeed, field, delta, charIndex) => {
          const clock = createCounterClock(100);
          let ledger: readonly AuditEntry[] = [];
          for (const records of batches) ledger = evaluate(records, ORDER_SENSITIVE_RULES, { clock, ledger }).ledger;
          assert.ok(verifyLedgerChain(ledger), 'untampered ledger must verify');

          const target = entrySeed % ledger.length;
          const original = ledger[target] as AuditEntry;
          let tamperedValue: number | string;
          if (numericFields.includes(field)) {
            tamperedValue = (original[field] as number) + delta;
          } else {
            const hex = original[field] as string;
            // Shift the nibble by 1..15 so the character always changes.
            const nibble = parseInt(hex[charIndex] as string, 16);
            const replacement = ((nibble + (delta % 15) + 1) % 16).toString(16);
            tamperedValue = hex.slice(0, charIndex) + replacement + hex.slice(charIndex + 1);
          }
          assert.notEqual(tamperedValue, original[field]);

          const tampered = ledger.map((entry, i) => (i === target ? { ...entry, [field]: tamperedValue } : entry));
          assert.equal(verifyLedgerChain(tampered), false, `tampering ${String(field)} of entry ${target} went undetected`);
        },
      ),
      FC_PARAMS,
    );
  });

  it('Prop 5b - inspectLedgerChain agrees with verifyLedgerChain on intact and tampered ledgers', () => {
    fc.assert(
      fc.property(ledgerArb, fc.option(tamperArb, { nil: undefined }), (ledger, tamper) => {
        const candidate = tamper ? applyTamper(ledger, tamper).ledger : ledger;
        const inspection = inspectLedgerChain(candidate);
        assert.equal(inspection.valid, verifyLedgerChain(candidate));
        assert.equal(inspection.length, candidate.length);
        assert.equal(inspection.firstInvalidIndex === null, inspection.valid);
        assert.equal(inspection.reason === null, inspection.valid);
      }),
      FC_PARAMS,
    );
  });

  it('Prop 5c - inspectLedgerChain locates the tampered entry and names the failed check', () => {
    const expectedReason = (field: keyof AuditEntry): LedgerBreakReason =>
      field === 'index' ? 'index' : field === 'prevHash' ? 'prevHash' : 'hash';

    fc.assert(
      fc.property(ledgerArb, tamperArb, (ledger, tamper) => {
        const { ledger: tampered, target, field } = applyTamper(ledger, tamper);
        const inspection = inspectLedgerChain(tampered);
        assert.equal(inspection.valid, false);
        assert.equal(inspection.firstInvalidIndex, target, `tampering ${String(field)} of entry ${target}`);
        assert.equal(inspection.reason, expectedReason(field));
      }),
      FC_PARAMS,
    );
  });

  it('Prop 5c - rewriting an entry body and its hash breaks the next link; rewriting the last entry needs an external anchor', () => {
    fc.assert(
      fc.property(ledgerArb, fc.nat(), fc.constantFrom(...BODY_FIELDS), fc.integer({ min: 1, max: 1_000 }), (ledger, entrySeed, field, delta) => {
        const target = entrySeed % ledger.length;
        const original = ledger[target] as AuditEntry;
        const body = { ...original, [field]: (original[field] as number) + delta };
        const rehashed: AuditEntry = { ...body, hash: computeEntryHash(body) };
        const rewritten = ledger.map((entry, i) => (i === target ? rehashed : entry));
        const inspection = inspectLedgerChain(rewritten);

        if (target < ledger.length - 1) {
          assert.equal(inspection.firstInvalidIndex, target + 1);
          assert.equal(inspection.reason, 'prevHash');
        } else {
          // Documented limit: the chain alone cannot detect a rewritten tail. The
          // latest hash must also be kept outside the ledger (Slay Cards, post-mortem).
          assert.equal(inspection.valid, true);
          assert.notEqual(rehashed.hash, original.hash);
        }
      }),
      FC_PARAMS,
    );
  });
});

// ---------------------------------------------------------------------------
// Ledger tampering helpers (Props 5b and 5c)
// ---------------------------------------------------------------------------

const NUMERIC_FIELDS = ['index', 'logicalTime', 'recordCount', 'hauntScore', 'findingCount'] as const;
const HEX_FIELDS = ['prevHash', 'hash', 'findingsDigest'] as const;
/** Fields covered by the entry hash that are not part of the chain's position or link checks. */
const BODY_FIELDS = ['logicalTime', 'recordCount', 'hauntScore', 'findingCount'] as const;

const ledgerArb: fc.Arbitrary<readonly AuditEntry[]> = fc
  .tuple(fc.array(recordsArb, { minLength: 1, maxLength: 5 }), fc.integer({ min: -1_000, max: 1_000 }))
  .map(([batches, start]) => {
    const clock = createCounterClock(start);
    let ledger: readonly AuditEntry[] = [];
    for (const records of batches) ledger = evaluate(records, ORDER_SENSITIVE_RULES, { clock, ledger }).ledger;
    return ledger;
  });

interface Tamper {
  readonly entrySeed: number;
  readonly field: (typeof NUMERIC_FIELDS)[number] | (typeof HEX_FIELDS)[number];
  readonly delta: number;
  readonly charIndex: number;
}

const tamperArb: fc.Arbitrary<Tamper> = fc.record({
  entrySeed: fc.nat(),
  field: fc.constantFrom(...NUMERIC_FIELDS, ...HEX_FIELDS),
  delta: fc.integer({ min: 1, max: 1_000 }),
  charIndex: fc.nat({ max: 63 }),
});

/** Changes one field of one entry without recomputing any hash. */
function applyTamper(ledger: readonly AuditEntry[], { entrySeed, field, delta, charIndex }: Tamper) {
  const target = entrySeed % ledger.length;
  const original = ledger[target] as AuditEntry;
  let value: number | string;
  if ((NUMERIC_FIELDS as readonly string[]).includes(field)) {
    value = (original[field] as number) + delta;
  } else {
    const hex = original[field] as string;
    const nibble = parseInt(hex[charIndex] as string, 16);
    value = hex.slice(0, charIndex) + ((nibble + (delta % 15) + 1) % 16).toString(16) + hex.slice(charIndex + 1);
  }
  return { ledger: ledger.map((entry, i) => (i === target ? { ...entry, [field]: value } : entry)), target, field };
}

// ---------------------------------------------------------------------------
// REQ-CORE-01: purity, synchronous execution, zero runtime dependencies
// ---------------------------------------------------------------------------

describe('REQ-CORE-01 purity', () => {
  const pkgRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

  it('declares zero runtime dependencies', () => {
    const pkg = JSON.parse(readFileSync(join(pkgRoot, 'package.json'), 'utf8')) as Record<string, unknown>;
    for (const key of ['dependencies', 'peerDependencies', 'optionalDependencies', 'bundleDependencies']) {
      const deps = pkg[key];
      expect(deps === undefined || Object.keys(deps as object).length === 0, `${key} must be empty`).toBe(true);
    }
  });

  it('source uses no forbidden APIs and only relative imports', () => {
    const forbidden: [RegExp, string][] = [
      [/crypto\s*\.\s*subtle/, 'crypto.subtle'],
      [/\bfetch\s*\(/, 'fetch'],
      [/Date\s*\.\s*now/, 'Date.now'],
      [/new\s+Date\b/, 'new Date'],
      [/Math\s*\.\s*random/, 'Math.random'],
      [/performance\s*\.\s*now/, 'performance.now'],
      [/\basync\b|\bawait\b|\bPromise\b/, 'async code'],
      [/\bXMLHttpRequest\b|\bWebSocket\b/, 'network API'],
    ];
    const srcDir = join(pkgRoot, 'src');
    const files = readdirSync(srcDir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = readFileSync(join(srcDir, file), 'utf8');
      for (const [pattern, label] of forbidden) {
        expect(pattern.test(source), `${file} uses ${label}`).toBe(false);
      }
      for (const match of source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
        expect(match[1]?.startsWith('./'), `${file} imports non-relative module ${match[1]}`).toBe(true);
      }
    }
  });

  it('evaluate() returns synchronously (not a thenable)', () => {
    const result = evaluate([], ORDER_SENSITIVE_RULES, { clock: createFixedClock(0) }) as unknown as { then?: unknown };
    expect(typeof result.then).toBe('undefined');
  });
});
