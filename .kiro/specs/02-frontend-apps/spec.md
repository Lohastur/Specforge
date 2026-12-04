# Spec 02: Frontend Dual Applications (`app-1-vampire-spend-slayer` & `app-2-poltergeist-telemetry`)

## 1. Overview & Architectural Contrast

Both applications consume the exact same zero-dependency engine (`@specforge/skeleton-core`) and shared accessible HUD primitives (`@specforge/skeleton-ui`), while proving the Skeleton Crew template's adaptability across genuinely different **inputs**, **visualizations**, and **outputs**:

| Dimension | App 1: `app-1-vampire-spend-slayer` | App 2: `app-2-poltergeist-telemetry` |
| :--- | :--- | :--- |
| **Domain** | Personal / SaaS Spend & Subscription Forensics | Distributed Systems & Webhook Observability |
| **Input Modality** | **Batch CSV** (Bank/Card statements + paired Usage/Seat telemetry CSV/JSON) | **Streaming / Replayed JSONL** (Live or step-replayed event log stream) |
| **Primary Visual** | **Blood-Splatter Haunt Gauge** (`0–100` saturated severity dial) | **Ectoplasm ECG Oscilloscope** (Real-time Canvas/SVG pulse waveform) |
| **Primary Output** | **Actionable Slay Cards** (Exact `$` drain, evidence rows, ledger hash) | **Structured Incident Post-Mortem** (Timestamped timeline, root cause, Markdown export) |
| **Theme Costume** | Crimson / Obsidian Gothic Ledger (`#E11D48` on `#0B090C`) | Phosphor Green / CRT Void (`#4ADE80` on `#060D0A`) |

---

## 2. EARS Requirements

### Shared Frontend Requirements
- **REQ-AUTO-01 (Rule Auto-Discovery):** Each application SHALL discover all domain rule modules automatically via `import.meta.glob('./rules/rule-*.ts', { eager: true })` without maintaining manual `index.ts` barrel exports.
- **REQ-PERF-01 (Visible Execution Telemetry):** WHEN `@specforge/skeleton-core` evaluates records in the browser, the application SHALL measure wall-clock execution time using `performance.now()` and render the elapsed time in milliseconds on screen (acceptance target: `< 100 ms` for standard fixtures).
- **REQ-PRIV-01 (Zero-Upload Privacy Guarantee):** Each application SHALL execute 100% client-side with zero outbound data requests (`fetch`/`XMLHttpRequest`/`WebSocket` prohibited for user payloads) and display a persistent privacy indicator stating that all processing happens locally in the browser.
- **REQ-FIX-01 (Reproducible Seeded Fixtures):** Each application SHALL provide a one-click instant fixture loader powered by a deterministic seeded PRNG (`seed: 20261031`) so judges and tests reproduce identical anomalies and Haunt Scores on every run.
- **REQ-A11Y-01 (Motion, Photosensitivity & Keyboard Navigation):** All visualizations (Blood-Splatter Gauge, Ectoplasm ECG, alert overlays) SHALL never exceed `3 flashes/second`, SHALL respect `prefers-reduced-motion: reduce`, and SHALL support full keyboard navigation, visible `:focus-visible` indicators, WCAG AA contrast (`>= 4.5:1`), and `aria-live="polite"` score announcements.

### App 1 Requirements (`app-1-vampire-spend-slayer`)
- **REQ-APP1-01 (Batch CSV Ingestion):** WHEN a user uploads or pastes a CSV file (or clicks "Load Seeded Fixture"), the parser SHALL normalize each row into `NormalizedRecord` (`{ id, timestamp, source, payload }`) without blocking the UI thread.
- **REQ-APP1-02 (Paired Telemetry for Zombie Rule):** Because raw bank CSVs lack product usage data, App 1 SHALL accept an optional secondary usage/seat telemetry block (pre-populated in the seeded fixture) so `rule-zombie-subscription.ts` cross-references billing records against actual activity rather than guessing.
- **REQ-APP1-03 (Slay Card Output):** WHEN findings are returned, App 1 SHALL render sortable Slay Cards showing monster class, annualized dollar drain, triggering transaction IDs, plain-English explanation, and the cryptographic `AuditEntry` hash.

