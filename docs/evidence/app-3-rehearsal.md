# Rehearsal: live 3rd app in under 60 seconds (REQ-SKEL-01)

- **Run:** Kiro CLI, 2026-12-03, branch `rehearsal/app-3`, with the workspace hooks active.
- **Scope:** everything after the agent decided to use the `scaffold-domain` skill. Prompt typing and the agent's planning time are excluded.

## Timeline
Offsets are taken from `.specforge/logs/invocations.log` and the shell timestamps, starting at the scaffold command (02:12:10.791Z).

| Offset | What happened | Who | Cost |
| ---: | :--- | :--- | :--- |
| 0.0 s | `node scripts/scaffold-cookie.mjs … --fixture …/banshee-ci-runs.jsonl`: 12 files in **2.61 ms** | script | 0 credits |
| 0.1 s → 0.9 s | PostToolUse(shell) → `dev.mjs sync`: `pnpm install` (77 ms), build, `vite preview` on **http://127.0.0.1:5175/** (0.78 s total) | hook | 0 credits |
| ~13 s | Agent writes `src/rules/rule-flaky-retry.ts` (75 lines) | agent | the 1 rule |
| 13.0 s | PostFileCreate fires `auto-wire-rule` (prompt injected). PostToolUse(write) → `verify`: template contract tests green, rebuild (0.98 s) | hooks | verify: 0 credits |
| ~33 s | Agent writes `test/rules/rule-flaky-retry.property.test.ts` as the hook asked | agent | generated test |
| 32.8 s | PostToolUse(write) → `verify`: **11 tests passed**, rebuild (0.95 s) | hook | 0 credits |
| **35.1 s** | Done: app-3 served, tested, rebuilt | | |

## Result
- **Score:** Load sample → **Haunt Score 59** (Haunted). The 3 findings are `api-contract@9f3c2e1`, `ui-snapshot@c5d9e8f` and `e2e-checkout@9f3c2e1`, total weight 45.
- **Browser:** 0 console errors, 0 CSP violations, 0 outbound requests. Engine time 1.8 ms. Screenshot: `app-3-rehearsal.png`.
- **Scaffold-only, no Kiro:** `pnpm smoke:template` runs the same pipeline against a throwaway app (scaffold, install, the generated tests, build, browser check, cleanup) and leaves `pnpm-lock.yaml` byte-identical.

## For the recorded demo
The rehearsal app was deleted afterwards. The demo recreates app-3 live on `main` with the same steps. Almost all of the 35 s is the agent writing two files, so expect 30–45 s depending on the model.
