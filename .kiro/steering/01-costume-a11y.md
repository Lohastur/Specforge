---
inclusion: fileMatch
fileMatchPattern: ["apps/**/*.tsx", "apps/**/*.css", "packages/skeleton-ui/**", "powers/specforge-power/templates/**"]
---
# Costume & Accessibility Guardrails (REQ-A11Y-01, REQ-A11Y-02, REQ-UI-01)

Every app wears its own costume over the same accessible skeleton. Spooky is fine; inaccessible is not.

## Costumes are tokens only
- Colours live in each app's `src/costume.css` as the custom properties from spec 03 (`--bg-canvas`, `--surface-card`, `--accent-primary`, `--accent-text`, `--accent-contrast`, `--accent-alert`, `--text-primary`, `--text-muted`). Component CSS uses `var(--…)`, never hex literals.
- `--accent-primary` is for borders, arcs and fills. Text in the accent colour uses `--accent-text`, which must reach 4.5:1 on `--surface-card`. Text on an accent-filled button uses `--accent-contrast` (dark text on light accents such as `#4ADE80`).
- Shared look (layout, buttons, focus ring, badges) comes from `@specforge/skeleton-ui/theme.css`. Do not restyle it per app.

## Motion and flashing
- At most 3 flashes per second, always. Route every flash, pulse or glitch through `createFlashLimiter()` from `@specforge/skeleton-ui`; never animate a flash directly from a state change.
- Read `usePrefersReducedMotion()` and render a static version (no sweep, no pulse, no needle transition) when it is true. `theme.css` also neutralises CSS animations under `prefers-reduced-motion: reduce`; do not override it with `!important`.

## Keyboard and screen readers
- Use native controls: `<button>`, `<select>`, `<input type="file">`, `<details>/<summary>`. No clickable `<div>`s.
- Keep the skip link to `#main` and the visible `:focus-visible` ring from the theme.
- Scores: the visual is `role="meter"` with `aria-valuemin/max/now/valuetext`, plus one `aria-live="polite"` `aria-atomic="true"` sentence announced after each evaluation. Decorative SVG gets `aria-hidden="true"`.
- Every input has a `<label>`; help text is linked with `aria-describedby`.

## Privacy
- No `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, web fonts or CDN assets. Builds ship a CSP with `connect-src 'none'`; anything that needs the network will break in production.
- Keep `<PrivacyBanner />` visible on every screen.

## Before / after example
```tsx
// Before: flashes on every update, invisible to screen readers
<div className="flash" onClick={rescan}>{score}</div>

// After
<button type="button" className="sf-button" onClick={rescan}>Rescan</button>
<div role="meter" aria-label="Haunt Score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score}>…</div>
<p className="sf-sr-only" aria-live="polite" aria-atomic="true">Haunt Score {score} out of 100.</p>
```
