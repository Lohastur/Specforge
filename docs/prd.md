# SpecForge Chaos Skeleton — Product Requirements Document (PRD)

**Value Proposition:** An explainable, LLM-free anomaly detection engine (`@specforge/skeleton-core`) that runs 100% client-side in your browser without uploading data.
**Target Category:** Kiroween 2026 — Skeleton Crew (Public GitHub repo + MIT License + static deployment on Vercel/Cloudflare Pages).
**Submission Deadline:** Dec 4, 2026, 2:00 PM PT (17:00 Bogotá / 22:00 UTC), per the official Devpost rules. The earlier "Dec 3, 19:00 Bogotá" was a conversion error.

## 1. Non-Goals (Strict Scope Boundaries)
- **No backend or cloud database:** Zero network uploads; all processing occurs locally in the browser (`REQ-PRIV-01`).
- **No LLM in the runtime core:** Anomaly scoring is 100% deterministic, pure TypeScript, and zero-dependency.
- **No user accounts, auth, or B2B/Startup landing pages:** Solo hackathon build focused purely on technical depth and template extensibility.
- **No self-hosted critical path:** GitHub + static hosting (Vercel / Cloudflare Pages) is the source of truth; Forgejo/homelab stays out of scope.
- **Local first:** development, verification and the demo run on `pnpm bootstrap` + Kiro hooks (`REQ-DEV-01`). The hosted site is a one-time upload of the same prebuilt `dist-site/` (`pnpm build:site`); the hosts never build the repo.
- **No extra monsters or rules beyond the two core apps + live 3rd app demo.**
- **Kiro Crew is strictly optional** (hard 3-hour timebox cap; never blocks core submission).

## 2. Core Requirements & Traceability Matrix

| Req ID | Requirement Summary | Correctness Property | Verification File | Wave |
| :--- | :--- | :--- | :--- | :--- |
| `REQ-CORE-01` | Zero runtime dependencies, 100% synchronous pure TS engine | Purity & Sync Execution | `packages/skeleton-core/test/engine.property.test.ts` | Wave 1 |
| `REQ-CORE-02` | Deterministic order invariance via `(timestamp, id)` sorting + integer weights | Prop 1: Order Invariance | `packages/skeleton-core/test/engine.property.test.ts` | Wave 1 |
| `REQ-CORE-03` | Deep-equality (`deepStrictEqual`) idempotency with injected `LogicalClock` | Prop 2: Idempotency | `packages/skeleton-core/test/engine.property.test.ts` | Wave 1 |
| `REQ-CORE-04` | Bounded, monotonic Haunt Score `[0, 100]` via exponential saturation | Prop 3 & 4: Bounds & Monotonicity | `packages/skeleton-core/test/engine.property.test.ts` | Wave 1 |
| `REQ-CORE-05` | Synchronous SHA-256 cryptographic audit ledger chaining | Prop 5: Tamper-Evident Chain | `packages/skeleton-core/test/engine.property.test.ts` | Wave 1 |
| `REQ-AUTO-01` | Auto-discovery via `import.meta.glob`; `PostFileCreate` hook generates property test | Auto-wiring & Test Gen | `.kiro/hooks/auto-wire-rule.json` | Wave 2 |
| `REQ-PERF-01` | Evaluation latency under 100 ms measured & displayed via `performance.now()` | Latency HUD Assertion | `packages/skeleton-ui/src/LatencyBadge.tsx` | Wave 2 |
| `REQ-PRIV-01` | Visible privacy guarantee ("100% in your browser — zero data uploaded") | Zero Network Calls | `packages/skeleton-ui/src/PrivacyBanner.tsx` | Wave 2 |
| `REQ-A11Y-01` | `prefers-reduced-motion`, <=3 flashes/s, keyboard nav, visible focus, ARIA | A11y Audit | `.kiro/specs/03-design-system/spec.md` | Wave 3 |
| `REQ-PWR-01` | Custom Kiro Power (`specforge-power`) with `scaffold-domain` skill | Power Manifest Validation | `powers/specforge-power/plugin.json` | Wave 3 |
| `REQ-SKEL-01` | Scaffold a functional 3rd domain app live in under 60 seconds (<50 ms shell + 1 rule) | Timed E2E Scaffold | `scripts/scaffold-cookie.mjs` | Wave 3 |
| `REQ-DEV-01` | Local-first workflow: one command installs, builds and serves every app on the next free port; Kiro hooks rebuild and serve new or changed apps | Plan / lock / port tests | `scripts/dev.mjs`, `scripts/test/plan.test.mjs` | Wave 2 |
| `REQ-MCP-01..11` | `specforge` stdio MCP server: evaluate a dataset with an app's own rules, scaffold an app, verify a ledger; browser parity, validated inputs, derived output only (spec 05) | Path containment & argument properties, parity, stdio e2e | `packages/specforge-mcp-server/test/` | Wave 5 |
| `REQ-UX-01..02`, `REQ-VER-01..03` | Results on first paint, seed badge, Shuffle & re-check, Simulate tamper (`inspectLedgerChain`), live score formula (spec 06) | Props 5b/5c; invariance check never false for real rules | `packages/skeleton-core/test/engine.property.test.ts`, `packages/skeleton-ui/test/verification.property.test.ts` | Wave 5 |
| `REQ-APP1-04..07`, `REQ-APP2-04..05` | Drain KPI, Slay Card filters, dispute summary, telemetry toggle; schema baseline inspector, ECG rule markers (spec 06) | Parts sum to the total; panel agrees with the rule | `apps/*/test/ui/` | Wave 5 |
| `REQ-LAND-01..06` | Landing page: hero, fact badges, data-driven app cards, extend card, privacy prompt, `← All apps` link (spec 06) | Escaping, fallback, site check | `scripts/test/site.test.mjs`, `pnpm build:site` | Wave 5 |

