---
inclusion: manual
---
# Kiroween 2026 Submission Checklist (Skeleton Crew)

Deadline: **Dec 4, 2026, 2:00 PM PT** (17:00 Bogotá / 22:00 UTC), per the official Devpost rules. Work through this list before submitting.

## Repository
- [x] Public GitHub repo `Lohastur/Specforge` with commits inside the hackathon window (`git log --format='%ad %s' --date=iso`).
- [x] MIT `LICENSE` at the root; every `package.json` says `"license": "MIT"`.
- [x] `.kiro/` committed: `steering/`, `hooks/`, `specs/`, `settings/mcp.json`.
- [x] No secrets: `git grep -nIiE "(api[_-]?key|secret|token|password)\s*[:=]"` finds nothing real; no `.env` files tracked.

## Verification
- [x] `CI=true pnpm test` green (core, ui, all apps, scripts).
- [x] `pnpm typecheck` and `pnpm build` green.
- [x] `pnpm smoke:browser` and `pnpm a11y` exit 0 for every app (0 console errors, 0 CSP violations, 0 outbound requests, keyboard/ARIA pass).
- [x] Latency badge under 100 ms on each seeded fixture.
- [x] MCP: `kiro-cli mcp status --name specforge` finds the server and a chat call returns the documented result (`docs/evidence/mcp-session.md`).

## Live deploy
- [x] `node scripts/build-site.mjs` assembles `dist-site/` with a landing page and one folder per app.
- [x] Deployed to Vercel: https://specforge-skeleton.vercel.app (checked in a fresh headless profile: both fixtures, 0 errors, 0 outbound).

## Evidence
- [x] `KIRO_USAGE.md`: specs, steering before/after, hooks, the Power, real fast-check findings.
- [ ] IDE hook screenshots in `docs/evidence/` (`hook-verification.md`).
- [x] `README.md`: quick start (`pnpm bootstrap`), ports, architecture, how to add a domain, live URL.
- [x] Demo video under 3 minutes (2:59, public on YouTube: https://youtu.be/MAJQzEHcpIs) following the PRD script (`docs/prd.md` §7, detailed in `docs/SUBMISSION.md` §3; centerpiece: live app-3 in under 60 s).
- [ ] Optional: social post with `#KiroweenHackathon26`.
