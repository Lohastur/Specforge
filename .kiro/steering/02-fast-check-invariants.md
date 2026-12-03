---
inclusion: fileMatch
fileMatchPattern: ["**/test/**/*.ts", "**/test/**/*.mjs", "apps/*/src/rules/**", "packages/skeleton-core/src/**"]
---
# fast-check Invariants

Correctness is proven with properties, not just examples. Every rule and every engine change keeps these green.

## Fixed parameters
- Engine properties: `{ numRuns: 1000, seed: 20261031 }`. Domain rules, parsers and UI view models: `{ numRuns: 500, seed: 20261031 }`. Never drop the seed; a failure must reproduce on every machine.
- Fixtures are generated with `createSeededRng(DEFAULT_SEED)` from `@specforge/skeleton-core`, never `Math.random()`.

## Every domain rule (`apps/*/src/rules/rule-*.ts`) has `apps/*/test/rules/<rule>.property.test.ts` proving:
1. **Integer weight contract**: every `severityWeight` is a non-negative safe integer. Compute weights with integer arithmetic (cents, ms), not floats.
2. **Order invariance**: `evaluate(records)` and `evaluate(shuffled)` give `assert.deepStrictEqual` findings. Rules may rely on the engine's `(timestamp, id)` order, but must not depend on input order or on object key order.
3. **Determinism**: two runs with fresh `createFixedClock(0)` are deep-equal, including `auditEntry.hash`.
4. **Thresholds**: hand-written examples just below, at and just above each documented boundary.
5. **Safety**: junk records (wrong `source`, missing or mistyped payload fields) never throw and never produce findings.

## Generators that find bugs
- Use small pools for ids, timestamps and group keys (`fc.constantFrom('t1','t2',…)`, timestamps in a narrow range) so ties, duplicates and same-group collisions actually happen.
- Mix valid and junk records with `fc.oneof({ arbitrary: valid, weight: 5 }, junk)`.
- Reuse the app's `test/arbitraries.ts`.

## Parsers
- Arbitrary text never throws; bad rows become `ParseWarning`s with line numbers.
- Money is parsed as integer cents from the string (`"0.29"` → 29), never `Math.round(parseFloat(x) * 100)`.

## When a property fails
Read the shrunk counterexample, decide whether the rule or the property is wrong, and fix that one. Do not weaken a property or lower `numRuns` to get green. Log real findings in `KIRO_USAGE.md`.
