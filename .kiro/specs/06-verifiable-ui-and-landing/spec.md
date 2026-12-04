# Spec 06: Verifiable UI, App Upgrades and Landing Page

## 1. Purpose
Anyone should be able to check the engine's claims from the browser in a few clicks, without reading code:
- results appear on first paint;
- the seed is in view;
- order invariance and tamper evidence can be tested live;
- the Haunt Score formula is shown with the actual numbers.

On top of that, each app gets upgrades for its own domain, and the landing page explains the skeleton at a glance.

**Already implemented, not re-specified here:**
- App 2 stream controls: Replay, Pause, Step +1, Skip to end, Rewind, and a speed selector (2/5/15/60 events/s).
- Post-mortem Copy Markdown / Download .md.
- Slay Card sorting and total drain.
- `LatencyBadge`, `PrivacyBanner`, and `LedgerDrawer` with chain status.
- Seeded fixture buttons and the documented sample files in `samples/`.

Depends on: specs 01–03. Spec 05 reuses REQ-VER-02 (`inspectLedgerChain`) and REQ-UX-01 (fixture evaluated on load).

---

## 2. EARS Requirements

### 2.1 Shared (skeleton-core, skeleton-ui, App 1, App 2 and the template)
- **REQ-UX-01 (Results on first paint; extends REQ-FIX-01):** WHEN an app page loads, the app SHALL evaluate its seeded fixture without user action:
  - App 1: fixture CSV + telemetry.
  - App 2: load the seeded stream and evaluate to the end, with no autoplay.
  - Template apps: `src/fixtures/sample.jsonl`.

  The first evaluation therefore runs at logical time 1 on an empty ledger, and its audit hash is identical in every fresh tab. The Clear, paste and upload controls stay available.
- **REQ-UX-02 (Seed badge):** WHILE the displayed result comes from the seeded fixture, the trust bar SHALL show `Seed 20261031` (from `DEFAULT_SEED`). WHILE it comes from a template app's bundled sample, it SHALL show `Bundled sample`. WHILE it comes from user data, it SHALL show `Your data`.
- **REQ-VER-01 (Live order-invariance check):** WHEN the user activates **Shuffle & re-check**, the app SHALL:
  - permute the records behind the displayed result with `createSeededRng(DEFAULT_SEED + n)`, where `n` counts the checks, so each click gives a different and reproducible permutation;
  - evaluate the permutation with `createFixedClock(displayed.auditEntry.logicalTime)` and the ledger that preceded the displayed entry;
  - report whether `hauntScore`, `findingsDigest` and the audit entry `hash` equal the displayed values.

  The check SHALL NOT append to the visible ledger or change the displayed result. It SHALL show the first three record ids before and after the permutation, and it SHALL announce the outcome in an `aria-live="polite"` region. IF fewer than 2 records are loaded, THEN the button SHALL be disabled with the reason in its description.
