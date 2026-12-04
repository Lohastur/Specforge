# Spec 03: Design & Costume System (@specforge/skeleton-ui)

## 1. EARS Requirements
- **REQ-A11Y-01 (Photosensitivity & Motion):** WHEN animations or glitch effects render (Blood-Splatter Gauge, Ectoplasm ECG, red static), the UI SHALL never exceed 3 flashes per second and SHALL disable non-essential motion when `prefers-reduced-motion: reduce` is active.
- **REQ-A11Y-02 (Keyboard & Screen Readers):** All interactive controls (fixture loader, CSV/JSONL input, rule toggles, export buttons) SHALL support full keyboard navigation, visible `:focus-visible` outlines, WCAG AA contrast (>=4.5:1), and semantic ARIA live regions (`aria-live="polite"`) for Haunt Score updates.
- **REQ-UI-01 (Shared Skeleton, Distinct Costumes):** `@specforge/skeleton-ui` SHALL expose themeable CSS custom properties so App 1 (Crimson/Obsidian Gothic Ledger) and App 2 (Phosphor Green/CRT Oscilloscope) share identical accessible HUD primitives while looking unmistakably distinct.

## 2. Design Tokens
| Token | App 1: Vampire Spend Slayer | App 2: Poltergeist Telemetry |
| :--- | :--- | :--- |
| `--bg-canvas` | `#0B090C` (Obsidian) | `#060D0A` (CRT Void) |
| `--surface-card` | `#161118` | `#0D1914` |
| `--accent-primary` | `#E11D48` (Crimson) | `#4ADE80` (Ectoplasm Green) |
| `--accent-alert` | `#F59E0B` (Amber) | `#F43F5E` (Signal Red) |
| `--text-primary` | `#F8FAFC` | `#ECFDF5` |
| `--font-mono` | `JetBrains Mono, monospace` | `JetBrains Mono, monospace` |

## 3. Shared Primitives (`packages/skeleton-ui/src/`)
- `PrivacyBanner.tsx` — Persistent "100% Client-Side • Zero Data Uploaded" badge.
- `LatencyBadge.tsx` — Displays `performance.now()` execution time in ms.
- `LedgerDrawer.tsx` — Inspectable SHA-256 hash chain with verification status indicator and **Simulate tamper** on a copy (spec 06 REQ-VER-02).
- `RuleRegistryList.tsx` — Auto-populated list of discovered `rule-*.ts` plugins.
- `HauntScoreMeter.tsx` / `FindingsList.tsx` — generic score meter and findings list used by scaffolded domain apps.
- `flashLimiter.ts` — `createFlashLimiter()`: every flash, pulse or glow goes through it (at most 3 per second, property-tested).
- `theme.css` — shared skeleton (layout, buttons, focus ring, badges, reduced-motion override); each app only overrides tokens in `src/costume.css`.
- Added by spec 06: `TrustBar.tsx` (latency, seed badge, Shuffle & re-check), `ScoreFormula.tsx`, `SiteBackLink.tsx`, and the pure helpers in `verification.ts`. `headless.ts` holds the `HeadlessApp` contract used by the MCP server (spec 05).

### 3.1 Token additions (implemented)
- `--accent-text`: the AA-safe text variant of the accent (App 1 `#fb7185`, App 2 `#4ade80`, generated apps derived by `scaffold-cookie.mjs`).
- `--accent-contrast`: text on accent-filled buttons (App 1 white, App 2 `#052e16`).
- `--surface-raised`, `--border-subtle`, `--text-muted`, `--ok`.
- `JetBrains Mono` is used when installed locally. The CSP forbids web fonts, so the stack falls back to `ui-monospace`.

## 4. Wave 3 Tasks
- [x] Build `@specforge/skeleton-ui` shared primitives and CSS variable themes.
- [x] Enforce `@media (prefers-reduced-motion: reduce)` across all animations (`pnpm a11y` asserts no running animations under reduced motion).
- [x] Run keyboard-only navigation pass and contrast check across both apps (`pnpm a11y`, `scripts/test/contrast.test.mjs`; report in `docs/evidence/a11y-audit.md`).
- [ ] Manual: Lighthouse accessibility ≥ 95 and an Orca spot check per app (user).