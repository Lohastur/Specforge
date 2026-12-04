# Scaling review: can SpecForge host more than 3 apps?

Date: 2026-12-03. Machine: 16 cores, 31 GB RAM, Node 26.14, pnpm 12.25.1.

**Verdict:** yes. Nothing in the engine, workflow scripts, hooks or checks is tied to three apps: each one discovers apps from `apps/*`. Eight apps were served and verified at once with every check green. Costs grow linearly, and the first real limit is memory, about 130 MB per preview server.

## Measured: 8 apps at once
Apps 1–2 plus 6 apps scaffolded from the template (`app-4` … `app-9`, one accent each), then removed again. `pnpm-lock.yaml` came back unchanged.

| What | Result with 8 apps |
| :--- | :--- |
| Scaffold, per app | 1.0–4.9 ms |
| `dev.mjs sync`: install + 6 builds + 6 servers | 3.2 s. Ports 5173–5180 assigned in order, stable across restarts |
| Memory | 8 `vite preview` servers ≈ 1.05 GB (≈ 130 MB each) |
| `CI=true pnpm test` (core, ui, 8 apps, scripts) | 234 tests in 5.9 s |
| `verify` after a core change (core + ui + 8 apps) | 6.2 s, sequential, ~0.5 s per extra app |
| `pnpm smoke:browser` | all 8 pass, 10.5 s |
| `pnpm a11y` | all 8 pass, 17 s |
| `build-site --check` | landing page + 8 apps under sub-paths, 7 s |
| Engine time per fixture | 0.2–3.3 ms (budget 100 ms) |

## What already scales (no changes needed)
- **App discovery is automatic.** `dev.mjs`, `smoke:browser`, `a11y`, the contrast test, the dist test and `build-site` all list `apps/*`. A new app is picked up when it has `index.html` and a `build` script.
- **Ports.** The first free port from 5173 is assigned and remembered per app. Ports held by other apps are skipped.
- **Hooks.** The rule-test matcher is `apps/[^/]+/src/rules/rule-*.ts`, so it fires for every app. The `verify` command maps an edited path to its owner app plus dependents.
- **Rules.** Each app discovers its own rules with `import.meta.glob`, and the template's contract test checks every future rule.
- **Engine.** `skeleton-core` knows nothing about apps.

## Limits found, and what was done

| # | Limit | Status |
| :--- | :--- | :--- |
| 1 | **Style was one accent colour only.** Every scaffolded app had the same dark purple surfaces, and light themes were impossible. | **Fixed.** `scripts/lib/palette.mjs` derives the whole palette from accent, background and scheme, with WCAG AA guaranteed for 18 text pairs (property-tested over random colours). New flags: `--scheme`, `--background`, `--tagline`, `--emoji` |
| 2 | **Titles rejected accents** (`Señal`, `Vigilante Nocturno ñ`) | **Fixed.** Unicode letters are allowed; only `" < > & { } \` \ *` are refused |
| 3 | **Unknown monsters all got 👻** | **Fixed.** `--emoji`, a bigger emoji map, and a warning when falling back |
| 4 | **Two apps could share a number** (`app-4-a`, `app-4-b`) | **Fixed.** The scaffold warns, and `--next-number` prints the next free one |
| 5 | **Editing an app's `costume.css` did not re-run any contrast check** | **Fixed.** Generated apps ship `test/costume.test.ts`, which the write hook runs |
| 6 | Memory: ~130 MB per preview server | **Open, by design.** Use `pnpm apps:stop <app>` to pause apps you are not looking at. At 20+ apps, one shared static server would be the next step |
| 7 | `verify` after a core change runs every app's tests one after another | **Open.** ~0.5 s per app, fine up to dozens. Running them in parallel is a small change if needed |
| 8 | Scaffolded apps all have the same layout: JSONL input, score meter, findings list | **Open, by design.** Topic and style come from the prompt. A custom visual (a gauge, an ECG) is extra agent work beyond the 60 s path, as in apps 1 and 2 |
| 9 | The template only reads JSONL | **Open.** CSV sources need a parser like App 1's, or a conversion to JSONL first |
| 10 | The [PRD](prd.md) scopes the hackathon submission to apps 1–2 plus the live app-3 | **Unchanged.** More apps are a template capability, not a submission goal |

## Prompt-driven trial run
Following `docs/HOW-TO-NEW-APP.md` in Kiro CLI with a Spanish prompt ("La Lechuza Vigilante", impossible-travel logins, parchment style):
- **Result:** the app took **62 s** from the scaffold command to a verified rebuild, and it ran on a **light** palette.
- **Timeline:** scaffold 7.4 ms; served after 0.6 s; then the agent wrote the sample, the rule and the generated test; 12 tests passed.
- **Output:** Haunt Score 70 with 3 findings. The browser check and `pnpm a11y` passed with 0 errors and 0 outbound requests.
- **The time over 60 s:** it is the extra sample file, which the Banshee rehearsal (35 s) did not have to write.
- **Screenshot:** `docs/evidence/how-to-prompt-demo.png`. The trial app was deleted afterwards.
