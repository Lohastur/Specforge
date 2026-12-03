# Hook evidence: Kiro CLI session, 2026-12-03 (UTC)

Captured while building App 2's rules (plan Task 5) in the same Kiro CLI session that created the v1 hooks. The hooks were picked up mid-session, without a restart.

## PostFileCreate → agent prompt (`auto-wire-rule.json`)
The hook fired once for each new rule file and injected its prompt with this event payload (session id omitted):

```json
{
  "hook_event_name": "PostFileCreate",
  "cwd": "/home/yellowcrown/Downloads/specforge-skeleton",
  "file_path": "/home/yellowcrown/Downloads/specforge-skeleton/apps/app-2-poltergeist-telemetry/src/rules/rule-retry-storm.ts"
}
```

| Rule file created | Test written in response |
| :--- | :--- |
| `src/rules/rule-retry-storm.ts` | `test/rules/rule-retry-storm.property.test.ts` |
| `src/rules/rule-heartbeat-flatline.ts` | `test/rules/rule-heartbeat-flatline.property.test.ts` |
| `src/rules/rule-schema-drift.ts` | `test/rules/rule-schema-drift.property.test.ts` |

Findings:
- The trigger ID `PostFileCreate` and the regex matcher `(^|/)apps/[^/]+/src/rules/rule-[^/]+\.ts$` work in Kiro CLI.
- `file_path` in the event is **absolute**. That is why the matcher starts with `(^|/)` instead of `^`.
- The hook did not fire for `test/arbitraries.ts` or the test files, so the matcher's scope is right.

## PostToolUse command hooks (`verify-on-write.json`, `sync-after-shell.json`)
`scripts/dev.mjs` appends one line per run to `.specforge/logs/invocations.log`. From 01:52:46 to 01:56:07 UTC:

| Command | Runs | Failed | Median duration |
| :--- | ---: | ---: | ---: |
| `verify` (after each `write`-category tool call) | 11 | 0 | 596 ms |
| `sync --quiet` (after each `shell` tool call) | 8 | 0 | 6 ms |

Findings:
- The `write` and `shell` category matchers both fire in Kiro CLI.
- `verify` ran the touched package's tests (App 2's suite, about 0.6 s), and a no-op `sync` costs about 6 ms.
- Neither hook needed agent credits.

Still to verify in Kiro IDE: steps 1–5 of `hook-verification.md`.
