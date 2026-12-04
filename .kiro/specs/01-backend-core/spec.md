# Spec 01: Backend Core Engine (@specforge/skeleton-core)

## 1. EARS Requirements
- **REQ-CORE-01 (Purity):** The engine SHALL have zero external runtime dependencies and execute 100% synchronously without `crypto.subtle`, `fetch`, `Date.now()`, or `Math.random()`.
- **REQ-CORE-02 (Order Invariance):** WHEN input records are provided in any permutation, the engine SHALL sort them deterministically by `(timestamp, id)` before evaluation and sum integer weights so the resulting findings and Haunt Score are identical.
- **REQ-CORE-03 (Idempotency):** WHEN the same records and rules are evaluated twice using the same injected `LogicalClock`, the engine SHALL return outputs that satisfy `assert.deepStrictEqual`.
- **REQ-CORE-04 (Bounded Monotonic Haunt Score):** WHEN anomaly weights are aggregated, the engine SHALL compute the Haunt Score using bounded exponential saturation over non-negative integer weights:
  `hauntScore = Math.round(100 * (1 - Math.exp(-totalWeight / k)))` (default `k = 50`), guaranteeing `0 <= hauntScore <= 100` and monotonicity (`w1 <= w2 => score(w1) <= score(w2)`).
- **REQ-CORE-05 (Cryptographic Audit Ledger):** WHEN evaluation completes, the engine SHALL append an `AuditEntry` chained via a pure synchronous SHA-256 implementation (`src/hash.ts`) referencing `prevHash`, `logicalTime`, `recordCount`, and `hauntScore`.

## 2. Core TypeScript Interfaces
```ts
export interface LogicalClock {
  now(): number;
}

export interface NormalizedRecord {
  readonly id: string;
  readonly timestamp: number; // epoch ms
  readonly source: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export interface AnomalyFinding {
  readonly ruleId: string;
  readonly monsterClass: 'vampire' | 'zombie' | 'poltergeist' | 'banshee' | string;
  readonly severityWeight: number; // strictly non-negative integer
  readonly recordIds: readonly string[];
  readonly explanation: string;
  readonly evidence: Readonly<Record<string, unknown>>;
}

export interface AnomalyRule {
  readonly id: string;
  readonly name: string;
  readonly monsterClass: string;
  evaluate(sortedRecords: readonly NormalizedRecord[]): readonly AnomalyFinding[];
}

export interface AuditEntry {
  readonly index: number;
  readonly logicalTime: number;
  readonly prevHash: string;
  readonly hash: string;
  readonly recordCount: number;
  readonly hauntScore: number;
  readonly findingCount: number;
  readonly findingsDigest: string; // SHA-256 of the canonical sorted findings
}
```

## 3. Correctness Properties (`fast-check`, 1,000 runs, `seed: 20261031`)
1. **Prop 1 — Permutation / Order Invariance:** Shuffling records yields `deepStrictEqual` findings and identical `hauntScore`.
2. **Prop 2 — Idempotency:** Running `evaluate()` twice with identical inputs and a reset `LogicalClock` produces `deepStrictEqual` results and identical ledger hashes.
3. **Prop 3 — Strict Bounds:** For any set of rules/records, `0 <= hauntScore <= 100` and `Number.isInteger(hauntScore)`.
4. **Prop 4 — Monotonicity:** Adding a non-negative finding never decreases `hauntScore`.
5. **Prop 5 — Tamper-Evident Chain:** Modifying any field in an earlier `AuditEntry` invalidates `verifyLedgerChain(entries)`.

Spec 06 (REQ-VER-02) added `inspectLedgerChain(entries)`, which names the first broken entry and the failed check, with Props 5b and 5c in the same file (8 engine properties in total).

## 4. Wave 1 Tasks
- [x] Implement `packages/skeleton-core/src/types.ts` and `clock.ts`.
- [x] Implement pure synchronous SHA-256 in `packages/skeleton-core/src/hash.ts`.
- [x] Implement deterministic sorter, evaluator, Haunt Score formula, and ledger chain in `packages/skeleton-core/src/engine.ts`.
- [x] Implement all 5 properties in `packages/skeleton-core/test/engine.property.test.ts` with `{ numRuns: 1000, seed: 20261031 }`.
- [x] Verify execution finishes in under 2 seconds via `pnpm --filter @specforge/skeleton-core test -- --run`.