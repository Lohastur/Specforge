# How Kiro built SpecForge

Kiro built this repository from a [PRD](docs/prd.md) and four specs in about 9 hours on Dec 2–3, 2026, then added specs 05 (MCP server) and 06 (in-browser verification and the landing page) on Dec 3–4 (`git log`). The whole build ran in **Kiro CLI**. This file shows where each Kiro feature shaped the result and links to the evidence.

| Feature | Where | What it did |
| :--- | :--- | :--- |
| Specs | `.kiro/specs/01…06` | EARS requirements, correctness properties and task lists. The agent worked through them wave by wave and ticked them off |
| Steering | `.kiro/steering/00…04` | Architecture purity, costume/a11y, fast-check rules, the local dev workflow and the submission checklist |
| Hooks | `.kiro/hooks/*.json` | Bootstrap and serve on session start; test and rebuild after every write; sync after every shell command; generate a property test for every new rule |
| Power | `powers/specforge-power` | `scaffold-domain` skill and a zero-credit cookiecutter that adds a new domain app in about 3 ms |
| MCP | `.kiro/settings/mcp.json`, `packages/specforge-mcp-server` | The `specforge` stdio server: evaluate a dataset with an app's real rules, scaffold an app, verify a ledger, from any Kiro chat |

## Specs → code
Each spec's tasks are ticked in place, with notes where the implementation settled something the spec left open:
- **01-backend-core.** The engine, plus 5 properties × 1000 runs (`seed 20261031`) in about 1 s (spec 06 later added three more for `inspectLedgerChain`; the suite now takes 1.9 s). `AuditEntry` gained `recordCount` (required by REQ-CORE-05 but missing from the interface) and `findingsDigest`, so the ledger also detects edited findings.
- **02-frontend-apps.** Both apps. §4.2.1 pins down what the spec left open: how a retry storm "run" ends (any success, 4xx counts as success), whether the 60 s window is inclusive (it is), which heartbeat's interval applies (the earlier one), and what the schema-drift "per-key cap" means (one finding per schema and key).
- **03-design-system.** Tokens plus `--accent-text`, `--accent-contrast` and `--surface-raised`, which the contrast tests showed were needed.
- **04-observability.** The Power, the scaffold script and the 35 s rehearsal. REQ-DEV-01 was added for the local-first workflow.
- **05-mcp-server.** Written before any code, with a decision table (hand-written JSON-RPC instead of the official SDK, which would add 17 direct dependencies a stdio server never uses) and a 30-minute handshake gate with a fallback. Two choices changed during implementation and the spec was updated: the scaffold tool calls `scaffold()` in process so `scaffold-cookie.mjs` stays the only validator, and the evaluate result reports `engineMs` and `totalMs` separately.
- **06-verifiable-ui-and-landing.** P0/P1/P2 priorities and a list of what already existed, so nothing was rebuilt. It also adds `inspectLedgerChain` to the engine, so the UI and the MCP tool can say *where* a chain breaks.

## Steering: what each file changed
The "before" lines show the naive pattern each rule forbids. The "after" lines are real code from this repo.

**`00-architecture-core.md` (always on).** Purity, injected time and order invariance.
- Before: `entry.timestamp = Date.now()`, `crypto.subtle.digest(...)` (async), rules seeing records in upload order.
- After: `evaluate(records, rules, { clock })` reads time only from the injected `LogicalClock`. `hash.ts` is a synchronous SHA-256 checked against `node:crypto` on 1000 random strings. `sortRecords()` breaks `(timestamp, id)` ties by source and canonical payload, so the order is total. A purity test scans `src/` for forbidden APIs.

**`01-costume-a11y.md` (fileMatch: app UI, skeleton-ui, template).**
- Before: `<div className="flash">` on every score change.
- After: every pulse goes through `createFlashLimiter()`. A fast-check property shows no 1 s window ever holds more than 3 flashes. Each score is a `role="meter"` with one `aria-live="polite" aria-atomic="true"` sentence.
- Costumes are tokens only. App 2's green accent gets dark button text (`--accent-contrast: #052e16`). Generated apps derive both colours automatically.

**`02-fast-check-invariants.md` (fileMatch: tests, rules, core).**
- Before: `fc.assert(property)` with random seeds, ids drawn from `fc.string()`, so ties never happen.
- After: every rule test uses `{ numRuns: 500, seed: 20261031 }`, small id and timestamp pools, junk records mixed in with `fc.oneof`, plus threshold examples below, at and above each boundary. These are the tests the `auto-wire-rule` hook asked for.

