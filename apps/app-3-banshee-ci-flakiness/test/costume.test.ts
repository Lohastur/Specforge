import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PALETTE_TOKENS, checkPalette } from '../../../scripts/lib/palette.mjs';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

/** Custom properties declared in `:root { … }` blocks. */
function rootTokens(css: string): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const block of css.matchAll(/:root\s*\{([^}]*)\}/g)) {
    for (const m of (block[1] ?? '').matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) tokens[m[1]!] = m[2]!.trim().toLowerCase();
  }
  return tokens;
}

/**
 * The costume is free to change (e.g. restyled from a prompt), but it must keep
 * WCAG AA (4.5:1) for every text/background pair the shared UI renders. The
 * write hook runs this whenever src/costume.css is edited.
 */
describe('costume (REQ-A11Y-02)', () => {
  const tokens = { ...rootTokens(read('../../../packages/skeleton-ui/src/theme.css')), ...rootTokens(read('../src/costume.css')) };

  it('defines every palette token as a #rrggbb colour', () => {
    for (const name of PALETTE_TOKENS) expect(tokens[name], name).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('every text pair reaches 4.5:1', () => {
    expect(checkPalette(tokens)).toEqual([]);
  });
});