### App 2 Requirements (`app-2-poltergeist-telemetry`)
- **REQ-APP2-01 (JSONL Stream Ingestion):** WHEN a user pastes JSONL logs or triggers the seeded stream replay, the app SHALL parse newline-delimited JSON events incrementally and re-evaluate the sliding window through `@specforge/skeleton-core`.
- **REQ-APP2-02 (Baseline Schema Calibration):** `rule-schema-drift.ts` SHALL derive its baseline key-to-type schema automatically from the first `N = 5` healthy events (`status === "ok"`) in sorted `(timestamp, id)` order, flagging subsequent events that drop required keys or mutate field types.
- **REQ-APP2-03 (Post-Mortem Export):** WHEN anomalies are detected, App 2 SHALL compile a deterministic Markdown Incident Post-Mortem containing incident severity, affected endpoints/services, anomaly timeline, and the full SHA-256 ledger hash chain, with one-click copy/download.

---

## 3. Auto-Discovery & Rule Registry Contract

Both apps use the identical zero-boilerplate loader in `src/rules/registry.ts`:

```ts
import type { AnomalyRule } from '@specforge/skeleton-core';

interface RuleModule {
  readonly default?: AnomalyRule;
  readonly rule?: AnomalyRule;
}

const modules = import.meta.glob<RuleModule>('./rule-*.ts', { eager: true });

export function discoverDomainRules(): readonly AnomalyRule[] {
  return Object.entries(modules)
    .sort(([pathA], [pathB]) => pathA.localeCompare(pathB))
    .map(([, mod]) => mod.rule ?? mod.default)
    .filter((r): r is AnomalyRule => r !== undefined);
}
```

**Kiro Hook Integration:** Creating any new file matching `**/src/rules/rule-*.ts` requires **zero** edits to `registry.ts`. The `PostFileCreate` hook (`.kiro/hooks/auto-wire-rule.json`) only generates the sibling `fast-check` property test file.

---

## 4. Domain Rules Specification

### 4.1 App 1 Rules (`apps/app-1-vampire-spend-slayer/src/rules/`)
1. **`rule-fee-creep.ts` (`monsterClass: 'vampire'`)**
   - **Logic:** Groups `source === 'bank_csv'` records by normalized `vendor`. Compares consecutive billing cycle amounts sorted by `(timestamp, id)`.
   - **Trigger:** Amount increases by `> 5%` (`nextAmount > prevAmount * 1.05`) with no `planUpgrade === true` flag.
   - **Weight:** Integer `severityWeight = Math.min(35, Math.max(10, Math.round(pctIncrease)))`.
2. **`rule-duplicate-charge.ts` (`monsterClass: 'vampire'`)**
   - **Logic:** Scans consecutive charges for the same `vendor` and exact cent-rounded `amountCents`.
   - **Trigger:** Two distinct transaction `id`s within 48 hours (`172_800_000 ms`).
   - **Weight:** Integer `severityWeight = 25` per duplicate pair.
3. **`rule-zombie-subscription.ts` (`monsterClass: 'zombie'`)**
   - **Logic:** Joins recurring `bank_csv` vendors against `source === 'usage_telemetry'` records by `vendor`.
   - **Trigger:** Active recurring charge where paired telemetry reports `activeSeats === 0` OR `daysSinceLastLogin > 60`.
   - **Safety:** If no `usage_telemetry` records exist for a vendor, the rule emits **0 findings** (no false positives on bank-only CSVs).
   - **Weight:** Integer `severityWeight = 20` per zombie subscription.

### 4.2 App 2 Rules (`apps/app-2-poltergeist-telemetry/src/rules/`)
1. **`rule-retry-storm.ts` (`monsterClass: 'poltergeist'`)**
   - **Logic:** Groups webhook events by `endpoint` in `(timestamp, id)` order.
   - **Trigger:** `>= 5` consecutive failure events (`statusCode >= 500` or `status === 'timeout'`) within a `60_000 ms` sliding window.
   - **Weight:** Integer `severityWeight = 30` per storm burst.
