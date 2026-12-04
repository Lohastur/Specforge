# Spec 04: Observability, Kiro Power & Scaffolding (REQ-SKEL-01)

## 1. EARS Requirements
- **REQ-PWR-01 (SpecForge Power):** The repository SHALL include a Kiro Power (`powers/specforge-power/`) containing `plugin.json`, `skills/scaffold-domain/SKILL.md`, `cookiecutter.json`, and TSX-safe template files.
- **REQ-SKEL-01 (<60s Live 3rd App):** WHEN the developer invokes the `scaffold-domain` skill, `scripts/scaffold-cookie.mjs` SHALL instantiate a complete Vite/React domain app shell in `< 50 ms` using 0 LLM credits, allowing the Kiro agent to author only 1 domain rule (`src/rules/rule-*.ts`) and finish a verified 3rd app (`app-3-banshee-ci-flakiness`) in under 60 seconds.
- **REQ-DEV-01 (Local-First Workflow):** The repository SHALL install, build and serve every buildable app locally with one command (`pnpm bootstrap` → `scripts/dev.mjs`), each with `vite preview` of its production build on the first free port from 5173 (stable across restarts). WHEN a new app appears or sources change, the Kiro hooks (`SessionStart`, `PostToolUse` `shell`/`write`) SHALL rebuild and serve it without manual steps, and SHALL skip the rebuild while its tests fail.
- **REQ-HOOK-01 (Credit-Safe Automation):** Repetitive test runs SHALL execute via shell hooks (`PostToolUse`), while agent hooks (`PostFileCreate`) SHALL fire exclusively on new `**/src/rules/rule-*.ts` files to generate sibling `fast-check` property tests.

## 2. Node Cookiecutter Architecture (`scripts/scaffold-cookie.mjs`)
To avoid Python dependencies and Jinja2 `{{ }}` syntax collisions with React/TSX (`style={{ ... }}`), `scaffold-domain` uses a standard `cookiecutter.json` manifest paired with a deterministic Node.js instantiator replacing TSX-safe tokens:
- `__COOKIE_APP_SLUG__` -> e.g. `app-3-banshee-ci-flakiness`
- `__COOKIE_APP_TITLE__` -> e.g. `Banshee CI Flakiness`
- `__COOKIE_MONSTER_CLASS__` -> e.g. `banshee`
- `__COOKIE_ACCENT_COLOR__` -> e.g. `#A855F7`

## 3. Observability & Evidence (`KIRO_USAGE.md`)
- Document each `.kiro/steering/*.md` file with a concrete before/after example of how it steered generated code.
- Include screenshots/recordings of `PostFileCreate` and `PostToolUse` firing inside Kiro IDE (Kiro CLI evidence: `docs/evidence/cli-session-2026-12-03.md`).
- Log any real edge-case bugs caught by `fast-check` (e.g., float precision vs. integer weights, unsorted timestamp tie-breaking).
- **Kiro Crew (Optional):** Strictly timeboxed to <=3 hours after Waves 1–3 are deployed and verified.

## 4. Wave 3 & 4 Tasks
- [x] Create `powers/specforge-power/plugin.json`, `skills/scaffold-domain/SKILL.md`, and `cookiecutter.json`.
- [x] Implement `scripts/scaffold-cookie.mjs` and template files in `powers/specforge-power/templates/domain-app/` (scaffold ≈ 2.5 ms; `pnpm smoke:template` green).
- [x] Benchmark live generation of `app-3-banshee-ci-flakiness`: **35 s** end to end in Kiro CLI (`docs/evidence/app-3-rehearsal.md`).
- [x] Implement REQ-DEV-01 (`scripts/dev.mjs`, hooks in `.kiro/hooks/`) and the static site builder (`pnpm build:site`).
- [x] Complete `KIRO_USAGE.md` and `README.md`.
- [x] Live upload: https://specforge-skeleton.vercel.app (Dec 3, redeployed Dec 4).
- [ ] IDE hook screenshots (`docs/evidence/hook-verification.md`) and the demo video (user).

## 5. Deploy notes (local first)
- `pnpm build:site` builds every app and writes `dist-site/` with a landing page, one folder per app (relative assets), and `vercel.json` / `_headers` carrying the CSP (`connect-src 'none'`, `frame-ancestors 'none'`) plus hardening headers. `--check` serves it like the hosts and runs every fixture under its sub-path.
- Upload: `pnpm dlx vercel deploy dist-site --project specforge-skeleton --prod --yes` (backup: `pnpm dlx wrangler pages deploy dist-site --project-name specforge-skeleton`). Live: https://specforge-skeleton.vercel.app The hosts serve the prebuilt files and never build the repo, so the pnpm 12 / Node 26 toolchain is not needed on them.