---
name: scaffold-domain
description: Scaffold a new SpecForge domain app (a new monster) in under 60 seconds. A zero-credit Node cookiecutter generates the Vite/React shell, then you write exactly one anomaly rule and let the workspace hooks test, build and serve it. Use when asked for a new domain, a third app, app-3, Banshee CI flakiness, or a new anomaly detector on the skeleton.
---

# Scaffold a domain app

Target: from prompt to a verified, running app in under 60 s. The only thing you write is the rule. Everything else is generated or automated.

## Step 1: Pick the four values
| Value | Rule | Banshee example |
| :--- | :--- | :--- |
| slug | `app-<n>-<words>`, lowercase, next free number in `apps/` | `app-3-banshee-ci-flakiness` |
| title | letters, digits, spaces, `.` `_` `-` (max 60) | `Banshee CI Flakiness` |
| monster | one lowercase word | `banshee` |
| accent | `#rrggbb` | `#A855F7` |

If the user gave no values, use the defaults in `powers/specforge-power/cookiecutter.json` (they are the Banshee example).

## Step 2: Generate the shell (0 credits, under 50 ms)
Run exactly one shell command from the repo root:

```bash
node scripts/scaffold-cookie.mjs --slug app-3-banshee-ci-flakiness --title "Banshee CI Flakiness" --monster banshee --accent "#A855F7" \
  --fixture powers/specforge-power/skills/scaffold-domain/references/banshee-ci-runs.jsonl
```

- `--fixture` is optional. It replaces the generic sample with domain data (JSONL, one event per line with `id`, `ts`, `type`).
- The command prints JSON with `elapsedMs`. Report that number.
- It refuses to overwrite an existing app. Pick another slug rather than deleting anything.

The PostToolUse(shell) hook now runs `node scripts/dev.mjs sync`, which installs the new package, builds it and serves it. Do not run `pnpm install`, `vite` or `vite preview` yourself.

## Step 3: Write exactly one rule
Create `apps/<slug>/src/rules/rule-<name>.ts` following `references/rule-contract.md`:
- Export `const rule: AnomalyRule` with `id` equal to the file name without `.ts`.
- Read only the payload fields your sample uses. Skip records with a wrong `source` or a malformed payload; never throw on them.
- Use integer weights and explain every finding in one plain-English sentence with the evidence ids.

For the Banshee example, implement the `rule-flaky-retry` semantics in the reference.

## Step 4: Let the hooks verify
- PostFileCreate fires on the new rule file and asks you to write `apps/<slug>/test/rules/rule-<name>.property.test.ts`. Write it, reusing `apps/<slug>/test/arbitraries.ts`.
- PostToolUse(write) runs the app's tests: your property test plus the template's `test/rules.contract.test.ts`, which checks integer weights, order invariance and determinism for every rule. Then it rebuilds the app.
- If a test fails, fix the rule (or a wrong test) and save again. Do not weaken properties.

## Step 5: Report
Run `node scripts/dev.mjs status` and reply with:
- the app URL (for example `http://127.0.0.1:5175/`), and the instruction to click **Load sample**
- the scaffold `elapsedMs`, the test summary from the hook, and the findings the sample produces (for Banshee: the flaky jobs)
- the end-to-end time if the user is timing the demo
