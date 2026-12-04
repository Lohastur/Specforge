# MCP evidence: `specforge` server in Kiro CLI, 2026-12-04

Captured in the Kiro CLI session that built specs 05 and 06, with `.kiro/settings/mcp.json` from the repository.

## Configuration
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

`kiro-cli mcp status --name specforge` (Kiro CLI 3.8.1):
```text
Scope   : 🤖 default
Agent   : kiro_default
Command : node
Timeout : 120000 ms
Disabled: false
Env Vars: (none)
```

Findings:
- The relative path in `args` works: Kiro CLI starts the server from the workspace root.
- The three tool names pass Kiro's validation (`^[a-zA-Z][a-zA-Z0-9_]*$`, at most 64 characters with the server prefix). The session listed all three tools and the server instructions.
- The evaluate call below ran without an approval prompt because the tool is in `autoApprove`.

## Tool call from the agent
`specforge_evaluate_dataset` with `{ "app": "app-2-poltergeist-telemetry", "filePath": "samples/poltergeist-black-friday.jsonl" }` returned (findings shortened):

```json
{
  "app": "app-2-poltergeist-telemetry",
  "source": "file",
  "hauntScore": 90,
  "totalWeight": 115,
  "k": 50,
  "recordCount": 70,
  "parseWarningCount": 3,
  "rules": ["rule-heartbeat-flatline", "rule-retry-storm", "rule-schema-drift"],
  "findingCount": 5,
  "findingsDigest": "5b32be027db716cdb1ffc2e2a7782f3e6054641cae2ea9f33d34843b8c3ed773",
  "auditHash": "aa0a48f151c94d6948e41027cc1f0bed01aa56f3fef164d30c2f7ec5654c88d4",
  "logicalTime": 1,
  "engineMs": 3.23,
  "totalMs": 125.19,
  "truncated": false,
  "findings": [
    { "ruleId": "rule-heartbeat-flatline", "severityWeight": 25, "recordIds": ["bf-0017", "bf-0038"] },
    { "ruleId": "rule-retry-storm", "severityWeight": 30, "recordIds": ["bf-0021", "bf-0022", "bf-0024", "bf-0025", "bf-0026", "bf-0028", "bf-0029"] },
    { "ruleId": "rule-schema-drift", "severityWeight": 20, "recordIds": ["bf-0032"] },
    { "ruleId": "rule-schema-drift", "severityWeight": 20, "recordIds": ["bf-0046"] },
    { "ruleId": "rule-schema-drift", "severityWeight": 20, "recordIds": ["bf-0037", "bf-0039"] }
  ]
}
```

These are the expected values in `samples/README.md` (Haunt Score 90, total weight 115, 70 events, 3 lines skipped, 5 anomalies). Only derived findings come back; the raw events stay on disk.

## Parity with the browser
The seeded fixtures were evaluated by the MCP server and in a fresh headless Chromium tab of each production build (first evaluation on page load, ledger entry #0):

| App | Source | Haunt Score | Total weight | Findings digest | Audit hash |
| :--- | :--- | ---: | ---: | :--- | :--- |
| app-1-vampire-spend-slayer | MCP | 84 | 91 | `f7a6af5124…` | `fab161df95…6e76a1` |
| app-1-vampire-spend-slayer | browser | 84 | 91 | `f7a6af5124…c3d186` | `fab161df95…6e76a1` |
| app-2-poltergeist-telemetry | MCP | 85 | 95 | `a89c6d4bad…` | `6e0f765917…d1388e` |
| app-2-poltergeist-telemetry | browser | 85 | 95 | `a89c6d4bad…51a4b1` | `6e0f765917…d1388e` |

The same equality is pinned by tests: each app's `test/headless.test.ts` compares the headless entry with the page's own pipeline, and `packages/specforge-mcp-server/test/tools.test.ts` compares the tool's output with the headless entry.

## Not yet captured
- `specforge_scaffold_domain` driven by Kiro on a throwaway branch (spec 05 task 5.7). The tool is covered by tests that scaffold into a temporary folder.