**`03-local-dev-workflow.md` (always on).**
- Before: the agent runs `pnpm dev` in a terminal and loses track of ports.
- After: the agent never starts Vite. It reads `node scripts/dev.mjs status`, and the hooks build and serve each app on a stable port (app-1 :5173, app-2 :5174, app-3 :5175 in the rehearsal).

**`04-submission-checklist.md` (manual).** The checklist used for this submission.

## Hooks: evidence
All four hooks are v1 JSON (`version`, `hooks[].trigger/matcher/action`) and validated by `scripts/test/hooks.test.mjs`.

| Hook | Trigger | Observed |
| :--- | :--- | :--- |
| `auto-wire-rule.json` | `PostFileCreate`, matcher `(^|/)apps/[^/]+/src/rules/rule-[^/]+\.ts$` | Fired once for each of the 4 rules created in this session (3 in App 2, 1 in app-3). Each time the agent wrote the requested test. The event `file_path` is absolute, which is why the matcher does not start with `^` |
| `verify-on-write.json` | `PostToolUse`, matcher `write` | Ran the touched package's tests, then rebuilt. Median 0.6 s. Failing tests block the rebuild |
| `sync-after-shell.json` | `PostToolUse`, matcher `shell` | No-op in about 6 ms. After `scaffold-cookie.mjs` it installed, built and served app-3 in 0.78 s |
| `session-bootstrap.json` | `SessionStart` | `node scripts/dev.mjs bootstrap` prints the URL table into the agent context |

- **Session evidence:** `docs/evidence/cli-session-2026-12-03.md`. `scripts/dev.mjs` logs one line per hook run to `.specforge/logs/invocations.log`.
- **Still to capture:** IDE screenshots of the same steps, following `docs/evidence/hook-verification.md`.

**Credit budget.**
- Tests, builds and servers run as command hooks (0 credits).
- The only agent hook is `auto-wire-rule`, and it fires only for new rule files.
- App scaffolding is a Node script (0 credits).

## Power: `specforge-power`
- **Contents.**
  - `plugin.json`: Agent Plugins manifest, validated by `scripts/test/power.test.mjs`.
  - `dev.kiro/INSTRUCTIONS.md`: the power overview.
  - `skills/scaffold-domain/SKILL.md`: a 5-step procedure.
  - `references/rule-contract.md` and `references/banshee-ci-runs.jsonl`.
  - `cookiecutter.json` and `templates/domain-app/`.
- **`scripts/scaffold-cookie.mjs`.**
  - Replaces TSX-safe `__COOKIE_*__` tokens, so JSX `style={{ }}` is never touched.
  - Validates every input and refuses to overwrite.
  - Writes to a staging folder and renames it into place, so the sync hook never sees half an app.
  - Takes about 3 ms for 15 files (12 before the template gained `headless.ts` and the verification controls).
- **Template safety net.** `test/rules.contract.test.ts` checks every future rule for integer weights, order invariance and determinism, even if the agent hook never runs.
- **Rehearsal** (`docs/evidence/app-3-rehearsal.md`): scaffold, serve, rule, generated test, 11 tests green and rebuild took **35 s** end to end. Sample result: Haunt Score 59, 3 flaky jobs.
- **Template check.** `pnpm smoke:template` repeats the pipeline without Kiro and requires `pnpm-lock.yaml` to come back byte-identical.
- **Apps from a prompt.**
  - Since v1.1 the skill turns a free-form brief (topic and style, in any language) into scaffold flags, and `scripts/lib/palette.mjs` derives a full light or dark palette with AA contrast guaranteed.
  - A Spanish prompt ("La Lechuza Vigilante", impossible-travel logins, parchment style) produced a verified light-theme app in 62 s.
  - Guide: `docs/HOW-TO-NEW-APP.md`. Scaling review (8 apps at once): `docs/scaling-review.md`.

