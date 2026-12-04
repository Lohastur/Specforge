# Accessibility audit (REQ-A11Y-01, REQ-A11Y-02)

Date: 2026-12-03. Production builds served with Vite preview (CSP on), headless Chromium.

## Automated checks
| Check | Command | Result |
| :--- | :--- | :--- |
| WCAG AA contrast (4.5:1) for the 15 text/background pairs used in the UI, over the shared theme, both costumes and the template's generated costume | `pnpm test:scripts` (`scripts/test/contrast.test.mjs`) | 60/60 pairs pass after fixes |
| Any accent colour picked for a new domain yields AA accent text and button text | `scripts/test/scaffold-cookie.test.mjs` (fast-check, 500 colours) | pass after fix |
| `lang`, one `h1`, `main#main`, `role="meter"` with values, polite+atomic live region, decorative SVG hidden, every control named in Chromium's AX tree | `pnpm a11y` | both apps pass |
| Skip link is the first Tab stop and Enter moves focus into `<main>` | `pnpm a11y` | both apps pass |
| Fixture can be loaded with Tab + Enter only | `pnpm a11y` | both apps pass |
| Every Tab stop shows a focus ring (app-1: 10 stops, app-2: 11) and every focusable control is reachable | `pnpm a11y` | both apps pass |
| No running CSS animations with `prefers-reduced-motion: reduce` | `pnpm a11y` | both apps pass |
| At most 3 flashes in any 1 s window | `packages/skeleton-ui/test/flashLimiter.test.ts` (fast-check, 1000 runs) | pass |

The audit does catch regressions. Replacing the `:focus-visible` rule in a built stylesheet with `outline: none` makes `pnpm a11y` fail and list every affected control.

## Issues found and fixed
1. **App 2 alert text on raised surfaces: 4.46:1.** `--accent-alert` (`#f43f5e`) on `--surface-raised` (`#12231b`). Fixed by darkening `--surface-raised` to `#11211a`, which gives 4.55:1.
2. **Generated accent text on raised cards: 4.41:1.** The template's accent text was derived against `--surface-card` only. With the default Banshee purple `#a855f7` it reached just 4.41:1 on `--surface-raised` (`#1d1727`). `scaffold-cookie.mjs` now derives it against the lighter surface. The result is `#ac5ef7`, which passes on both surfaces.
3. **Generated button text: 4.49:1 for some accents.** Found by fast-check. See `fast-check-findings.md`.

## Update 2026-12-04 (spec 06)
The verification bar, Simulate tamper, App 1's filters and dispute buttons, and App 2's schema baselines added controls. `pnpm a11y` passes on both apps:
- app-1: 18 tab stops, all with a focus ring. The Slay Card filters are a native radio group, counted as one tab stop, and the audit now checks that ArrowRight moves the selection.
- app-2: 12 tab stops, all with a focus ring.
- No running animations under reduced motion. The new ECG rule markers are static.

## Manual checks (to do in a real browser)
- [ ] Lighthouse accessibility score of at least 95 on each preview URL (Chrome DevTools → Lighthouse → Accessibility, incognito).
- [ ] Orca spot check on each app: the score announcement after loading the fixture; the Slay Card and finding headings; the ledger `<details>`.
- [ ] DevTools → Rendering → "Emulate CSS prefers-reduced-motion: reduce": the gauge needle snaps, no ECG sweep, no glow.
