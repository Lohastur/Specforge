# Real bugs found by fast-check

These come from property failures during development; none were invented for the write-up. Each entry gives the shrunk counterexample, the root cause and the fix.

## 1. Generated button text below WCAG AA for some accent colours
- **Property:** `scripts/test/scaffold-cookie.test.mjs`, "derives AA accent text and button text for any accent colour" (`{ numRuns: 500, seed: 20261031 }` over every `#rrggbb`).
- **Counterexample (shrunk):** `[189, 63, 196]` → accent `#bd3fc4`. `textOn()` picked the near-black `#0b0a10`, which reaches only **4.49:1** on it (AA needs 4.5:1).
- **Cause:** `textOn()` chose whichever of white and `#0b0a10` contrasted more. For mid-luminance colours both fall just short of 4.5:1, while pure black still reaches 4.67:1.
- **Fix:** keep the softer tones when one of them passes, otherwise fall back to pure white or black. One of the two always reaches at least 4.58:1 on any colour (`scripts/lib/contrast.mjs`). Without the property, a user picking a magenta accent for a new domain would have shipped unreadable buttons.
