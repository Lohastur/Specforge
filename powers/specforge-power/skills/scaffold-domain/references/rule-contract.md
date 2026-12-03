# Rule contract

Every domain rule is a module at `apps/<slug>/src/rules/rule-<name>.ts` that exports one `AnomalyRule`. The registry finds it with `import.meta.glob('./rule-*.ts', { eager: true })`, so registering it takes no edits.

```ts
import type { AnomalyFinding, AnomalyRule } from '@specforge/skeleton-core';

export const rule: AnomalyRule = {
  id: 'rule-<name>',            // equals the file name without .ts
  name: 'Human readable name',
  monsterClass: '<monster>',    // e.g. 'banshee'
  evaluate(sortedRecords) {     // already sorted by (timestamp, id) by the engine
    const findings: AnomalyFinding[] = [];
    // ...
    return findings;
  },
};
```

## Records
Records come from the app's generic JSONL parser (`parseEventJsonl` in `@specforge/skeleton-ui`):
- `id`: the line's `id` (or `line-<n>`)
- `timestamp`: epoch ms parsed from `ts` (ISO dates are UTC)
- `source`: the line's `type`
- `payload`: every other field, unchanged

So a line like `{"id":"run-01","ts":"2026-10-31T22:00:00Z","type":"ci_run","jobId":"e2e-checkout","status":"fail"}` becomes `{ id: 'run-01', timestamp: …, source: 'ci_run', payload: { jobId: 'e2e-checkout', status: 'fail' } }`.

## Must
1. **Pure and synchronous.** No `fetch`, `Date.now()`, `Math.random()`, timers or globals. The same records always give the same findings.
2. **Input-order independent.** Use the given order or your own sort with total tie-breaks. Never rely on object key order.
3. **Integer weights.** `severityWeight` is a non-negative safe integer (the engine throws otherwise). Compute with integers (ms, cents, counts).
4. **Defensive.** Skip records with the wrong `source` or a missing or mistyped field. Never throw on bad data.
5. **Explainable.** `explanation` is one plain-English sentence naming what happened, where and when. `recordIds` lists the evidence. `evidence` holds the numbers behind the sentence.
6. **Locale-free text.** Format times with `new Date(ms).toISOString()` and numbers without `toLocaleString`, because findings are hashed into the audit ledger.

## Example: `rule-flaky-retry` (Banshee CI Flakiness)
Input records: `source === 'ci_run'`, payload `{ jobId: string, commitSha: string, attempt: number, status: 'pass' | 'fail', durationMs: number }`.

- **Group** runs by `(jobId, commitSha)`. Order each group by `attempt`, then timestamp, then id.
- **Flaky:** a group where some `fail` run is followed later by a `pass` run of the same job on the same commit. The code did not change, so the test is flaky.
- **One finding per flaky group.** `severityWeight = 15`. `recordIds` are the group's runs in order. `evidence` holds `{ jobId, commitSha, failures, attempts, firstFailAt, passedAt }`.
- **Not flaky:** all passes; all fails (a real breakage, not flakiness); a pass followed by a fail; the same job failing on one commit and passing on another commit.
- **Explanation:** e.g. ``e2e-checkout failed 2 times on commit 9f3c2e1 then passed on attempt 3 (2026-10-31T22:04:00.000Z): flaky.``

With `references/banshee-ci-runs.jsonl` the rule finds exactly 3 flaky jobs (`e2e-checkout`, `api-contract`, `ui-snapshot`): total weight 45, Haunt Score 59.