2. **`rule-heartbeat-flatline.ts` (`monsterClass: 'poltergeist'`)**
   - **Logic:** Groups heartbeat events by `serviceId`.
   - **Trigger:** Gap between consecutive heartbeats exceeds `3 * expectedIntervalMs` (default `expectedIntervalMs = 10_000`).
   - **Weight:** Integer `severityWeight = 25` per flatline gap.
3. **`rule-schema-drift.ts` (`monsterClass: 'poltergeist'`)**
   - **Logic:** Filters `payload_event` records with `status === 'ok'`. Extracts canonical `{ [key]: typeof value }` map from the first `N = 5` healthy events.
   - **Trigger:** Any subsequent event missing a canonical key or presenting a different primitive type (`typeof val !== baselineType`).
   - **Weight:** Integer `severityWeight = 20` per drifted event (capped per key to avoid score noise).

#### 4.2.1 Resolved semantics (implemented and pinned by tests)
- **Retry storm:** a *run* is an unbroken sequence of failures on one endpoint; any successful delivery (status code < 500 and not a timeout) ends it, and `4xx` counts as success for this rule. A run is a storm when some 5 consecutive failures in it span `<= 60_000 ms` (inclusive). One finding per run, listing every failure in the run; `evidence.ongoing` is true when no delivery followed it.
- **Heartbeat flatline:** the interval is the `expectedIntervalMs` promised by the *earlier* heartbeat of the pair (positive integer), else `10_000`. Fires only when the gap is strictly greater than 3x the interval (a gap of exactly 3x does not fire). One finding per gap.
- **Schema drift:** baselines are per `schema` (event type name, default `"default"`) and use `valueType` (typeof, with `null` and `array` told apart). Only keys present in all 5 baseline events with one consistent type are enforced; extra keys are ignored. Events with `status !== "ok"` are ignored entirely. With 5 or fewer healthy events of a schema there are no findings. The per-key cap is **one finding per (schema, key)**, weight 20, with every drifted event attached in `recordIds`.
- **Evaluation window (App 2):** the replay re-evaluates all events received so far, capped at the most recent 500 in stream order.

---

## 5. Seeded Fixtures & Data Parsers
- **PRNG:** Deterministic Mulberry32 generator (`createSeededRng(20261031)`) located in each app's `src/fixtures/seededFixture.ts`.
- **App 1 Fixture:** Generates 40 realistic bank CSV rows + 8 paired usage telemetry rows containing 2 fee creeps, 1 duplicate charge, and 2 zombie SaaS subscriptions.
- **App 2 Fixture:** Generates 60 JSONL telemetry events (5 clean baseline events followed by 1 webhook retry storm, 1 heartbeat flatline, and 2 schema drift mutations).
- **Clock Injection:** Both apps pass a deterministic `LogicalClock` (incrementing tick per evaluation) into `evaluateRecords()` so re-running the same fixture yields identical SHA-256 audit hashes.

---

## 6. Component Architecture
```text
apps/app-1-vampire-spend-slayer/src/
├── App.tsx                       # Main layout: PrivacyBanner, LatencyBadge, Gauge, Cards, LedgerDrawer
├── parsers/csvParser.ts          # Zero-dep RFC-4180-safe CSV -> NormalizedRecord[]
├── fixtures/seededFixture.ts     # Deterministic seed: 20261031 CSV + usage telemetry
├── rules/
│   ├── registry.ts               # import.meta.glob auto-discovery
│   ├── rule-fee-creep.ts
│   ├── rule-duplicate-charge.ts
│   └── rule-zombie-subscription.ts
└── components/
    ├── CsvDropzone.tsx           # Batch CSV + Usage Telemetry input & "Load Fixture" button
    ├── BloodSplatterGauge.tsx    # Accessible SVG gauge (<=3 flashes/s, reduced-motion safe)
    └── SlayCardList.tsx          # Actionable anomaly cards with dollar impact & evidence

apps/app-2-poltergeist-telemetry/src/
├── App.tsx                       # Main layout: PrivacyBanner, LatencyBadge, ECG, Post-Mortem, LedgerDrawer
├── parsers/jsonlParser.ts        # Line-by-line JSONL -> NormalizedRecord[] with error tolerance
├── fixtures/seededFixture.ts     # Deterministic seed: 20261031 JSONL event stream
├── rules/
│   ├── registry.ts               # import.meta.glob auto-discovery
│   ├── rule-retry-storm.ts
│   ├── rule-heartbeat-flatline.ts
│   └── rule-schema-drift.ts
└── components/
    ├── StreamConsole.tsx         # JSONL input + Replay/Play/Pause stream controls
    ├── EctoplasmEcg.tsx          # Accessible SVG/Canvas ECG monitor (reduced-motion static fallback)
    └── PostMortemPanel.tsx       # Structured Markdown incident report + Copy/Download button
```