- **REQ-VER-02 (Tamper simulation; extends REQ-CORE-05):** `@specforge/skeleton-core` SHALL export `inspectLedgerChain(entries)`, returning `{ valid, length, firstInvalidIndex, reason }` with `reason` one of `'index' | 'prevHash' | 'hash' | null`. `verifyLedgerChain` SHALL return `inspectLedgerChain(entries).valid`.

  WHEN the user activates **Simulate tamper** in the ledger drawer, the drawer SHALL:
  - change `hauntScore` by ±1 (kept within 0–100) on one entry of a *copy* of the ledger: the oldest entry still listed in the table (entry #0 until the ledger outgrows the 20 listed rows), so the edited row is visible;
  - show the edited value before and after;
  - display the inspection result, e.g. `Chain broken at entry #0: hash mismatch`.

  The same button then reads **Restore real chain** (`aria-pressed`), so focus never lands on a disabled control. Restoring SHALL return to the real chain's status. The real ledger SHALL never be modified, and a new evaluation ends the simulation.
- **REQ-VER-03 (Score formula with live numbers):** Each Haunt Score visual SHALL show `Total weight W → 100 × (1 − e^(−W/k)) = S` with the evaluated `totalWeight`, `DEFAULT_K` and the displayed score. The visuals are the Blood-Splatter Gauge, the ECG score readout and the template's `HauntScoreMeter`. One shared formatter SHALL produce the text, and its `S` SHALL equal `computeHauntScore(W, k)`.
- **REQ-A11Y-03 (New controls):** Every new control SHALL be:
  - a native `<button>`, `<input>` or `<fieldset>`;
  - reachable by keyboard and shown with the theme's `:focus-visible` ring.

  Shuffle, tamper and copy results SHALL be announced through `aria-live="polite"`. The broken-chain state SHALL be static, with no flash and no pulse. Text SHALL keep 4.5:1 contrast, so `pnpm a11y` and `scripts/test/contrast.test.mjs` stay green.

### 2.2 App 1 (`app-1-vampire-spend-slayer`)
- **REQ-APP1-04 (Drain KPI):** WHEN findings exist, App 1 SHALL show the total recoverable drain next to the gauge. The total SHALL be split into fee-creep drain per year, zombie drain per year and one-time duplicate refunds. One pure function SHALL compute the split in integer cents, and the parts SHALL sum exactly to the total in the Slay Cards header.
- **REQ-APP1-05 (Slay Card filters):** App 1 SHALL offer the filters *All*, *Fee creep*, *Duplicate* and *Zombie* (by `ruleId`), each with its count, combined with the existing sort. The filters SHALL be a native radio group (`fieldset` + `legend`).
- **REQ-APP1-06 (Dispute summary):** Each Slay Card SHALL have **Copy dispute summary**, which copies plain text with:
  - vendor, drain and cadence;
  - rule and weight;
  - the explanation;
  - every transaction id;
  - the audit hash.

  The same card SHALL always yield the same text.
- **REQ-APP1-07 (Telemetry toggle):** App 1 SHALL offer **Use seat/usage telemetry**, checked by default. WHEN it is unchecked and the user analyses again, the usage input SHALL be ignored. `rule-zombie-subscription` then emits 0 findings (the REQ-APP1-02 safety), and the other rules are unaffected.

### 2.3 App 2 (`app-2-poltergeist-telemetry`)
- **REQ-APP2-04 (Schema baseline inspector):** For each payload schema in the evaluated window, App 2 SHALL show:
  - the baseline learned from the first 5 healthy events (key → type);
  - the number of healthy events seen, or `Calibrating (k/5)` until there are 5;
  - the keys that have drift findings, highlighted, with the finding's explanation.

  The panel and `rule-schema-drift.ts` SHALL use the same functions (`payloadEvents`, `deriveBaseline`), so the panel cannot disagree with the rule.
- **REQ-APP2-05 (ECG event markers, P2):** The ECG SHALL mark each new finding with a glyph per rule (storm ⚡, flatline ♥, drift ◆) in a lane under the trace, aligned with the step's spike, plus a text legend with the count per rule. The markers SHALL be static (no animation, so they add no flashes and nothing changes under reduced motion); the existing alert glow stays behind `createFlashLimiter()`.

### 2.4 Landing page (`scripts/build-site.mjs` → `dist-site/index.html`)
- **REQ-LAND-01 (Above the fold):** At 1280×720 without scrolling, the landing page SHALL show:
  - the product name;
  - a one-sentence value proposition;
  - four fact badges, each linking to the file on GitHub that proves it:
    - `0 runtime deps` → `packages/skeleton-core/package.json`;
    - `Synchronous SHA-256 audit chain` → `src/hash.ts`;
    - `Engine < 100 ms` → the README benchmark table (task 6.12);
    - `5 invariants × 1,000 fast-check runs` → `test/engine.property.test.ts`;
  - the start of one card per built app.
- **REQ-LAND-02 (Data-driven app cards):** Each card SHALL take `accent`, `emoji`, `input`, `visual` and `output` from a `specforge` field in the app's `package.json`. It SHALL fall back to the current title + description card when the field is absent. IF `accent` is not `^#[0-9A-Fa-f]{6}$`, THEN the neutral accent SHALL be used. Every value SHALL be HTML-escaped. The template SHALL write this field from the cookiecutter tokens, so a scaffolded app such as app-3 gets a styled card with no edit to `build-site.mjs`.
- **REQ-LAND-03 (Extend card):** The page SHALL include an **Add a domain in under 60 s** card. It SHALL show the free-form prompt and the `scaffold-cookie.mjs` command, and link to `docs/HOW-TO-NEW-APP.md` and to the README's MCP section on GitHub.
- **REQ-LAND-04 (Privacy prompt):** The page SHALL invite the visitor to open DevTools → Network and run a fixture. It SHALL state that the CSP (`connect-src 'none'`) makes the browser block every request.
- **REQ-LAND-05 (Constraints):** The page SHALL keep:
  - the same CSP;
  - no external fonts, images or scripts;
  - inline SVG previews marked `aria-hidden="true"`;
  - AA contrast;
  - a single column below 720 px.

  `pnpm build:site` (`--check`) SHALL stay green.
- **REQ-LAND-06 (Back link, P2):** WHEN an app is served from `dist-site`, its header SHALL show `← All apps`, linking to the landing page. Local `vite preview` (one port per app) SHALL show no link.

### 2.5 Deferred (with reason)
- **Manual reduced-motion toggle:** the OS setting is already honoured and asserted by `pnpm a11y`. An override would need a second CSS path (`[data-motion]`) next to the media query, which adds risk for little gain.
- **Top app switcher inside each app:** locally each app has its own port, so cross-app links only work on the deployed site. REQ-LAND-06 covers the deployed case.

---

## 3. Design

### 3.1 Where the code goes
| Concern | File | Notes |
| :--- | :--- | :--- |
| Chain inspection | `packages/skeleton-core/src/engine.ts` | `inspectLedgerChain`; `verifyLedgerChain` delegates to it. Pure, sync, no new deps |
| Pure verification helpers | `packages/skeleton-ui/src/verification.ts` | `checkOrderInvariance()`, `tamperedCopy()`, `explainHauntScore()`. No React |
| Trust bar | `packages/skeleton-ui/src/TrustBar.tsx` | `LatencyBadge` + `SeedBadge` + Shuffle button + live region; replaces the bare `LatencyBadge` in app headers |
| Tamper UI | `packages/skeleton-ui/src/LedgerDrawer.tsx` | Simulate tamper / Restore inside the existing `<details>` |
| Formula | `packages/skeleton-ui/src/ScoreFormula.tsx` | Used by the gauge, the ECG readout and `HauntScoreMeter` |
| App 1 | `src/ui/drain.ts`, `src/ui/dispute.ts`, `SlayCardList.tsx`, `CsvDropzone.tsx`, `App.tsx` | Breakdown, dispute text, filters, telemetry toggle, auto-load |
| App 2 | `src/ui/schemaBaselines.ts`, `components/SchemaBaselinePanel.tsx`, `App.tsx` | Baseline view model reusing the rule's functions, auto-load |
| Template | `templates/domain-app/src/App.tsx`, `package.json` | Auto-load, `TrustBar`, `specforge` card metadata from tokens |
| Landing | `scripts/build-site.mjs` | Hero, fact badges, data-driven cards, extend card |

### 3.2 Key signatures
```ts
// skeleton-core
export interface LedgerInspection {
  readonly valid: boolean;
  readonly length: number;
  readonly firstInvalidIndex: number | null;
  readonly reason: 'index' | 'prevHash' | 'hash' | null;
}
export function inspectLedgerChain(entries: readonly AuditEntry[]): LedgerInspection;

// skeleton-ui/verification.ts
export interface InvarianceCheck {
  readonly identical: boolean;
  readonly permutationSeed: number;
  readonly displayed: { readonly hauntScore: number; readonly findingsDigest: string; readonly hash: string };
  readonly shuffled: { readonly hauntScore: number; readonly findingsDigest: string; readonly hash: string };
  readonly orderBefore: readonly string[]; // first 3 ids in input order
  readonly orderAfter: readonly string[];  // first 3 ids after the permutation
}
export function checkOrderInvariance(
  records: readonly NormalizedRecord[],
  rules: readonly AnomalyRule[],
  displayed: EvaluationResult,
  attempt: number,
  k?: number,
): InvarianceCheck;

export function tamperedCopy(ledger: readonly AuditEntry[], index: number): { readonly ledger: readonly AuditEntry[]; readonly before: number; readonly after: number };
export function explainHauntScore(totalWeight: number, k?: number): { readonly text: string; readonly score: number };
```
- **Records behind the displayed result:**
  - App 1: `parsed.records`.
  - App 2: `windowAt(state.events, state.cursor)`.
  - Template: the parsed records kept in state.
- **Ledger before the displayed entry:** `displayed.ledger.slice(0, displayed.auditEntry.index)`.
- **Shuffle:** a Fisher–Yates shuffle driven by `SeededRng.int()`.
- **Why the hash can match:** the core sorts records into a total order (timestamp, id, source, canonical payload). The clock is fixed to the displayed logical time and the previous ledger is the same. With these three inputs, an identical hash is the expected outcome, not a coincidence.
- **Known limit of a bare hash chain:** someone who rewrites the *last* entry and recomputes its hash is not detected by the chain alone. That is why the latest hash is also printed outside the ledger, in Slay Cards and the post-mortem. This spec documents the limit in `KIRO_USAGE.md`; it adds no UI for it.

### 3.3 App card metadata (`package.json`)
```json
"specforge": {
  "emoji": "🧛",
  "accent": "#E11D48",
  "input": "Bank CSV + seat telemetry",
  "visual": "Blood-Splatter Gauge",
  "output": "Slay Cards ($ / year)"
}
```
- App 2: `👻`, `#4ADE80`, `JSONL event stream`, `Ectoplasm ECG`, `Markdown post-mortem`.
- Template: emoji and accent come from the cookie tokens; the other fields are `JSONL events`, `Haunt Score meter` and `Findings list`.

---

## 4. Correctness Properties and Tests
Engine-level properties use `{ numRuns: 1000, seed: 20261031 }`. UI view models use `{ numRuns: 500, seed: 20261031 }`.
1. **Prop 5b — Inspection agrees with verification (engine):** `inspectLedgerChain(l).valid === verifyLedgerChain(l)` for every generated ledger, whether intact or tampered.
2. **Prop 5c — Break location (engine):**
   - Changing any field of entry *i* without rehashing gives `firstInvalidIndex === i`, with `reason: 'index'` for `index`, `'prevHash'` for `prevHash` and `'hash'` for every other field.
   - Changing a body field and recomputing the entry's hash gives `i + 1` with `'prevHash'` when entry *i + 1* exists, and `valid: true` when *i* is the last entry (the documented limit).
3. **Order-invariance check:**
   - Property: for the App 1 and App 2 arbitraries and their real rules, `checkOrderInvariance(...).identical === true`, and `orderAfter` is drawn from the input ids.
   - Example (proves the check is not a tautology): a `displayed` result with an altered digest or score yields `identical: false`.
4. **Tamper copy:** `tamperedCopy` never mutates its input, moves `hauntScore` by exactly 1 within 0–100, and the copy fails inspection at the chosen index.
5. **Formula:** `explainHauntScore(w).score === computeHauntScore(w)` for integer `w` in `[0, 10_000]`, and the text contains `w`, `k` and the score.
6. **Drain split (App 1):** the parts are non-negative integers that sum to `totalAnnualDrainCents(cards)`.
7. **Dispute summary (App 1):** the text is deterministic and contains every `recordId` and the `auditHash`.
8. **Filters (App 1):** filter counts sum to the total, and each filter keeps only its `ruleId`.
9. **Telemetry off (App 1):** evaluating the fixture with the usage input ignored gives 0 `zombie` findings and the same non-zombie findings.
10. **Baselines (App 2):** the keys the panel flags equal the keys that have schema-drift findings, for generated windows.
11. **Landing (`scripts/test/site.test.mjs`):**
    - one card per app, in the existing order;
    - metadata escaped;
    - invalid accent falls back;
    - extend card and fact badges present;
    - CSP still the first `<head>` element.
12. **Browser (`pnpm smoke:browser`, `pnpm a11y`, `pnpm build:site`):**
    - each app shows a score and the seed badge without any click;
    - **Shuffle & re-check** reports identical;
    - **Simulate tamper** reports broken, and **Restore** reports verified;
    - 0 outbound requests, 0 CSP violations, 0 console errors, keyboard/ARIA pass.

---

## 5. Wave 5B Tasks
Priorities: **P0** is needed for the demo. **P1** is done if time allows, in the listed order. **P2** is optional.

- [x] **6.1 (P0)** `inspectLedgerChain` + Props 5b/5c in `packages/skeleton-core`. Acceptance: `pnpm --filter @specforge/skeleton-core test` green in under 2 s (17 tests, 1.87 s).
- [x] **6.2 (P0)** `verification.ts` + `TrustBar` + `SeedBadge`, wired into App 1, App 2 and the template, with tests 3 and 5 (`packages/skeleton-ui/test/verification.property.test.ts`).
  - Browser: Shuffle & re-check reports identical on both apps (App 1: 48 records, Haunt Score 84; App 2: 60 events, Haunt Score 85).
- [x] **6.3 (P0)** Auto-load on mount (REQ-UX-01) in App 1, App 2 and the template. The template's smoke expectation is now `Audit ledger · 2 entries` (load + click).
  - Parity seen in a real browser: the fresh-tab hash equals the MCP `auditHash` (App 1 `fab161df95…6e76a1`, App 2 `6e0f765917…d1388e`).
- [x] **6.4 (P0)** Simulate tamper / Restore real chain in `LedgerDrawer`, with test 4 and a browser check (`Chain broken at entry #0: hash mismatch`).
- [x] **6.5 (P0)** Landing hero, fact badges, data-driven cards, extend card and privacy prompt (REQ-LAND-01..05). `specforge` metadata (`emoji`, `accent`, `input`, `visual`, `output`, `preview`) added to app-1, app-2 and the template. Test 11 in `scripts/test/site.test.mjs`. The site check now finds app links by `a[data-app-card]`, so other links on the page do not count. At 1280 px the hero, the 4 badges and both app cards are visible without scrolling.
- [x] **6.6 (P1)** `ScoreFormula` in the gauge, the ECG panel and `HauntScoreMeter` (e.g. `Total weight 91 → 100 × (1 − e^(−91/50)) = 84`).
- [x] **6.7 (P1)** App 1: drain KPI, filters and telemetry toggle (tests 6, 8, 9 in `test/ui/drain.test.ts`). Browser: fixture total $413.87 = $90.00 fee creep + $311.88 zombies + $11.99 duplicate refund; with telemetry off, 0 zombie cards and the same fee-creep and duplicate cards. `pnpm a11y` now treats a radio group as one tab stop and checks that the arrow keys move it.
- [x] **6.8 (P1)** App 2: schema baseline inspector (test 10 in `test/ui/schemaBaselines.test.ts`). Seeded stream: `order.created` baseline of 5 keys from `evt-0003…evt-0014`, `amountCents` (number → string) and `currency` (missing) flagged.
- [x] **6.9 (P1)** App 1: Copy dispute summary (test 7).
- [x] **6.10 (P2)** ECG event markers (REQ-APP2-05: `ecgMarkers()` with properties in `test/ui/ecgPath.test.ts`; the seeded replay marks all 3 rules) and the `← All apps` link (REQ-LAND-06: `build-site.mjs` adds a `specforge-site-root` meta to each copied app; `SiteBackLink` renders only when it is present, and `pnpm build:site --check` asserts the link on every app).
- [x] **6.11 (P0) Exit gate:** checks and redeploy done on 2026-12-04 around 00:45 Bogotá (live site re-checked in a fresh headless profile: 0 errors, 0 outbound); new screenshots in `docs/evidence/` (`landing.png`, `app-1-vampire-spend-slayer.png`, `app-2-poltergeist-telemetry.png`, 1280×800).
  - `CI=true pnpm test`, `pnpm typecheck`, `pnpm smoke:browser`, `pnpm a11y`, `pnpm smoke:template` and `pnpm build:site` all green;
  - new screenshots in `docs/evidence/`;
  - redeploy `dist-site/` to Vercel (the user confirms the deploy), then re-check the live URL in a fresh profile.
- [x] **6.12 (P0) Repository presentation:** README top (value proposition, 5 badges, App 1 and App 2 screenshots, "Verify in two minutes"), a benchmark table measured on 2026-12-04 with the machine named, an MCP section, and `KIRO_USAGE.md` sections for specs 05/06, the MCP server, the in-browser checks and the hash-chain limit.
