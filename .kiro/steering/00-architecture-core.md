---
inclusion: always
---
# Core Architectural Guardrails (@specforge/skeleton-core)

1. **Zero Runtime Dependencies**: `packages/skeleton-core` MUST have zero external runtime dependencies in `package.json`.
2. **100% Client-Side & Synchronous Engine**: Never use `crypto.subtle`, `fetch`, `Date.now()`, or `Math.random()` inside `skeleton-core`.
   - Inject time via `LogicalClock` (`{ now(): number }`).
   - Use synchronous SHA-256 (`src/hash.ts`) for cryptographic audit ledger chaining.
   - Use seeded PRNGs (`seed: 20261031`) for all fixtures and property tests.
3. **Order Invariance & Bounded Haunt Score**:
   - Always sort input records deterministically by `(timestamp, id)` before rule evaluation.
   - Compute Haunt Score using bounded exponential saturation over integer weights:
     `Math.round(100 * (1 - Math.exp(-totalWeight / k)))` so the output strictly stays within `[0, 100]`.
4. **Auto-Discovery**: Domain apps must discover rules via `import.meta.glob('./rules/rule-*.ts', { eager: true })` rather than manual barrel imports.