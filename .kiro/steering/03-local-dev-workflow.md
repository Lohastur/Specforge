---
inclusion: always
---
# Local-First Dev Workflow

All apps are built and served locally by `scripts/dev.mjs`, driven by the hooks in `.kiro/hooks/`. Nothing depends on a hosted service.

## What runs automatically
| Hook | Trigger | Command | Effect |
| :--- | :--- | :--- | :--- |
| `session-bootstrap.json` | SessionStart | `node scripts/dev.mjs bootstrap` | install if needed, build, serve, print URLs |
| `verify-on-write.json` | PostToolUse `write` | `node scripts/dev.mjs verify` | test touched packages + dependents, then rebuild |
| `sync-after-shell.json` | PostToolUse `shell` | `node scripts/dev.mjs sync --quiet` | pick up new or changed apps (e.g. after scaffolding) |
| `auto-wire-rule.json` | PostFileCreate `apps/*/src/rules/rule-*.ts` | agent prompt | write the rule's property test |

## Rules for the agent
- Never start, restart or kill Vite yourself (`vite`, `vite preview`, `pnpm dev`). The hooks do it. To see URLs and freshness run `node scripts/dev.mjs status`.
- Each app is served with `vite preview` of its production build on the first free port from 5173 and keeps that port. After a rebuild the user refreshes the page.
- To pause an app: `node scripts/dev.mjs stop <app>`; to serve it again: `node scripts/dev.mjs start <app>`.
- A new app is picked up when it has `index.html` and a `build` script. Create apps with `node scripts/scaffold-cookie.mjs` (the `scaffold-domain` skill), not by hand.
- If a hook reports a failing test, fix the cause before moving on; the rebuild is skipped until tests pass.
- State and logs live in `.specforge/` (`servers.json`, `state.json`, `logs/*.log`; `logs/invocations.log` has one line per hook run). Read the logs to debug a failed build or server; do not commit them.
- Run the full suite with `CI=true pnpm test`; typecheck with `pnpm typecheck`.