---

Later additions, specified in spec 06: `src/headless.ts` in each app (rules, parser and fixture for the MCP server, spec 05), App 1's `DrainSummary`, filters, dispute summary and telemetry toggle (`src/ui/drain.ts`, `src/ui/dispute.ts`), and App 2's `SchemaBaselinePanel` and ECG rule markers (`src/ui/schemaBaselines.ts`, `ecgMarkers()`). Both apps now evaluate their seeded fixture on load.

## 7. Correctness Properties (Frontend & Domain Rules)
All 6 domain rules must have sibling `fast-check` tests (`{ numRuns: 500, seed: 20261031 }`) verifying:
1. **Integer Weight Contract:** Every emitted `AnomalyFinding.severityWeight` is a non-negative integer (`Number.isInteger(w) && w >= 0`).
2. **Order Invariance:** Passing shuffled records through `evaluateRecords()` with each domain rule produces `deepStrictEqual` findings.
3. **Parser Resilience:** Malformed CSV rows or invalid JSONL lines never throw uncaught exceptions; they are skipped and reported in a non-blocking parse-warning count.
4. **Performance Budget:** Evaluating the full seeded fixture completes in `< 100 ms` via `performance.now()`.

---

## 8. Wave 2 Parallelized Tasks & Acceptance Criteria
- [x] **Task 2.1:** Initialize Vite + React + TypeScript configs (`package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`) for both `app-1-vampire-spend-slayer` and `app-2-poltergeist-telemetry`.
- [x] **Task 2.2:** Implement `csvParser.ts`, `jsonlParser.ts`, and `seededFixture.ts` (`seed: 20261031`) with unit tests.
- [x] **Task 2.3:** Implement the 3 App 1 rules (`rule-fee-creep.ts`, `rule-duplicate-charge.ts`, `rule-zombie-subscription.ts`) + `registry.ts` and verify `PostFileCreate` auto-generates sibling `fast-check` tests.
  - Note: App 1's rule tests were written before the hooks were migrated to the v1 format, so the hook was verified on App 2 (Task 2.4) instead.
- [x] **Task 2.4:** Implement the 3 App 2 rules (`rule-retry-storm.ts`, `rule-heartbeat-flatline.ts`, `rule-schema-drift.ts`) + `registry.ts` and verify `PostFileCreate` auto-generates sibling `fast-check` tests.
  - Evidence: `docs/evidence/cli-session-2026-12-03.md` (the hook fired once per rule file in Kiro CLI).
- [x] **Task 2.5:** Build App 1 UI (`CsvDropzone`, `BloodSplatterGauge`, `SlayCardList`) and App 2 UI (`StreamConsole`, `EctoplasmEcg`, `PostMortemPanel`) wired to `performance.now()` and `@specforge/skeleton-ui`.
- [x] **Wave 2 Exit Gate:**
  - [x] `CI=true pnpm test` passes 100% green across core, ui, both apps and the workflow scripts.
  - [x] Both apps build cleanly via `pnpm build` with zero TypeScript errors (`pnpm typecheck`).
  - [x] `pnpm smoke:browser` (headless Chromium, fresh profile, production build with CSP): latency badge under 100 ms on both seeded fixtures (app-1 3.6 ms, app-2 0.3 ms), zero outbound requests, zero console errors, zero CSP violations.
  - [ ] Manual repeat in a real Chrome incognito window with DevTools Network open, screenshot saved to `docs/evidence/` (user).
