# Spec 05: SpecForge MCP Server (`packages/specforge-mcp-server`)

## 1. Purpose
Expose the skeleton to any MCP client (Kiro CLI, Kiro IDE) over stdio. From the terminal an agent can evaluate a dataset with a domain app's real rules, scaffold a new domain app, and verify an audit ledger. The server runs the same TypeScript modules the browser apps run, so a Haunt Score and hash printed in the terminal can be checked against the browser.

Depends on: spec 01 (engine), spec 04 (`scaffold-cookie.mjs`, `dev.mjs`), spec 06 REQ-VER-02 (`inspectLedgerChain`) and REQ-UX-01 (fixture evaluated on page load).

---

## 2. EARS Requirements
- **REQ-MCP-01 (Stdio server, no third-party packages):** The repository SHALL include `packages/specforge-mcp-server`, an MCP server over the stdio transport (newline-delimited JSON-RPC 2.0) implementing `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`, `resources/list` and `resources/read`. It SHALL use only Node built-ins, `@specforge/skeleton-core` and the `vite` version already in the workspace; the lockfile gains the new workspace importer and no new third-party package.
- **REQ-MCP-02 (Workspace config):** The repository SHALL ship `.kiro/settings/mcp.json` registering the server as `specforge`, so Kiro CLI and Kiro IDE load it with the workspace. `autoApprove` SHALL list only the read-only tools.
- **REQ-MCP-03 (Evaluate with the app's own code):** WHEN `specforge_evaluate_dataset` is called with an app slug and a dataset, the server SHALL load `apps/<slug>/src/headless.ts` through Vite `runnerImport` (so `import.meta.glob` discovery, parsers and workspace imports behave as in the browser build), parse the dataset, apply the app's evaluation window, evaluate with `createCounterClock(1)` and an empty ledger, and return `hauntScore`, `totalWeight`, `k`, `recordCount`, `findingCount`, `parseWarningCount`, `rules`, `findingsDigest`, `auditHash`, `logicalTime`, `engineMs` (engine only, like the browser's latency badge) and `totalMs` (including module loading). WHEN no dataset is given, it SHALL evaluate the app's seeded fixture.
- **REQ-MCP-04 (Browser parity):** WHEN the same input is evaluated by the MCP tool and by the browser app, `hauntScore`, `findings` and `findingsDigest` SHALL be identical. For the seeded fixture, the `auditHash` SHALL equal the hash of the evaluation a fresh tab runs on page load (spec 06 REQ-UX-01).
- **REQ-MCP-05 (Scaffold and serve):** WHEN `specforge_scaffold_domain` is called, the server SHALL call `scaffold()` from `scripts/scaffold-cookie.mjs` in process, so its exported `VALIDATORS` stay the single source of truth for slug, title, monster and colour. It SHALL then run `node scripts/dev.mjs sync --quiet` as a child process (`execFile`, `shell: false`), and return the created files, the served URL, the folder where the agent writes its rule, and the scaffold and sync times. MCP tool calls do not trigger the `PostToolUse` `shell` hook, so the tool runs the sync itself.
- **REQ-MCP-06 (Ledger verification):** WHEN `specforge_verify_ledger` is called with audit entries, the server SHALL return `valid`, `length`, `firstInvalidIndex` and `reason` from `inspectLedgerChain()`.
- **REQ-MCP-07 (Invariants resource):** The server SHALL expose `specforge://invariants` (`text/markdown`): the five engine invariants, the Haunt Score formula with `DEFAULT_K`, and `DEFAULT_SEED`, built from the constants exported by `@specforge/skeleton-core` so the text cannot drift from the code.
- **REQ-MCP-08 (Input validation):** IF an argument fails validation (unknown app or app without `headless.ts`; path outside the repository, inside `.git/` or `node_modules/`, not a regular file, or with an extension other than `.csv`, `.json`, `.jsonl`; file over 5 MB; inline content over 1 MB; both `filePath` and `content`; slug, title, monster or colour not matching its pattern; target app folder already exists), THEN the server SHALL return a tool result with `isError: true` and a one-line reason, without reading, writing or spawning anything.
- **REQ-MCP-09 (Derived output only):** The evaluate tool SHALL return findings, not raw records: at most 50 findings, each with `ruleId`, `monsterClass`, `severityWeight`, `explanation` and at most 10 `recordIds`, plus `truncated: true` when anything was cut.
- **REQ-MCP-10 (Clean stdout):** The server SHALL write only protocol messages to stdout. Its own logs and any `console.log` from loaded app modules SHALL go to stderr.
- **REQ-MCP-11 (Resilience):** IF a line is not valid JSON, names an unknown method or carries invalid params, THEN the server SHALL answer requests that have an `id` with JSON-RPC error `-32700`, `-32601` or `-32602` and keep running. A failing tool call SHALL produce an `isError` result and SHALL NOT end the process.

---

## 3. Design

### 3.1 Layout
```text
packages/specforge-mcp-server/
├── package.json        # "@specforge/mcp-server", private, MIT, "type": "module"
│                       # dependencies: @specforge/skeleton-core workspace:*, vite (same range as the root)
├── tsconfig.json       # noEmit, allowImportingTsExtensions, erasableSyntaxOnly
├── src/
│   ├── index.ts        # entry: stdin/stdout wiring; stdout is reserved for protocol lines, all other writes go to stderr
│   ├── protocol.ts     # line framing, JSON-RPC dispatch, error codes
│   ├── server.ts       # MCP methods (initialize, tools/*, resources/*), version negotiation, ToolError -> isError
│   ├── tools.ts        # tool definitions (name, description, inputSchema, annotations), handlers, invariants resource
│   ├── validate.ts     # pure argument and path validation
│   ├── loadApp.ts      # runnerImport of skeleton-core and apps/<slug>/src/headless.ts
│   ├── devSync.ts      # dev.mjs sync + status --json after a scaffold
│   └── invariants.ts   # specforge://invariants text
└── test/
    ├── protocol.test.ts
    ├── validate.property.test.ts
    ├── tools.test.ts
    └── stdio.e2e.test.ts
```
Node 26 runs the TypeScript sources directly with its built-in type stripping (`node packages/specforge-mcp-server/src/index.ts`). There is no build step and no `dist/` that can go stale between a rule change and a demo. The repository root is derived from `import.meta.url`, never from `process.cwd()`, because the Kiro docs do not state the working directory of stdio servers.

### 3.2 Decision: hand-written protocol instead of `@modelcontextprotocol/sdk`
| Option | For | Against |
| :--- | :--- | :--- |
| **Hand-written stdio JSON-RPC (chosen)** | No new packages; fits the zero-dependency design; ~200 lines, fully unit-tested; no install step the night before the deadline | We own protocol correctness (7 methods, version negotiation) |
| Official SDK 1.32.x | Reference implementation, handles protocol updates | Adds `zod` plus 16 runtime packages (`express`, `hono`, `cors`, `jose`, …) that a stdio server never uses; lockfile churn |

Version negotiation: answer `initialize` with the client's `protocolVersion` when it is one we support (`2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`), otherwise with the newest. Capabilities: `{ tools: {}, resources: {} }`. Tool results carry `content: [{ type: 'text', text: <pretty JSON> }]` and the same object in `structuredContent`.

Fallback: if task 5.1 shows Kiro CLI rejecting the handshake and the cause cannot be fixed within 30 minutes, switch `protocol.ts` to the SDK and keep the tool handlers unchanged.

### 3.3 Decision: load apps with Vite `runnerImport`
Rule modules use `import.meta.glob`, extensionless relative imports, and `@specforge/skeleton-ui`, whose entry exports TSX components. Plain Node cannot load that graph. `runnerImport` from the workspace's Vite (8.4.1) applies the same transforms as the app build.

Spike (2026-12-03, before this spec): loading the app-1 and app-2 registries and parsers and evaluating app-1's seeded fixture took **194 ms** in total. The result was Haunt Score 84 with 5 findings from the 3 discovered rules.

Modules are loaded fresh on every call. A rule the agent wrote seconds earlier (the live app-3 demo) is therefore picked up without restarting the server.

### 3.4 Headless entry contract (`apps/<slug>/src/headless.ts`)
The types live in `@specforge/skeleton-ui` (`src/headless.ts`, exported as `HeadlessApp` and `HeadlessDataset`):
```ts
import type { AnomalyRule, NormalizedRecord } from '@specforge/skeleton-core';
import type { ParseWarning } from '@specforge/skeleton-ui';

export interface HeadlessDataset {
  readonly primary: string;            // CSV or JSONL text
  readonly secondary?: string;         // app-1 only: seat/usage telemetry
}

export interface HeadlessApp {
  readonly slug: string;
  readonly rules: readonly AnomalyRule[];
  parse(dataset: HeadlessDataset): { readonly records: readonly NormalizedRecord[]; readonly warnings: readonly ParseWarning[] };
  /** Records the engine sees, e.g. app-2's last-500 window. Identity when absent. */
  window?(records: readonly NormalizedRecord[]): readonly NormalizedRecord[];
  /** The seeded fixture the page evaluates on load (spec 06 REQ-UX-01). */
  fixture(): HeadlessDataset;
}

export const app: HeadlessApp;
```
- The file only composes functions the UI already uses: `discoverDomainRules()`, `parseSpendInput()`, `createSpendFixture()` (app-1); `parseTelemetryJsonl()`, `windowAt()`, `createTelemetryFixture()` (app-2). It contains no domain logic of its own.
- The template gets `powers/specforge-power/templates/domain-app/src/headless.ts`, using `parseEventJsonl` and `./fixtures/sample.jsonl?raw` exactly as the template `App.tsx` does. Every scaffolded app, including the live app-3, can be evaluated over MCP with no extra work.
- An app without `headless.ts` is reported as unavailable, and the error lists the apps that can be evaluated.

### 3.5 Tools and resource
| Name | Arguments | Returns | Annotations |
| :--- | :--- | :--- | :--- |
| `specforge_evaluate_dataset` | `app` (`^app-[0-9]+-[a-z0-9]+(-[a-z0-9]+)*$`); optional: `filePath` or `content`, `secondaryFilePath` or `secondaryContent`. No dataset means the seeded fixture | REQ-MCP-03 fields + `findings[]` (REQ-MCP-09) + `source` (`fixture`, `file`, `content`) | `readOnlyHint: true` |
| `specforge_scaffold_domain` | `slug`, `title`, `monsterClass`, `accentColor` (patterns from `VALIDATORS` in `scaffold-cookie.mjs`: `monsterClass` is `^[a-z]{2,20}$`); optional `tagline`, `emoji`, `scheme` (`dark`, `light`), `background` (hex), `fixturePath` (validated like `filePath`, up to 1 MB). Any other key is rejected | `app`, `dir`, `files`, `ruleDir`, `url`, `served`, `timings: { scaffoldMs, syncMs }`, `warnings`, `next[]` | `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: false` |
| `specforge_verify_ledger` | `entries`: `AuditEntry[]` (1–10,000 items, each field type-checked) | `valid`, `length`, `firstInvalidIndex`, `reason` | `readOnlyHint: true` |
| `specforge://invariants` (resource) | none | Markdown text | |

Kiro rejects tool names that are longer than 64 characters including the server prefix or that do not match `^[a-zA-Z][a-zA-Z0-9_]*$`. Rejected tools are dropped from the session. The names above are 23–26 characters long and match the pattern. Descriptions are one or two sentences and name the example slug `app-1-vampire-spend-slayer`.

### 3.6 Security
- **Paths:** each path is resolved against the repository root, then passed through `realpath`, so a symlink cannot escape. The result must stay under the root, outside `.git/` and `node_modules/`, and be a regular file with an allowed extension and size.
- **Processes:** the only child process is `dev.mjs` (`sync`, then `status --json`), started with `execFile` and `shell: false`. Sync gets 180 s, status 30 s, and output is capped at 1 MB. `scaffold()` runs in process and receives only whitelisted keys, so `appsDir` and `template` cannot be set by a caller.
- **Approval:** `autoApprove` lists `specforge_evaluate_dataset` and `specforge_verify_ledger`. `specforge_scaffold_domain` writes under `apps/` and runs `pnpm install`, so Kiro asks before running it (one key press in a demo). The presenter may add it locally for a recording without committing that change.
- **Network:** the server opens no sockets.

### 3.7 `.kiro/settings/mcp.json`
```json
{
  "mcpServers": {
    "specforge": {
      "command": "node",
      "args": ["packages/specforge-mcp-server/src/index.ts"],
      "disabled": false,
      "autoApprove": ["specforge_evaluate_dataset", "specforge_verify_ledger"]
    }
  }
}
```
The Kiro docs do not say how relative `args` are resolved. Task 5.1 checks that Kiro CLI starts the server from the workspace root. If it does not, the presenter puts an absolute path in their user-level `~/.kiro/settings/mcp.json` and does not commit it.

### 3.8 Interplay with hooks and the dev workflow
- Hooks fire on the agent's `shell` and `write` tool uses, not on MCP tool calls. `specforge_scaffold_domain` therefore runs `dev.mjs sync` itself. `dev.mjs` waits for its lock, so a concurrent hook run and the tool's sync do not collide.
- The agent still writes `src/rules/rule-*.ts` with its write tool, so `auto-wire-rule` (PostFileCreate) and `verify-on-write` (PostToolUse `write`) fire exactly as in the 35 s rehearsal (`docs/evidence/app-3-rehearsal.md`).
- The server never starts or stops Vite itself (steering 03). Serving goes through `dev.mjs`.

### 3.9 Out of scope
- **Bundling the server in `powers/specforge-power/mcp.json`:** powers are installed globally (`~/.kiro/powers/`), while this server needs the repository's `apps/`. Bundling would require publishing the server as a package.
- **HTTP/SSE transport, authentication, and evaluating datasets outside the repository.**

---

## 4. Correctness Properties and Tests (`fast-check`, `{ numRuns: 500, seed: 20261031 }`)
1. **Path containment (property):** a generated path built from `..`, absolute prefixes, `.git`, `node_modules`, symlinks to `/tmp` and allowed or forbidden extensions is accepted only if its `realpath` lies under the root and passes every rule in REQ-MCP-08.
2. **Pattern validation (property):** generated slugs are accepted iff they match `APP_SLUG`, which a test keeps equal to `VALIDATORS.slug` in `scaffold-cookie.mjs`. For scaffold calls with any one argument made invalid, the result is `isError`, `syncApp` is never called and no folder is created.
3. **Parity (example, per app):** `headless.app` + `evaluate(createCounterClock(1))` on the fixture is `deepStrictEqual` to the UI pipeline (`timedEvaluate` for app-1 and the template, `createReplay().load().toEnd()` for app-2), including `auditEntry.hash`.
4. **Known samples (example):** `samples/vampire-bank-statement.csv` + `samples/vampire-seat-usage.json` give Haunt Score **86** with 5 findings and 4 parse warnings. `samples/poltergeist-black-friday.jsonl` gives Haunt Score **90**, total weight 115, 70 records, 3 parse warnings and 5 findings. Expected values come from `samples/README.md`.
5. **Ledger tool:** for a ledger produced by `evaluate`, the result is `valid: true`. After changing `hauntScore` of entry *i*, the result is `firstInvalidIndex: i` with `reason: 'hash'`.
6. **Protocol:** malformed lines get `-32700` and the next request is still answered; notifications get no response; an unknown method gets `-32601`; `initialize` negotiates the version as in §3.2.
7. **Stdio end to end:** the test spawns the real process, sends `initialize` and `tools/list` (3 tools) and a bad line, then calls evaluate on app-1's fixture. Every stdout line must be one protocol reply, and the evaluation returns a 64-hex `auditHash` in under 2 s. Equality with the headless hash is covered by `tools.test.ts`.
8. **Performance:** evaluating either sample, including module loading, finishes in under 2 s.

---

## 5. Wave 5A Tasks
- [x] **5.1 Handshake gate:** `protocol.ts`, `server.ts`, `index.ts` and `.kiro/settings/mcp.json` (created by the user; the agent's permission scope denies writes to it).
  - `kiro-cli mcp status --name specforge` finds the server; a Kiro CLI chat lists the 3 tools and called `specforge_evaluate_dataset` on `samples/poltergeist-black-friday.jsonl`: Haunt Score 90, total weight 115, 5 findings, engine 3.23 ms, 125 ms including module loading.
  - Relative `args` work: Kiro CLI starts the server from the workspace root. The §3.2 fallback was not needed.
- [x] **5.2 `inspectLedgerChain` in skeleton-core** (spec 06 task 6.1). It is a shared prerequisite and is done once.
- [x] **5.3 Headless entries:** `src/headless.ts` for app-1, app-2 and the template, with parity tests (property 3). The contract types are in `@specforge/skeleton-ui`.
  - Acceptance met: the template's `test/headless.test.ts` runs in `pnpm smoke:template` (7 generated tests green, lockfile unchanged).
- [x] **5.4 `validate.ts`** with properties 1 and 2.
- [x] **5.5 Tools and resource:** evaluate, verify, scaffold (+ sync) and `specforge://invariants`, with tests 4 and 5 and scaffold into a temporary apps folder.
- [x] **5.6 Stdio e2e and CI wiring:** test 7 added. The package's `test` and `typecheck` scripts run in `CI=true pnpm test` and `pnpm typecheck` (49 tests in the package; `CI=true pnpm test` green with 160 package tests plus 135 in the scripts suite).
- [ ] **5.7 Live check in Kiro CLI:**
  - Evaluate app-1's fixture and compare `auditHash` with the hash in a fresh browser tab (ledger drawer, entry #0).
  - On a throwaway branch: scaffold app-3 through the tool, let the agent write the rule, and evaluate the app-3 fixture over MCP.
  - Delete the rehearsal app afterwards (the user confirms the deletion).
- [x] **5.8 Docs and evidence:** MCP sections in `KIRO_USAGE.md` and `README.md` ("Use it from Kiro CLI"), the real tool call and the browser parity table in `docs/evidence/mcp-session.md`. REQ-MCP-01..11 are covered by the tests listed in §4.
