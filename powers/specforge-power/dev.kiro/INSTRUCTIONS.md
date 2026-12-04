# SpecForge Power

This power turns the SpecForge Chaos Skeleton into a template: it adds a new domain app (a new "monster") to the monorepo without spending credits on boilerplate.

## What it covers
- `scaffold-domain` skill: generates `apps/<slug>/` from `templates/domain-app/` with `node scripts/scaffold-cookie.mjs` (Node, zero dependencies, under 50 ms). The shell already has the privacy banner, the verification bar (latency, seed, Shuffle & re-check), the Haunt Score meter with its formula, the findings list, the rule registry, the audit ledger with Simulate tamper, and `src/headless.ts` so the `specforge` MCP server can evaluate it. It evaluates its sample on load.
- The rule contract every domain rule must follow (`skills/scaffold-domain/references/rule-contract.md`).
- A worked example, `app-3-banshee-ci-flakiness` with `rule-flaky-retry.ts`, and its sample data (`references/banshee-ci-runs.jsonl`).

## How it fits the repo
- The engine is `@specforge/skeleton-core`: pure, synchronous, deterministic. Rules never use the network, `Date.now()` or `Math.random()`.
- Rules are auto-discovered with `import.meta.glob('./rule-*.ts')`. Never edit `registry.ts` or add barrel files.
- Workspace hooks do the rest. After the scaffold command, the shell hook installs, builds and serves the app on the next free port. A new `src/rules/rule-*.ts` triggers the property-test hook. Every write runs the tests and rebuilds.
- The repository's `specforge` MCP server (`.kiro/settings/mcp.json`) offers the same scaffold as `specforge_scaffold_domain`, plus `specforge_evaluate_dataset` to score the new app's sample from the chat.

## Where to start
Ask for a new domain app ("scaffold a domain for flaky CI jobs") and follow the `scaffold-domain` skill.
