# Hook verification protocol (Kiro IDE and Kiro CLI V3)

Hooks load at session start, so open a **new** session in each environment. Record the result of every step in the table at the end and save screenshots next to this file (`docs/evidence/<env>-<step>.png`).

## 1. Hooks are listed
- **CLI V3:** run `/hooks`. Expect four entries: *Bootstrap and serve all apps*, *Generate property test for new rule*, *Test and rebuild after file writes*, *Sync apps after shell commands*.
- **IDE:** open the Agent Hooks section of the Kiro panel and confirm the same four.
- If *Generate property test for new rule* is missing or flagged invalid, the File Create trigger ID differs in that build. In the IDE, click **+ → Ask Kiro to create a hook**, ask for "a hook that runs when a file matching `apps/*/src/rules/rule-*.ts` is created", and copy the `trigger` value it writes into `.kiro/hooks/auto-wire-rule.json`.

## 2. SessionStart prints URLs
The first agent reply in a new session should show the status table from `node scripts/dev.mjs bootstrap` (for example `app-1-vampire-spend-slayer  fresh  http://127.0.0.1:5173/`). Open the URL.

## 3. Shell hook is a silent no-op
Ask the agent: *"Run `git status`."* No hook output should appear (sync prints nothing when nothing changed). `.specforge/logs/` timestamps stay unchanged.

## 4. Rule file → generated test → tests run
Ask the agent:

> Create `apps/app-1-vampire-spend-slayer/src/rules/rule-zz-probe.ts` exporting `rule` with id `rule-zz-probe`, monsterClass `vampire`, that emits one finding of weight 1 for every `bank_csv` record whose `payload.amountCents` is exactly 1300.

Expect, in order:
1. The *Generate property test* hook fires and the agent writes `apps/app-1-vampire-spend-slayer/test/rules/rule-zz-probe.property.test.ts`.
2. The *Test and rebuild* hook reports `Tests: ✓ app-1-vampire-spend-slayer (…)` and rebuilds app-1.
3. After a refresh, app-1 lists **Auto-discovered rules (4)**.

Then ask the agent to delete both probe files (the write hook rebuilds app-1 back to 3 rules).

## 5. Does File Create fire for shell-created files?
Ask the agent: *"Run `touch apps/app-1-vampire-spend-slayer/src/rules/rule-zz-touch.ts`"*, wait, then delete it. Note whether the test-generation hook fired. The workflow does not depend on it (the shell hook covers new apps), but the answer goes in `KIRO_USAGE.md`.

## Results

| Step | Kiro IDE (version: ____) | Kiro CLI V3 (version: ____) |
| :--- | :--- | :--- |
| 1. Four hooks listed | | |
| 2. SessionStart table | | |
| 3. Shell hook silent | | |
| 4. Probe test generated + run | | |
| 5. File Create on `touch` | | |

## Kiro IDE 1.6.32 observations (2026-12-04, from the IDE's own log)
Source: `~/.config/Kiro/logs/<session>/window1/exthost/kiro.kiroAgent/Kiro Logs.log`.

| Check | Result |
| :--- | :--- |
| Hook files parsed | `hooks.reload.loaded {"read":4,"registered":4}`. All four v1 files are accepted, including the `PostFileCreate` trigger |
| Enable toggles | `fs.setHookEnabledWrite.ok` (×2). The IDE writes `"enabled": true` into the file and drops the trailing newline. `scripts/test/hooks.test.mjs` still passes |
| Execution | `hooks.v2.executionDisabledUntrustedWorkspace` at session start. The folder was opened in Restricted Mode, where hooks do not run ([kiro.dev](https://kiro.dev/docs/extensions/vscode/setup/)). Trust was granted later in the session, but hooks load at session start, so none ran: 14 shell commands from the IDE chat produced 0 `dev.mjs` runs from the IDE (`.specforge/logs/invocations.log`) |

**To run the protocol above in the IDE:**
1. Trust the folder.
2. Open a **new** chat session, because hooks load at session start.
3. Walk steps 1–5 and fill in the table above.

**PATH caveat.** Hooks inherit the editor's environment. An IDE launched from the desktop menu may not see mise/nvm paths, so `pnpm` is missing. In that case `dev.mjs` now says so explicitly instead of reporting failed tests. Fix: start the IDE from a terminal with `kiro .`.

