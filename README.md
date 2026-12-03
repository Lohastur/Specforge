# 💀 SpecForge Chaos Skeleton

An explainable, LLM-free anomaly detection engine that runs **100% in your browser, with zero data uploaded**. The template idea is one deterministic engine (`@specforge/skeleton-core`) wearing different costumes: each domain app adds a few rules and a theme, and a Kiro Power scaffolds a new one in seconds.

| App | Input | Visual | Output |
| :--- | :--- | :--- | :--- |
| 🧛 **Vampire Spend Slayer** (`apps/app-1-vampire-spend-slayer`) | Bank CSV + seat/usage telemetry | Blood-Splatter Haunt Gauge | Slay Cards with exact annual dollar drain |
| 👻 **Poltergeist Telemetry** (`apps/app-2-poltergeist-telemetry`) | Replayed JSONL webhook/heartbeat/payload stream | Ectoplasm ECG | Markdown incident post-mortem with the SHA-256 chain |
| 😱 **Banshee CI Flakiness** (scaffolded live in the demo) | CI run JSONL | Haunt Score meter | Flaky job findings |

**Live:** https://specforge-skeleton.vercel.app · **Video:** _link added after recording_ · **License:** MIT · Built with Kiro for Kiroween 2026 (Skeleton Crew), see [KIRO_USAGE.md](KIRO_USAGE.md) and [docs/SUBMISSION.md](docs/SUBMISSION.md).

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

Open an app and click **Load seeded fixture** (app 1) or **Load seeded stream** (app 2). Fixtures use the seed `20261031`, so everyone sees the same anomalies, scores (84 and 85) and audit hashes.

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
Open the folder in Kiro IDE or Kiro CLI. The hooks in `.kiro/hooks/` take over:
- **Session start:** bootstrap and print the app URLs.
- **After the agent writes a file:** run the tests of the touched package (and its dependents), then rebuild.
- **After a shell command:** pick up new or changed apps (e.g. a freshly scaffolded one).
- **New `apps/*/src/rules/rule-*.ts`:** the agent writes its fast-check property test.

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
  - Five fast-check properties (1000 runs each) cover order invariance, idempotency, bounds, monotonicity and tamper evidence.
- **`packages/skeleton-ui`:** the shared accessible HUD and theme tokens.
  - The flash limiter (at most 3 flashes per second) and reduced-motion handling live here.
  - So does the Vite plugin that injects the production CSP.
- **`apps/*`:** domain rules, parser, fixture, costume, and the app's visuals.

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
