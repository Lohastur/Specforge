---
name: scaffold-domain
description: Create a new SpecForge domain app (a new monster) from a free-form prompt that describes its topic and visual style, in about a minute. A zero-credit Node cookiecutter generates the Vite/React shell and an accessible palette; you write the sample data and exactly one anomaly rule, and the workspace hooks test, build and serve it. Use when asked for a new app, a new domain, a third or Nth app, a new anomaly detector, or "an app that detects X with style Y", in any language.
---

# Create a domain app from a prompt

The user describes the app in their own words (any language). You turn that brief into concrete values, generate the shell with one command, then write two files: the sample data and the rule. Hooks do everything else.

Target: under 60 s from prompt to a verified, running app. The detailed guide for humans is `docs/HOW-TO-NEW-APP.md`.

## Step 1: Read the brief and fill in the values
Extract the values in the table. When the prompt is silent, use the defaults. Ask the user a question only when the **topic** (what data, what anomaly) is missing; style can always be defaulted.

| Value | How to choose it | Rule |
| :--- | :--- | :--- |
| topic | what events come in, and what pattern is the anomaly | required; ask if missing |
| monster | a creature that fits the topic (`kraken` for deep queues, `owl` for night logins) | one lowercase English word |
| title | the app's name, in the user's language | ≤ 60 chars; accents OK; no `" < > & { } \` \\ *` |
| tagline | one sentence saying what it finds | ≤ 140 chars; same characters forbidden |
| slug | `app-<n>-<words>`; get `<n>` from `node scripts/scaffold-cookie.mjs --next-number` | lowercase ASCII, e.g. `app-4-lechuza-logins` |
| emoji | the monster's emoji | optional; `--emoji` |
| accent | the signature colour of the style (see palette words below) | `#rrggbb`, required |
| background / scheme | light vs dark and the page colour, from the mood | optional; scheme is inferred from the background |

Palette words to start from (adapt freely):

| Words in the prompt | scheme | background | accent |
| :--- | :--- | :--- | :--- |
| gothic, blood, vampire | dark | `#0B090C` | `#E11D48` |
| neon, cyberpunk, synthwave | dark | `#0A0A14` | `#22D3EE` or `#F0ABFC` |
| CRT, terminal, matrix, phosphor | dark | `#060D0A` | `#4ADE80` |
| deep sea, abyss, kraken | dark | `#04121A` | `#2DD4BF` |
| forest, swamp, witch | dark | `#0B140D` | `#84CC16` |
| parchment, old book, sepia, antique | light | `#F4ECD8` | `#C2A14D` |
| paper, minimal, clean, corporate | light | `#FAFAF7` | `#2563EB` |
| pastel, cute, candy | light | `#FDF4F8` | `#EC4899` |
| autumn, pumpkin, harvest | dark | `#140C06` | `#F97316` |

You never pick text, surface, border or alert colours. `scripts/lib/palette.mjs` derives them and guarantees WCAG AA (4.5:1) for every text pair.

## Step 2: Generate the shell (0 credits, a few ms)
Run exactly one shell command from the repo root:

```bash
node scripts/scaffold-cookie.mjs --slug app-4-lechuza-logins --title "La Lechuza Vigilante" --monster owl \
  --tagline "Detecta inicios de sesión imposibles antes de que sea tarde." \
  --accent "#C2A14D" --background "#F4ECD8" --emoji "🦉"
```

- **Output:** JSON with `elapsedMs`, the derived `palette` and `warnings`. Read the warnings; for example, a reused app number or a background that had to be darkened or lightened for contrast.
- **Overwrites:** it refuses to overwrite an existing app.
- **What happens next:** the PostToolUse(shell) hook installs, builds and serves the generic shell on the next free port.
- **Hands off the servers:** do not run `pnpm install`, `vite` or `vite preview` yourself.
- **MCP alternative:** if the `specforge` MCP server is connected, `specforge_scaffold_domain` (slug, title, monsterClass, accentColor, optional tagline, emoji, scheme, background, fixturePath) runs the same script and then installs, builds and serves the app itself. Use one path, not both.

## Step 3: Write the sample data
Overwrite `apps/<slug>/src/fixtures/sample.jsonl` with 15–40 events for the topic. Write one JSON object per line, each with `id`, `ts` (ISO 8601 UTC) and `type`; every other field reaches the rule unchanged as `payload`. Plant:
- 2 or 3 clear anomalies the rule must find;
- at least 2 near-misses just below each threshold, which must NOT fire;
- normal background events.

Keep it realistic and deterministic: no random values, and timestamps in order.

## Step 4: Write exactly one rule
Create `apps/<slug>/src/rules/rule-<name>.ts` following `references/rule-contract.md`:
- **Shape:** export `const rule: AnomalyRule`, with `id` equal to the file name and `monsterClass` equal to the monster.
- **Defensive:** read only the payload fields your sample uses. Skip a record with the wrong `type` or a malformed field; never throw.
- **Integer weights.**
- **Explainable:** one plain-English (or the user's language) sentence per finding, with ISO UTC times and the evidence ids.

## Step 5: Let the hooks verify
- **PostFileCreate** fires on the rule file and asks you for `apps/<slug>/test/rules/rule-<name>.property.test.ts`. Write it; reuse `apps/<slug>/test/arbitraries.ts`, which builds records from your sample.
- **PostToolUse(write)** runs the app's tests, then rebuilds:
  - your property test;
  - `rules.contract.test.ts`, which checks integer weights, order invariance and determinism for every rule;
  - `costume.test.ts`, which checks AA contrast;
  - `headless.test.ts`, which checks that `src/headless.ts` (used by the MCP server) scores the sample exactly like the page.
- **If a test fails,** fix the rule or a wrong test and save again. Do not weaken properties.

## Step 6 (only if asked): adjust the style
- **Palette:** to restyle later, regenerate the palette and replace `src/costume.css`:
  `node scripts/lib/palette.mjs --accent "#…" [--background "#…"] [--scheme light] --title "<title>"`.
  Editing single tokens by hand is fine too; `costume.test.ts` re-checks contrast on save.
- **Layout and CSS:** layout or decoration changes go in `src/app.css`, using `var(--…)` tokens only.
- **Motion:** any animation must go through `createFlashLimiter()` and respect `usePrefersReducedMotion()` (steering `01-costume-a11y.md`).

## Step 7: Report
Run `node scripts/dev.mjs status` and reply with:
- the URL (the page evaluates the sample on load; **Load sample** re-runs it);
- `elapsedMs`, the palette (scheme, background, accent) and any warnings;
- the test summary from the hook, and the findings the sample produces (count, total weight, Haunt Score). With the MCP server connected, take them from `specforge_evaluate_dataset` on the new slug;
- what you assumed where the prompt was silent.
