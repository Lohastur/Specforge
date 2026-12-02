# Spec 04: Observability, Kiro Power & Scaffolding (REQ-SKEL-01)

## 1. EARS Requirements
- **REQ-PWR-01 (SpecForge Power):** The repository SHALL include a Kiro Power (`powers/specforge-power/`) containing `plugin.json`, `skills/scaffold-domain/SKILL.md`, `cookiecutter.json`, and TSX-safe template files.
- **REQ-SKEL-01 (<60s Live 3rd App):** WHEN the developer invokes the `scaffold-domain` skill, `scripts/scaffold-cookie.mjs` SHALL instantiate a complete Vite/React domain app shell in `< 50 ms` using 0 LLM credits, allowing the Kiro agent to author only 1 domain rule (`src/rules/rule-*.ts`) and finish a verified 3rd app (`app-3-banshee-ci-flakiness`) in under 60 seconds.
- **REQ-HOOK-01 (Credit-Safe Automation):** Repetitive test runs SHALL execute via shell hooks (`PostToolUse`), while agent hooks (`PostFileCreate`) SHALL fire exclusively on new `**/src/rules/rule-*.ts` files to generate sibling `fast-check` property tests.

## 2. Node Cookiecutter Architecture (`scripts/scaffold-cookie.mjs`)
To avoid Python dependencies and Jinja2 `{{ }}` syntax collisions with React/TSX (`style={{ ... }}`), `scaffold-domain` uses a standard `cookiecutter.json` manifest paired with a deterministic Node.js instantiator replacing TSX-safe tokens:
- `__COOKIE_APP_SLUG__` -> e.g. `app-3-banshee-ci-flakiness`
- `__COOKIE_APP_TITLE__` -> e.g. `Banshee CI Flakiness`
- `__COOKIE_MONSTER_CLASS__` -> e.g. `banshee`
- `__COOKIE_ACCENT_COLOR__` -> e.g. `#A855F7`

## 3. Observability & Evidence (`KIRO_USAGE.md`)
- Document each `.kiro/steering/*.md` file with a concrete before/after example of how it steered generated code.
- Include screenshots/recordings of `PostFileCreate` and `PostToolUse` firing inside Kiro IDE.
- Log any real edge-case bugs caught by `fast-check` (e.g., float precision vs. integer weights, unsorted timestamp tie-breaking).
- **Kiro Crew (Optional):** Strictly timeboxed to <=3 hours after Waves 1–3 are deployed and verified.

## 4. Wave 3 & 4 Tasks
- [ ] Create `powers/specforge-power/plugin.json`, `skills/scaffold-domain/SKILL.md`, and `cookiecutter.json`.
- [ ] Implement `scripts/scaffold-cookie.mjs` and template files in `powers/specforge-power/templates/domain-app/`.
- [ ] Benchmark live generation of `app-3-banshee-ci-flakiness` (confirm `< 60 s` end-to-end).
- [ ] Complete `KIRO_USAGE.md` and run final submission checklist.