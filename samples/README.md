# Sample files for manual testing

Upload these files through each app's file pickers, or paste them in. They are different from the built-in seeded fixtures, which each app evaluates on load. Each one exercises the rule thresholds (cases just below and just above each limit) and includes a few broken lines, so the parse warnings appear.

The same files can be scored from a Kiro chat with the `specforge` MCP server, for example `specforge_evaluate_dataset` with `app: app-2-poltergeist-telemetry` and `filePath: samples/poltergeist-black-friday.jsonl`. The Haunt Scores, finding counts and skipped-row counts below are pinned by `packages/specforge-mcp-server/test/tools.test.ts`.

## App 1: Vampire Spend Slayer (`http://127.0.0.1:5173/`)
1. **Bank / card statement CSV:** choose `vampire-bank-statement.csv`.
2. **Seat / usage telemetry:** choose `vampire-seat-usage.json`.
3. Keep **Use seat/usage telemetry** checked and click **Hunt vampires**.

**Expected result:** 55 records, 4 rows skipped, **Haunt Score 86**, 5 Slay Cards, **total drain $386.75**.

| Card | Rule | Why |
| :--- | :--- | :--- |
| Canva Pro, $179.88 / year | zombie (20) | billed monthly, 0 active seats |
| Peloton App, $155.88 / year | zombie (20) | billed monthly, no login for 75 days |
| Disney+, $24.00 / year | fee creep (25) | $7.99 → $9.99 (+25%), no upgrade |
| Amazon Prime, $14.99 refund due | duplicate (25) | charged twice on Oct 12, 2 h 38 min apart |
| Dropbox Plus, $12.00 / year | fee creep (10) | $11.99 → $12.99 (+8%). One row says `DROPBOX PLUS`; vendor names are matched case-insensitively |

**Cases that must NOT fire:**

| Vendor | Why it doesn't fire |
| :--- | :--- |
| Hulu | +5% exactly; the rule needs more than 5% |
| GitHub | $4 → $21, but marked `Plan Upgrade = yes` |
| Uber One | charged twice 49 h apart; the duplicate window is 48 h |
| Duolingo Max | idle exactly 60 days; a zombie needs more than 60 |
| Adobe Express | 0 seats, but only one charge, so it's not recurring |
| Spotify Family | 4 active seats |

**Parser checks:**
- **Header aliases:** `Transaction ID`, `Posted Date`, `Merchant` and `Plan Upgrade` are recognised; the extra `Category` column is ignored.
- **Amount formats:** `"-$1,249.00"`, `(45.20)` and negative debits all parse.
- **Quoted fields:** a quoted merchant containing a comma parses correctly.

**Skipped rows:**
- Bank CSV line 3: date `27/11/2026` is ambiguous.
- Bank CSV line 24: amount `N/A`.
- Bank CSV line 37: empty merchant.
- Telemetry entry 8: `Notion` has no seat or login data.

## App 2: Poltergeist Telemetry (`http://127.0.0.1:5174/`)
1. Choose `poltergeist-black-friday.jsonl` (a Black Friday incident on 2026-11-27, 14:00–14:08 UTC).
2. Click **Load pasted events**, then **▶ Play** to watch the ECG, or **Skip to end**.

**Expected result:** 70 events, 3 lines skipped, **Haunt Score 90** (total weight 115), **SEV-1**, 5 anomalies.

| Started (UTC) | Anomaly | Detail |
| :--- | :--- | :--- |
| 14:02:00 | Heartbeat flatline (25) | `inventory-sync` silent for 2 min 30 s (expects 30 s) |
| 14:02:30 | Webhook retry storm (30) | `/webhooks/shopify` fails 7 times in a row (502/503/504/timeout) within 42 s, then recovers |
| 14:03:25 | Schema drift (20) | `payment.succeeded`: `amountCents` sent as a string (`"49.00"`) |
| 14:04:10 | Schema drift (20) | `payment.succeeded`: `currency` dropped (2 events, one finding per key) |
| 14:05:30 | Schema drift (20) | `payment.succeeded`: `customer` changed from object to `null` |

**Cases that must NOT fire:**

| Case | Why it doesn't fire |
| :--- | :--- |
| `/webhooks/twilio`, 4 failures then a success | a storm needs 5 failures |
| `/webhooks/twilio`, 5 failures spread over 72 s | the window is 60 s |
| `/webhooks/twilio`, 5× `429` | a 4xx is not a failure for this rule |
| `notification-worker` gap of exactly 3 min | a flatline needs more than 3 × 60 s |
| `refund.created` | only 3 events, below the 5-event baseline |
| `riskScore` in one payment | extra keys are ignored |
| `failed` payment | events with `status` other than `ok` are ignored |

**Parser checks:** lines `bf-0035` and `bf-0051` use the alias fields `timestamp`, `kind`, `url`, `code`, `service` and `intervalMs`, and both still parse.

**Skipped lines:**
- Line 37: truncated JSON.
- Line 44: unknown event type `deploy`.
- Line 59: heartbeat without a timestamp.

The **Download .md** button saves the post-mortem with the full SHA-256 chain. Loading the same file in a fresh tab gives the same audit hash.
