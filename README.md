# 💀 SpecForge Chaos Skeleton

Explainable, LLM-free anomaly detection that runs **100% in your browser with zero data uploaded**: one zero-dependency engine (`@specforge/skeleton-core`), a SHA-256 audit trail you can tamper-test, and new domain apps scaffolded in under a minute with a Kiro Power or the SpecForge MCP server.

[![Live demo](https://img.shields.io/badge/live-specforge--skeleton.vercel.app-4ade80)](https://specforge-skeleton.vercel.app)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Runtime deps: 0](https://img.shields.io/badge/engine%20runtime%20deps-0-brightgreen)](packages/skeleton-core/package.json)
[![fast-check](https://img.shields.io/badge/fast--check-5%20invariants%20%C2%B7%208%20properties%20%C3%97%201%2C000%20runs-a855f7)](packages/skeleton-core/test/engine.property.test.ts)
[![MCP](https://img.shields.io/badge/MCP-stdio%20server-e11d48)](packages/specforge-mcp-server)
[![Demo video](https://img.shields.io/badge/demo%20video-YouTube%20%282%3A59%29-ff0000)](https://youtu.be/MAJQzEHcpIs)

<p>
  <img src="docs/evidence/app-1-vampire-spend-slayer.png" width="49%" alt="Vampire Spend Slayer: Haunt Score 84 on the seeded fixture, with the Shuffle and re-check result confirming an identical score, digest and audit hash">
  <img src="docs/evidence/app-2-poltergeist-telemetry.png" width="49%" alt="Poltergeist Telemetry: the Ectoplasm ECG after replaying the seeded stream, Haunt Score 85">
</p>

| App | Input | Visual | Output |
| :--- | :--- | :--- | :--- |
| 🧛 **Vampire Spend Slayer** (`apps/app-1-vampire-spend-slayer`) | Bank CSV + seat/usage telemetry | Blood-Splatter Haunt Gauge | Slay Cards with exact annual dollar drain |
| 👻 **Poltergeist Telemetry** (`apps/app-2-poltergeist-telemetry`) | Replayed JSONL webhook/heartbeat/payload stream | Ectoplasm ECG | Markdown incident post-mortem with the SHA-256 chain |
| 😱 **Banshee CI Flakiness** (`apps/app-3-banshee-ci-flakiness`, scaffolded live in the [demo video](https://youtu.be/MAJQzEHcpIs)) | CI run JSONL | Haunt Score meter | Flaky job findings |

**Live:** https://specforge-skeleton.vercel.app · **Video:** [https://youtu.be/MAJQzEHcpIs](https://youtu.be/MAJQzEHcpIs) · **License:** MIT · Built with Kiro for Kiroween 2026 (Skeleton Crew), see [KIRO_USAGE.md](KIRO_USAGE.md) and [docs/SUBMISSION.md](docs/SUBMISSION.md). Requirements and traceability: [docs/prd.md](docs/prd.md).

[![Watch the 3-minute demo: one core, three apps, the third built live with Kiro CLI](docs/assets/video-thumbnail.jpg)](https://youtu.be/MAJQzEHcpIs)

## Verify in two minutes
In the browser (https://specforge-skeleton.vercel.app, DevTools → Network open):
1. Open either app. It evaluates its seeded data (`Seed 20261031`) on arrival, and the Network tab stays empty: the CSP `connect-src 'none'` blocks every request.
2. Click **Shuffle & re-check**: the records are re-evaluated in a seeded random order and the score, findings digest and audit hash come out identical.
3. Open **Audit ledger** and click **Simulate tamper**: one score is edited on a copy and the chain reports `Chain broken at entry #0: hash mismatch`.
4. Read the formula under each score, e.g. `Total weight 91 → 100 × (1 − e^(−91/50)) = 84`.

In a terminal:
```bash
git clone https://github.com/Lohastur/Specforge.git && cd Specforge
pnpm install
CI=true pnpm test        # 356 tests, including 5 engine invariants checked by 8 fast-check properties × 1,000 runs (seed 20261031)
pnpm smoke:template      # scaffolds a throwaway app, tests, builds and browser-checks it (needs Chromium), then removes it
```

## Quick start (local first)
Requirements: Node 22.18+ (developed on Node 26) and pnpm 12. Run `corepack enable` and the pinned pnpm is used.

```bash
git clone https://github.com/Lohastur/Specforge.git && cd Specforge
pnpm bootstrap
```

`pnpm bootstrap` installs dependencies, builds every app and serves each one with `vite preview` (the production build, CSP included) on the first free port from 5173:

```
APP                          BUILD  URL                     PID
app-1-vampire-spend-slayer   fresh  http://127.0.0.1:5173/  …
app-2-poltergeist-telemetry  fresh  http://127.0.0.1:5174/  …
```

Each app evaluates its seeded fixture when the page opens (App 2: click **Load seeded stream** to watch the replay). Fixtures use the seed `20261031`, so everyone sees the same anomalies, scores (84 and 85) and audit hashes.

| Command | Purpose |
| :--- | :--- |
| `pnpm apps:status` | URLs, build freshness, PIDs |
| `pnpm apps:sync` | Install/build/serve whatever changed (the hooks run this for you) |
| `pnpm apps:stop [app]` / `pnpm apps:start [app]` | Stop (and pause) or resume servers |
| `CI=true pnpm test` | All tests: engine properties, rules, parsers, UI models, workflow scripts |
| `pnpm typecheck` · `pnpm build` | TypeScript and production builds |
| `pnpm smoke:browser` · `pnpm a11y` | Headless Chromium: privacy/latency smoke test and keyboard/ARIA audit |
| `pnpm build:site` | Assemble and check `dist-site/` for the static upload |

Servers keep running after the terminal or Kiro session closes; stop them with `pnpm apps:stop`. State and logs live in `.specforge/`.

## Working with Kiro
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/kiro-lockup-dark.png">
  <img src="docs/assets/kiro-lockup-light.png" height="40" alt="Kiro">
</picture>

Open the folder in Kiro IDE or Kiro CLI. The hooks in `.kiro/hooks/` take over:
- **Session start:** bootstrap and print the app URLs.
- **After the agent writes a file:** run the tests of the touched package (and its dependents), then rebuild.
- **After a shell command:** pick up new or changed apps (e.g. a freshly scaffolded one).
- **New `apps/*/src/rules/rule-*.ts`:** the agent writes its fast-check property test.

## Use it from Kiro CLI (MCP)
`.kiro/settings/mcp.json` registers the `specforge` MCP server (stdio), so Kiro CLI and Kiro IDE load it with the workspace. Node runs its TypeScript directly; there is no build step.

| Tool | What it does |
| :--- | :--- |
| `specforge_evaluate_dataset` | Scores a CSV/JSONL file (or the app's seeded fixture) with the app's own rules and returns the Haunt Score, findings, digest and audit hash, never the raw records. Auto-approved |
| `specforge_scaffold_domain` | Runs the zero-credit scaffold, then installs, builds and serves the new app and returns its URL. Asks for approval |
| `specforge_verify_ledger` | Checks an `AuditEntry[]` chain and names the first broken entry. Auto-approved |
| `specforge://invariants` (resource) | The five engine invariants, the formula and the seed, generated from the engine's constants |

```text
> Evaluate samples/poltergeist-black-friday.jsonl with app-2-poltergeist-telemetry.
specforge_evaluate_dataset → hauntScore 90, totalWeight 115, 5 findings, engine 3.2 ms
```

The server loads each app's `src/headless.ts` (its rules, parser and fixture) through Vite, the same modules the browser runs. For a seeded fixture the returned `auditHash` equals ledger entry #0 in a fresh browser tab. Evidence: [docs/evidence/mcp-session.md](docs/evidence/mcp-session.md). Spec: [.kiro/specs/05-mcp-server/spec.md](.kiro/specs/05-mcp-server/spec.md).

## Benchmarks
Measured on 2026-12-04, AMD Ryzen 7 5700G (16 threads), Linux, Node 26.14, Chromium 158 headless, production builds.

| What | Result |
| :--- | :--- |
| Engine property suite (5 invariants, 8 properties × 1,000 runs, plus purity checks) | 1.9 s |
| Full test suite, `CI=true pnpm test` (356 tests, three apps) | 6.6–6.7 s |
| Engine time in the browser, first evaluation on page load | 3.4–4.6 ms (App 1, 48 records) · 3.9–4.3 ms (App 2, 60 events) |
| Engine time in the browser, repeat evaluation | 0.4–0.7 ms |
| Scaffold a new app (`scaffold-cookie.mjs`, 15 files) | 2.9 ms |
| MCP `specforge_evaluate_dataset` on a fixture, fresh server process | engine 2.5–2.8 ms; 119–123 ms including Vite module loading |
| Live third app in Kiro CLI (scaffold, rule, generated test, rebuild) | 35 s ([rehearsal](docs/evidence/app-3-rehearsal.md)); 49 s and 1.58 credits for the whole prompt in the [recorded demo](https://youtu.be/MAJQzEHcpIs) |

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (CSP: connect-src 'none')"]
    IN[CSV / JSONL / fixture] --> P[parser → NormalizedRecord]
    P --> E["skeleton-core evaluate()<br/>sort (timestamp, id) → rules → Haunt Score → ledger"]
    R["src/rules/rule-*.ts<br/>(import.meta.glob)"] --> E
    E --> UI["skeleton-ui HUD<br/>PrivacyBanner · LatencyBadge · LedgerDrawer"]
    E --> V[app visual + output]
  end
```

- **`packages/skeleton-core`:** zero runtime dependencies, synchronous and pure.
  - Records are sorted by `(timestamp, id)` with total tie-breaks.
  - Weights are integers. `hauntScore = round(100 · (1 − e^(−w/50)))`.
  - Every evaluation is chained into an audit ledger with a pure SHA-256 implementation.
  - Time comes only from an injected `LogicalClock`.
  - Eight fast-check properties (1,000 runs each) cover order invariance, idempotency, bounds, monotonicity and tamper evidence, including where a broken chain breaks (`inspectLedgerChain`).
- **`packages/skeleton-ui`:** the shared accessible HUD and theme tokens.
  - The flash limiter (at most 3 flashes per second) and reduced-motion handling live here.
  - So does the Vite plugin that injects the production CSP.
  - The verification controls (`TrustBar` with Shuffle & re-check, Simulate tamper in `LedgerDrawer`, `ScoreFormula`) are shared by every app, including scaffolded ones.
- **`packages/specforge-mcp-server`:** the stdio MCP server. Hand-written JSON-RPC with no third-party packages beyond the workspace's Vite.
- **`apps/*`:** domain rules, parser, fixture, costume, and the app's visuals. `src/headless.ts` exposes the rules, parser and fixture without React for the MCP server.

## Add a domain from a prompt (about a minute with Kiro)
Describe the new app in your own words, in any language: what it should detect, plus an optional name, monster and visual style. The `scaffold-domain` skill of the `specforge-power` Power turns that into a running, tested app.

```text
Create a new SpecForge app.
Topic:   queue backlog: a consumer group's lag grows for 5 consecutive samples.
Name:    Kraken Queue Watch
Monster: kraken
Style:   deep sea, dark, bioluminescent teal
```

Behind the scenes, one command generates the shell. It also derives a full colour palette (light or dark) that meets WCAG AA:

```bash
node scripts/scaffold-cookie.mjs --slug app-4-kraken-queue-watch --title "Kraken Queue Watch" --monster kraken \
  --accent "#2DD4BF" --background "#04121A" --tagline "Finds consumer groups drowning in backlog."
```

After that, Kiro writes the sample data and one rule, and the hooks test, build and serve the app.

- **Step-by-step guide:** [docs/HOW-TO-NEW-APP.md](docs/HOW-TO-NEW-APP.md), with the prompt template, examples, the manual path, restyling and removal.
- **Scaling numbers:** eight apps were measured at once; see [docs/scaling-review.md](docs/scaling-review.md).

## Privacy
- **No backend and no fetch.** The app code makes no network calls. Production builds carry `Content-Security-Policy: … connect-src 'none'`, so the browser itself blocks any request.
- **Guarded in CI.** Two checks keep it that way: `scripts/test/dist.test.mjs` scans the bundles, and `pnpm smoke:browser` watches every network request.

## License
[MIT](LICENSE) © 2026 Pablo Reyes
