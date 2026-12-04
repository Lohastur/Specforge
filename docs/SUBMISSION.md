# Submission kit: Kiroween 2026, Skeleton Crew

**Deadline:** Fri Dec 4, 2026, 2:00 PM PT (17:00 Bogotá, 22:00 UTC), from the official rules at [kiroween.devpost.com/rules](https://kiroween.devpost.com/rules).

**Eligibility:**
- Only projects built during the Submission Period (Oct 30 – Dec 4) count. This repo's history runs from Dec 2 to Dec 4, 2026.
- Skeleton Crew asks for one template with two distinct apps built from it ([kiroween.devpost.com](https://kiroween.devpost.com/)).
- The rules page blocks automated reads, so check the submission form fields there before you submit.

## 1. Order of work

| # | Step | Who | Time |
| ---: | :--- | :--- | ---: |
| 1 | ~~Upload `dist-site/` and get the live URL (section 4)~~ Done: https://specforge-skeleton.vercel.app | | |
| 2 | Test the live URL in an incognito window: both fixtures, DevTools Network shows nothing outbound | you | 5 min |
| 3 | ~~Record the video (section 3)~~ Done (2:59) | | |
| 4 | ~~Upload the video to YouTube as **Public**~~ Done: https://youtu.be/MAJQzEHcpIs. The official rules require it to be publicly visible on YouTube, so not unlisted and not on Vimeo | | |
| 5 | ~~Commit app-3, redeploy with three apps, put the video URL in the README, push~~ Done on Dec 4: app-3 merged into `main`, site redeployed with three apps | | |
| 6 | Fill in the Devpost form with section 2 | you | 15 min |
| 7 | Optional: social post with `#KiroweenHackathon26` | you | 5 min |

## 2. Devpost form text

**Project name:** SpecForge Chaos Skeleton

**Tagline:** One deterministic, LLM-free anomaly engine that runs 100% in your browser, wearing a new monster costume for every domain. Every claim is checkable in one click, and a new app takes about a minute from a prompt or an MCP call.

**Category:** Skeleton Crew

**Links:**
- Repository: https://github.com/Lohastur/Specforge
- Live site: https://specforge-skeleton.vercel.app
- Video: https://youtu.be/MAJQzEHcpIs

### Inspiration
Most "AI anomaly detection" means uploading your bank statements or production logs to someone else's model and trusting a score you cannot explain. We wanted the opposite. Detection should be deterministic, so every score can be explained and reproduced, and private by construction: the browser itself refuses to send anything. And because every domain needs that same engine, the real product is the skeleton.

### What it does
- **`@specforge/skeleton-core`** is a zero-dependency, synchronous TypeScript engine.
  - It sorts records by `(timestamp, id)`, runs pluggable rules and sums integer weights.
  - It turns the total into a bounded Haunt Score: `round(100 · (1 − e^(−w/50)))`.
  - It chains every evaluation into a SHA-256 audit ledger, using a pure synchronous SHA-256.
- **Vampire Spend Slayer** takes a bank CSV plus seat-usage telemetry and finds fee creep, duplicate charges and zombie subscriptions. It shows them on a Blood-Splatter gauge, as Slay Cards with the exact annual dollar drain.
- **Poltergeist Telemetry** replays a JSONL event stream and finds webhook retry storms, heartbeat flatlines and schema drift. It shows them on an Ectoplasm ECG and exports a Markdown incident post-mortem with the full hash chain.
- **A third app, live:** `specforge-power`, a Kiro Power, turns a free-form prompt (topic plus style, any language) into a new app.
  - A Node cookiecutter writes the shell in about 3 ms at no credit cost, with a light or dark palette that always meets WCAG AA.
  - The agent writes one rule, and hooks test, build and serve the app.
  - In the demo, Banshee CI Flakiness goes from prompt to verified app in under a minute.
- **Check it in the browser:** every app evaluates its seeded data on arrival. **Shuffle & re-check** re-runs a seeded permutation and shows the same score, digest and hash; **Simulate tamper** edits a copy of the audit ledger and shows exactly where the chain breaks; the formula is printed under each score with the live numbers.
- **MCP server:** `specforge` (stdio) lets any Kiro chat score a dataset with an app's real rules, scaffold a new app or verify a ledger. For a seeded fixture it returns the same audit hash as a fresh browser tab.
- **Privacy:** every build ships a CSP with `connect-src 'none'`. A headless-browser test fails on any outbound request.

### How we built it
- **Specs first.** Six specs in `.kiro/specs` hold EARS requirements, design decisions, correctness properties and task lists. Specs 05 (MCP server) and 06 (in-browser verification) were written before their code.
  - The engine's five invariants (order invariance, idempotency, bounds, monotonicity, tamper evidence) are checked by 8 fast-check properties at 1,000 runs each with a fixed seed.
  - Every rule has its own property test.
- **Local first.** `pnpm bootstrap` installs, builds and serves every app on the next free port with `vite preview`, so we test the production build with its CSP.
- **Hooks keep the loop going.** Kiro hooks drive the same script:
  - session start: bootstrap;
  - after every write: run the touched package's tests, then rebuild;
  - after every shell command: pick up new apps;
  - on a new `rule-*.ts`: write its property test.
- **The result:**
  - 356 tests;
  - an automated keyboard and ARIA audit;
  - a contrast test over every costume;
  - a browser smoke test proving zero outbound requests;
  - a static site that runs every app under its own sub-path.

### How we used Kiro
- **Specs:** `.kiro/specs/01…06` hold the requirements and properties; tasks are ticked in place with notes where the code settled open questions.
- **Steering:** `.kiro/steering/00…04` cover these rules:
  - engine purity: no `Date.now`, `fetch` or `Math.random`;
  - order invariance;
  - costume and accessibility rules;
  - fast-check conventions;
  - the local workflow;
  - the submission checklist.
- **Hooks:** four v1 hooks.
  - `PostFileCreate` generated a property test for each of the 4 rules created live.
  - The command hooks ran tests and rebuilds more than 30 times at zero credits.
  - Evidence is in `docs/evidence/`.
- **Power:** `specforge-power` holds the `scaffold-domain` skill, the rule contract, the template and the cookiecutter. It is the template's extension point: rehearsals produced apps in 35 s and 62 s.
- **MCP:** `.kiro/settings/mcp.json` registers the `specforge` server. It loads each app's own rules through Vite, so Kiro can score `samples/poltergeist-black-friday.jsonl` from the terminal and get the documented Haunt Score 90. The read-only tools are auto-approved; scaffolding asks first.

Details: `KIRO_USAGE.md`.

### Challenges we ran into
- **Determinism everywhere.** Ties in `(timestamp, id)` needed a total order, so payloads are canonically serialized. Money is parsed as integer cents from the string, because `0.29 * 100` is not 29. Report text avoids locale formatting, because findings are hashed.
- **CSP versus tooling.** Vite's modulepreload polyfill calls `fetch`, which `connect-src 'none'` blocks, so we disabled the polyfill.
- **Accessibility under generated colours.** fast-check found accent colours where the generated button text reached only 4.49:1. The contrast test found two more pairs at 4.46:1 and 4.41:1. All three were fixed, and a palette deriver now guarantees AA for any colour.

### Accomplishments that we're proud of
- **A new app from a prompt in about a minute.** It comes with tests, an AA palette, the verification controls and a production build, and the agent writes only the domain rule.
- **Same answer in the terminal and the browser.** The MCP tool and a fresh tab produce the same audit hash for each seeded fixture, pinned by parity tests.
- **Real bugs found by properties.** The palette bug above was caught by a property test, not by a planted example.
- **Scaling, measured:** eight apps served and verified at once (`docs/scaling-review.md`).

### What we learned
Kiro is fastest when the deterministic work leaves the agent. Scaffolding, tests and builds run as scripts and command hooks, so credits go only to the domain rule. Property tests turned "looks right" into "proven for 1000 inputs".

### What's next for SpecForge
- A shared static server, so a dozen apps don't need a dozen preview processes.
- A CSV parser in the template.
- Custom visuals per domain, generated from the prompt.

### Built with
TypeScript, React 19, Vite 8, Vitest, fast-check, Node.js, pnpm, Model Context Protocol, Kiro (specs, steering, hooks, powers, MCP).

## 3. Video (under 3 minutes)

### Before recording
1. Start from a clean tree with no `apps/app-3-*`: `git status`.
2. Run `pnpm bootstrap`. App 1 should be on :5173 and App 2 on :5174.
3. Open Kiro (IDE or CLI) in the repo and import `powers/specforge-power`. The four hooks should be listed, and `/mcp` should show `specforge` with 3 tools.
4. Browser at 110–125 % zoom, one window, other tabs closed.
5. Recorder: OBS (`obs`) or `gpu-screen-recorder -w screen -f 30 -o demo.mp4`. Both are installed.

### Script

| Time | Show | Say (summary) |
| :--- | :--- | :--- |
| 0:00–0:20 | Landing page: hero, fact badges, the two app cards; DevTools → Network empty | One explainable, LLM-free engine, 100% in the browser; the skeleton is the product |
| 0:20–0:55 | App 1 (already scored on load: 84) → **Shuffle & re-check** (identical) → Recoverable drain $413.87 → uncheck **Use seat/usage telemetry** → **Hunt vampires** (0 zombies) → a Slay Card | Fee creep, duplicates and zombies with exact dollars; order invariance proven live; no telemetry, no guessing |
| 0:55–1:30 | **← All apps** → App 2 → **Load seeded stream** → ECG markers ⚡ ♥ ◆ → Schema baselines → **Audit ledger** → **Simulate tamper** (broken at #0) → **Restore** → **Download .md** | Same engine, a streaming input and a different output; tamper evidence you can try |
| 1:30–2:25 | Kiro CLI: `/mcp` (specforge, 3 tools) → paste the prompt below → scaffold `scaffoldMs` → agent writes `rule-flaky-retry.ts` → `PostFileCreate` → "Tests ✓" → `specforge_evaluate_dataset` → Haunt Score 59 | A third app in under a minute; only the rule costs credits; the terminal and the browser agree |
| 2:25–2:50 | `KIRO_USAGE.md`, the repo (`.kiro/`), then the live URL | Specs, steering, hooks, Power, MCP; MIT, local-first |

### Prompt to paste in Kiro (the app-3 segment)
The prompt reuses the prepared sample file, so the agent writes only the rule and its test. That is what kept the rehearsal at 35 s. The rehearsal used the skill's shell command; the MCP path below has not been timed yet (spec 05 task 5.7), so rehearse it once and keep the skill prompt as the fallback.

With the MCP server:

```text
Use specforge_scaffold_domain to create app-3-banshee-ci-flakiness (title "Banshee CI Flakiness", monsterClass banshee,
accentColor #A855F7, fixturePath powers/specforge-power/skills/scaffold-domain/references/banshee-ci-runs.jsonl).
Then write src/rules/rule-flaky-retry.ts following the rule contract (do not write a new sample),
and finally run specforge_evaluate_dataset on app-3-banshee-ci-flakiness.
```

With the skill (rehearsed, 35 s):

```text
Create a new SpecForge app.

Topic:   flaky CI jobs: a job that fails and then passes on the same commit (follow rule-flaky-retry in the rule contract).
Name:    Banshee CI Flakiness
Monster: banshee
Style:   dark, purple #A855F7
Sample:  use --fixture powers/specforge-power/skills/scaffold-domain/references/banshee-ci-runs.jsonl, do not write a new sample.
Slug:    app-3-banshee-ci-flakiness
```

Expected result: Haunt Score 59, 3 findings (`e2e-checkout`, `api-contract`, `ui-snapshot`), total weight 45.

### After recording
Keep app-3 (decided): commit `apps/app-3-banshee-ci-flakiness` and run `pnpm build:site`, then redeploy (section 4) so the live site has three apps.

## 4. Live deploy (one-time upload)
The hosts only receive prebuilt files, so they never need pnpm 12 or Node 26.

```bash
pnpm build:site                      # builds, assembles dist-site/, checks it in headless Chromium
pnpm dlx vercel login                # once, interactive
pnpm dlx vercel deploy dist-site --project specforge-skeleton --create-if-missing --prod --yes
# backup: pnpm dlx wrangler login && pnpm dlx wrangler pages deploy dist-site --project-name specforge-skeleton
```

Use `pnpm dlx`, not `npx`: inside the repo npm refuses to run (`EBADDEVENGINES`) because `package.json` pins pnpm through `devEngines`.

Deployed on Dec 3, 2026, redeployed on Dec 4 with specs 05–06, and again on Dec 4 with app-3 (Banshee CI Flakiness, three apps in total): **https://specforge-skeleton.vercel.app** (Vercel project `specforge-skeleton`). Each production check ran in headless Chromium with a fresh profile: landing page, both apps under their sub-paths, Shuffle & re-check and Simulate tamper, 0 console errors, 0 CSP violations, 0 outbound requests.

`dist-site/vercel.json` and `dist-site/_headers` set the CSP (`connect-src 'none'`, `frame-ancestors 'none'`), `nosniff`, `no-referrer` and the permissions policy. App URLs end with `/`; for example, `<LIVE_URL>/app-1-vampire-spend-slayer/`.

## 5. Final checklist
- [x] Public repo with commits inside the Submission Period; MIT `LICENSE`; `.kiro/` committed
- [x] `CI=true pnpm test` (320), `pnpm typecheck`, `pnpm build`, `pnpm smoke:browser`, `pnpm a11y`, `pnpm smoke:template`, `pnpm build:site` all green (Dec 4, 01:00 Bogotá)
- [x] `kiro-cli mcp status --name specforge` finds the server; a Kiro chat called `specforge_evaluate_dataset` (`docs/evidence/mcp-session.md`)
- [x] No secrets tracked
- [x] Live URL tested in a fresh headless profile (both fixtures, 0 errors, 0 outbound); a quick look in your own incognito window is still worth it
- [x] Video under 3 minutes (2:59), public on YouTube: https://youtu.be/MAJQzEHcpIs
- [x] README has the live link
- [x] README has the video link
- [ ] Devpost form submitted before Dec 4, 17:00 Bogotá
- [ ] Optional: Kiro IDE hook screenshots (`docs/evidence/hook-verification.md`); social post
