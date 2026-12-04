import type { CoreModule } from './loadApp.ts';

export const INVARIANTS_URI = 'specforge://invariants';

/** Built from the engine's exported constants, so the text cannot drift from the code (REQ-MCP-07). */
export function invariantsMarkdown(core: Pick<CoreModule, 'DEFAULT_K' | 'DEFAULT_SEED'>): string {
  return `# SpecForge engine invariants (@specforge/skeleton-core)

Checked with fast-check \`{ numRuns: 1000, seed: ${core.DEFAULT_SEED} }\` in \`packages/skeleton-core/test/engine.property.test.ts\`.

1. **Order invariance:** records are sorted by \`(timestamp, id)\` (ties: source, canonical payload) before any rule runs, so every permutation of the input gives deep-equal findings, the same Haunt Score and the same ledger.
2. **Idempotency:** the same records, rules and a reset \`LogicalClock\` give deep-equal results and identical ledger hashes.
3. **Bounds:** \`hauntScore = round(100 × (1 − e^(−W / k)))\` with \`k = ${core.DEFAULT_K}\` by default and \`W\` the sum of integer \`severityWeight\`s, so the score is an integer in [0, 100].
4. **Monotonicity:** adding a finding with a non-negative weight never lowers the score.
5. **Tamper-evident chain:** each \`AuditEntry\` hashes its body and the previous hash with synchronous SHA-256. Changing any field of any entry fails \`verifyLedgerChain\`, and \`inspectLedgerChain\` names the first broken entry. Rewriting the last entry and its hash is only detectable against a copy of the latest hash kept elsewhere.

## Rule contract
- A rule is \`apps/<app>/src/rules/rule-*.ts\` exporting \`rule\` (\`AnomalyRule\`); apps discover it with \`import.meta.glob\`, no registry edits.
- \`severityWeight\` is a non-negative safe integer; the engine throws otherwise.
- Fixtures and property tests use the seed \`${core.DEFAULT_SEED}\`; the engine never calls \`Date.now()\`, \`Math.random()\`, \`fetch\` or \`crypto.subtle\`.
`;
}
