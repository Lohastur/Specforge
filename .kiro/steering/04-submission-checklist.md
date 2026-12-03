---
inclusion: manual
---
# Kiroween 2026 Submission Checklist (Skeleton Crew)

Deadline: **Dec 3, 2026, 19:00 Bogotá** (Dec 4, 00:00 UTC). Work through this list before submitting.

## Repository
- [ ] Public GitHub repo `Lohastur/Specforge` with commits inside the hackathon window (`git log --format='%ad %s' --date=iso`).
- [ ] MIT `LICENSE` at the root; every `package.json` says `"license": "MIT"`.
- [ ] `.kiro/` committed: `steering/`, `hooks/`, `specs/`.
- [ ] No secrets: `git grep -nIiE "(api[_-]?key|secret|token|password)\s*[:=]"` finds nothing real; no `.env` files tracked.

## Verification
- [ ] `CI=true pnpm test` green (core, ui, all apps, scripts).
- [ ] `pnpm typecheck` and `pnpm build` green.
- [ ] `node scripts/browser-check.mjs --serve apps/<app> --click "<fixture button>" --wait-for "<text>"` exits 0 for every app (0 console errors, 0 CSP violations, 0 outbound requests).
- [ ] Latency badge under 100 ms on each seeded fixture.

## Live deploy
- [ ] `node scripts/build-site.mjs` assembles `dist-site/` with a landing page and one folder per app.
- [ ] Deployed to Vercel (backup: Cloudflare Pages); every URL tested in an incognito window.

## Evidence
- [ ] `KIRO_USAGE.md`: specs, steering before/after, hooks (screenshots in `docs/evidence/`), the Power, real fast-check findings.
- [ ] `README.md`: quick start (`pnpm bootstrap`), ports, architecture, how to add a domain, live URL.
- [ ] Demo video under 3 minutes following the PRD script (centerpiece: live app-3 in under 60 s).
- [ ] Optional: social post with `#KiroweenHackathon26`.
