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
- `LedgerDrawer.tsx` — Inspectable SHA-256 hash chain with verification status indicator.
- `RuleRegistryList.tsx` — Auto-populated list of discovered `rule-*.ts` plugins.

## 4. Wave 3 Tasks
- [ ] Build `@specforge/skeleton-ui` shared primitives and CSS variable themes.
- [ ] Enforce `@media (prefers-reduced-motion: reduce)` across all animations.
- [ ] Run keyboard-only navigation pass and contrast check across both apps.