## MCP server: `specforge`
- **Config.** `.kiro/settings/mcp.json` runs `node packages/specforge-mcp-server/src/index.ts`. Node strips the TypeScript types itself, so there is no `dist/` to go stale between a rule edit and a demo.
- **Same code as the browser.** Each app has `src/headless.ts` (rules, parser, fixture, App 2's 500-event window). The server loads it with Vite `runnerImport`, so `import.meta.glob` rule discovery works exactly as in the build. Modules load fresh on every call: a rule written seconds earlier counts.
- **Parity.** For the seeded fixtures the tool's `auditHash` equals ledger entry #0 in a fresh browser tab (App 1 `fab161df95…6e76a1`, App 2 `6e0f765917…d1388e`).
- **Hooks.** MCP calls do not fire `PostToolUse` hooks, so `specforge_scaffold_domain` runs `dev.mjs sync` itself. The rule is still written with the agent's write tool, so `auto-wire-rule` and `verify-on-write` fire as before.
- **Safety.** Paths are resolved with `realpath` and must stay inside the repository, outside `.git/` and `node_modules/`; only `.csv`, `.json` and `.jsonl` up to 5 MB are read. Only the read-only tools are auto-approved. Results carry findings, never raw records.
- **Tests.** 49 tests, including fast-check properties for path containment and argument validation (no invalid call ever creates a folder or runs the sync) and an end-to-end test that spawns the real process and checks that stdout carries only protocol lines.
- **Evidence:** `docs/evidence/mcp-session.md`, with the call Kiro made on the Black Friday sample (Haunt Score 90, total weight 115, 5 findings).

## Checking the claims in the browser
Spec 06 puts the engine's guarantees one click away in every app, including scaffolded ones (`@specforge/skeleton-ui`):
- **Shuffle & re-check** re-evaluates a seeded permutation of the displayed records with the same logical time and ledger prefix, and compares score, findings digest and audit hash. A property test shows it always reports identical for the real rules, and an example shows it reports a forged result as different.
- **Simulate tamper** edits one score on a copy of the ledger and shows `Chain broken at entry #0: hash mismatch`.
- **The formula** is printed under each score with the live numbers.
- **Known limit, documented by Prop 5c:** someone who rewrites the *last* entry and recomputes its hash is not caught by the chain alone. That is why the latest hash is also printed outside the ledger, on every Slay Card and in the post-mortem.

## Real findings from property tests and audits
Nothing below was planted. Each entry has its counterexample in the linked evidence.
1. **fast-check: generated button text failed WCAG AA for some accent colours.** Shrunk counterexample `rgb(189, 63, 196)`: near-black text reached only 4.49:1. Fixed in `scripts/lib/contrast.mjs`. Details: `docs/evidence/fast-check-findings.md`.
2. **Contrast test: App 2 alert text on raised surfaces reached 4.46:1.** Fixed by changing `--surface-raised`.
3. **Contrast test: generated accent text on raised cards reached 4.41:1.** It is now derived against the lighter surface.
4. **Example test (not fast-check): `verify` ran app tests before core tests.** Workspace packages were sorted by path, which puts `apps/` before `packages/`. Fixed in `scripts/lib/workspace.mjs`.

5. **Live-site check: clicks landed before App 1 finished its on-load evaluation.** On Vercel, the Web Worker parse took longer than on localhost, so `browser-check` clicked **Shuffle & re-check** while it was still disabled. The app was right (the button is disabled until there is a result); the checker now waits for the button to be enabled.
6. **`pnpm a11y` flagged App 1's new filter radios as unreachable by Tab.** A native radio group is a single tab stop, which is correct. The audit now treats the group as one stop and checks that the arrow keys move the selection.

Mutation checks confirmed the properties fail when the code is wrong:
- Removing the record sort breaks Prop 1.
- Dropping `hauntScore` from the hash breaks Prop 5.
- Flipping the retry-storm or flatline boundary operators breaks 4 rule tests.
- An injected `fetch` in a bundle fails `dist.test.mjs`.
- Removing the focus ring fails `pnpm a11y`.

## Verification commands
| Command | What it proves |
| :--- | :--- |
| `CI=true pnpm test` | 356 tests: core (17), ui (19), app-1 (42), app-2 (54), app-3 (13), mcp-server (49), scripts (162) |
| `pnpm typecheck && pnpm build` | Zero TypeScript errors; production builds with the CSP |
| `pnpm smoke:browser` | Each app's fixture in headless Chromium: 0 console errors, 0 CSP violations, 0 outbound requests, engine under 100 ms (first evaluation on page load 3.4–4.6 ms, repeats 0.4–0.7 ms; see the README benchmarks) |
| `pnpm a11y` | Keyboard-only operation, focus rings, radio groups, ARIA, reduced motion |
| `pnpm smoke:template` | The Power's template end to end |
| `pnpm build:site` | The static site with its own sub-path check |
