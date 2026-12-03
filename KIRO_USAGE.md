# How Kiro built SpecForge

Kiro built this repository from a PRD and four specs in about 9 hours on Dec 2–3, 2026 (`git log`). The whole build ran in **Kiro CLI**. This file shows where each Kiro feature shaped the result and links to the evidence.

| Feature | Where | What it did |
| :--- | :--- | :--- |
| Specs | `.kiro/specs/01…04` | EARS requirements, correctness properties and task lists. The agent worked through them wave by wave and ticked them off |
| Steering | `.kiro/steering/00…04` | Architecture purity, costume/a11y, fast-check rules, the local dev workflow and the submission checklist |
| Hooks | `.kiro/hooks/*.json` | Bootstrap and serve on session start; test and rebuild after every write; sync after every shell command; generate a property test for every new rule |
| Power | `powers/specforge-power` | `scaffold-domain` skill and a zero-credit cookiecutter that adds a new domain app in about 2 ms |

## Specs → code
Each spec's tasks are ticked in place, with notes where the implementation settled something the spec left open:
- **01-backend-core.** The engine, plus 5 properties × 1000 runs (`seed 20261031`) in about 1 s. `AuditEntry` gained `recordCount` (required by REQ-CORE-05 but missing from the interface) and `findingsDigest`, so the ledger also detects edited findings.
- **02-frontend-apps.** Both apps. §4.2.1 pins down what the spec left open: how a retry storm "run" ends (any success, 4xx counts as success), whether the 60 s window is inclusive (it is), which heartbeat's interval applies (the earlier one), and what the schema-drift "per-key cap" means (one finding per schema and key).
- **03-design-system.** Tokens plus `--accent-text`, `--accent-contrast` and `--surface-raised`, which the contrast tests showed were needed.
- **04-observability.** The Power, the scaffold script and the 35 s rehearsal. REQ-DEV-01 was added for the local-first workflow.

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
  - Takes 2–3 ms for 12 files.
- **Template safety net.** `test/rules.contract.test.ts` checks every future rule for integer weights, order invariance and determinism, even if the agent hook never runs.
- **Rehearsal** (`docs/evidence/app-3-rehearsal.md`): scaffold, serve, rule, generated test, 11 tests green and rebuild took **35 s** end to end. Sample result: Haunt Score 59, 3 flaky jobs.
- **Template check.** `pnpm smoke:template` repeats the pipeline without Kiro and requires `pnpm-lock.yaml` to come back byte-identical.
- **Apps from a prompt.**
  - Since v1.1 the skill turns a free-form brief (topic and style, in any language) into scaffold flags, and `scripts/lib/palette.mjs` derives a full light or dark palette with AA contrast guaranteed.
  - A Spanish prompt ("La Lechuza Vigilante", impossible-travel logins, parchment style) produced a verified light-theme app in 62 s.
  - Guide: `docs/HOW-TO-NEW-APP.md`. Scaling review (8 apps at once): `docs/scaling-review.md`.

## Real findings from property tests and audits
Nothing below was planted. Each entry has its counterexample in the linked evidence.
1. **fast-check: generated button text failed WCAG AA for some accent colours.** Shrunk counterexample `rgb(189, 63, 196)`: near-black text reached only 4.49:1. Fixed in `scripts/lib/contrast.mjs`. Details: `docs/evidence/fast-check-findings.md`.
2. **Contrast test: App 2 alert text on raised surfaces reached 4.46:1.** Fixed by changing `--surface-raised`.
3. **Contrast test: generated accent text on raised cards reached 4.41:1.** It is now derived against the lighter surface.
4. **Example test (not fast-check): `verify` ran app tests before core tests.** Workspace packages were sorted by path, which puts `apps/` before `packages/`. Fixed in `scripts/lib/workspace.mjs`.

Mutation checks confirmed the properties fail when the code is wrong:
- Removing the record sort breaks Prop 1.
- Dropping `hauntScore` from the hash breaks Prop 5.
- Flipping the retry-storm or flatline boundary operators breaks 4 rule tests.
- An injected `fetch` in a bundle fails `dist.test.mjs`.
- Removing the focus ring fails `pnpm a11y`.

## Verification commands
| Command | What it proves |
| :--- | :--- |
| `CI=true pnpm test` | 237 tests: core (14), ui (9), app-1 (33), app-2 (46), scripts (135) |
| `pnpm typecheck && pnpm build` | Zero TypeScript errors; production builds with the CSP |
| `pnpm smoke:browser` | Each app's fixture in headless Chromium: 0 console errors, 0 CSP violations, 0 outbound requests, engine under 100 ms (app-1 ≈ 3.5 ms, app-2 ≈ 0.3 ms) |
| `pnpm a11y` | Keyboard-only operation, focus rings, ARIA, reduced motion |
| `pnpm smoke:template` | The Power's template end to end |
| `pnpm build:site` | The static site with its own sub-path check |