## 3. Dual Reference Applications (True Architectural Contrast)
1. **App 1 (`app-1-vampire-spend-slayer`):**
   - **Input:** Batch CSV upload / instant seeded fixture (`seed: 20261031`) pairing bank transactions with an optional seat/usage telemetry CSV/JSON block to solve the Zombie Subscription rule cleanly.
   - **Visual:** Blood-Splatter Haunt Gauge (`0–100`) + `performance.now()` latency badge.
   - **Output:** Actionable Vampire/Zombie/Duplicate Slay Cards with exact dollar impact and ledger hash.
2. **App 2 (`app-2-poltergeist-telemetry`):**
   - **Input:** Live/replayed JSONL event stream (webhook retries, heartbeats, schema payloads).
   - **Visual:** Ectoplasm ECG waveform monitor + real-time Haunt Score.
   - **Output:** Structured Incident Post-Mortem report (Markdown exportable) with cryptographic audit trail.

## 4. Kiro Agentic Harness & Credit Budget (4,000 Credits)
- **Steering (`.kiro/steering/*.md`):** Architectural purity, costume/a11y guardrails, `fast-check` invariants, and submission checklist.
- **Hooks (`.kiro/hooks/*.json`):**
  - Command hooks for repetitive verification (0 credits): `PostToolUse` on `write` runs the touched package's Vitest suites and rebuilds; `PostToolUse` on `shell` installs, builds and serves new or changed apps; `SessionStart` bootstraps.
  - Agent hook (`PostFileCreate` on `**/src/rules/rule-*.ts`) reserved exclusively for generating sibling `fast-check` property tests.
- **Power (`powers/specforge-power`):** Uses a Node-based Cookiecutter pattern (`cookiecutter.json` + `scripts/scaffold-cookie.mjs` with TSX-safe `__COOKIE_*__` tokens) to avoid Jinja2 `{{ }}` collisions with JSX and keep 3rd-app scaffolding at 0 credits for boilerplate.
- **MCP (`.kiro/settings/mcp.json`):** the `specforge` server (`packages/specforge-mcp-server`) runs the same scaffold and the apps' own rules from any Kiro chat, with no credits spent on scoring.

## 5. Execution Waves & Measurable Acceptance Criteria
- **Wave 1 (Core Engine & Harness):** 5 `fast-check` properties x 1,000 runs (`seed: 20261031`) pass in under 2 seconds; zero runtime dependencies in `@specforge/skeleton-core`.
- **Wave 2 (Dual Apps & Rules):** Both apps run via Vite, auto-discover rules via `import.meta.glob`, display `<100 ms` execution via `performance.now()`, and pass all domain tests.
- **Wave 3 (Design, Power & 3rd App Demo):** WCAG/a11y checks pass (<=3 flashes/s, keyboard nav); `scaffold-domain` generates `app-3-banshee-ci-flakiness` in under 60 seconds; static deploy live and tested in incognito.
- **Wave 4 (Evidence & Submission):** `KIRO_USAGE.md` linked to screenshots/logs, <3 min demo video recorded, MIT `LICENSE` and `.kiro/` committed.
- **Wave 5 (MCP & verifiable UI, specs 05–06):** the MCP server passes its stdio e2e test and returns the browser's audit hash for each seeded fixture; every app shows its result on first paint with Shuffle & re-check and Simulate tamper; the landing page passes `pnpm build:site --check`.

## 6. Risk Register
- **Invalid hook schema in Kiro IDE:** Test `PostFileCreate` and `PostToolUse` immediately on Day 1; verify regex vs. glob matcher and capture screenshots.
- **Credit exhaustion:** Offload all test/lint checks to shell hooks and boilerplate generation to `scaffold-cookie.mjs`.
- **Kiro Crew instability:** Kept strictly optional with a 3-hour cap.
- **Deployment failure:** Dual static target readiness (Vercel primary, Cloudflare Pages backup).

## 7. Demo Video Script (<3 Minutes)
- **0:00–0:25:** Hook + value prop ("explainable, LLM-free anomaly engine in your browser") + monorepo architecture.
- **0:25–1:05:** App 1 (`Vampire Spend Slayer`) batch CSV -> Blood-Splatter Gauge -> Slay Cards + `<100 ms` badge.
- **1:05–1:40:** App 2 (`Poltergeist Telemetry`) JSONL stream -> Ectoplasm ECG -> Post-Mortem + SHA-256 ledger.
- **1:40–2:35:** **Centerpiece — Live 3rd App in <60s:** Invoke `scaffold-domain` (`scaffold-cookie.mjs` generates shell in <50 ms) -> Kiro writes 1 rule (`rule-flaky-retry.ts`) -> `PostFileCreate` hook auto-generates `fast-check` test -> `PostToolUse` runs Vitest green.
- **2:35–2:55:** `KIRO_USAGE.md` recap + MIT open-source repo & live URLs.

## 8. Submission Checklist
- [x] Public GitHub repository with commit history inside the hackathon window (`Lohastur/Specforge`, commits Dec 2–4, 2026)
- [x] Visible `LICENSE` (MIT) at repository root
- [x] `.kiro/` directory committed (steering, hooks, specs, settings/mcp.json)
- [x] `KIRO_USAGE.md` documenting specs, steering, hooks, Power, and real `fast-check` findings
- [x] Live URLs tested (https://specforge-skeleton.vercel.app, fresh browser profile: zero console errors, zero outbound requests)
- [x] Zero secrets or API keys committed
- [ ] Social post with `#KiroweenHackathon26` (if participating in bonus)