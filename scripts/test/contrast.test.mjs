import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HEX_COLOR, contrastRatio } from '../lib/contrast.mjs';
import { PALETTE_TOKENS, TEXT_PAIRS, checkPalette, derivePalette, resolveToken, schemeOf } from '../lib/palette.mjs';
import { ROOT, listWorkspacePackages } from '../lib/workspace.mjs';
import { DEFAULT_TEMPLATE, buildTokens, readDefaults } from '../scaffold-cookie.mjs';

const FC_PARAMS = { numRuns: 500, seed: 20261031 };

/** Custom properties declared in `:root { … }` blocks. */
function rootTokens(css) {
  const tokens = {};
  for (const block of css.matchAll(/:root\s*\{([^}]*)\}/g)) {
    for (const m of block[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) tokens[m[1]] = m[2].trim().toLowerCase();
  }
  return tokens;
}

const theme = rootTokens(readFileSync(join(ROOT, 'packages', 'skeleton-ui', 'src', 'theme.css'), 'utf8'));
const costumes = listWorkspacePackages(ROOT)
  .filter((p) => p.kind === 'app' && existsSync(join(p.dir, 'src', 'costume.css')))
  .map((p) => [p.name, { ...theme, ...rootTokens(readFileSync(join(p.dir, 'src', 'costume.css'), 'utf8')) }]);

// The template's costume as the scaffold would generate it with the default (Banshee) values.
const templateTokens = buildTokens(readDefaults());
const templateCss = readFileSync(join(DEFAULT_TEMPLATE, 'src', 'costume.css'), 'utf8').replace(/__COOKIE_[A-Z_]+__/g, (t) => templateTokens[t]);
costumes.push(['template (Banshee defaults)', { ...theme, ...rootTokens(templateCss) }]);

describe('colour contrast (WCAG AA 4.5:1)', () => {
  it('covers the shared theme and every costume', () => {
    expect(costumes.map(([name]) => name)).toEqual(expect.arrayContaining(['app-1-vampire-spend-slayer', 'app-2-poltergeist-telemetry', 'template (Banshee defaults)']));
  });

  for (const [name, tokens] of [['skeleton-ui theme', theme], ...costumes]) {
    it(`${name}: every token is a #rrggbb colour`, () => {
      for (const t of PALETTE_TOKENS) expect(tokens[t], t).toMatch(HEX_COLOR);
    });

    it.each(TEXT_PAIRS)(`${name}: %s on %s (%s)`, (fg, bg) => {
      const ratio = contrastRatio(resolveToken(tokens, fg), resolveToken(tokens, bg));
      expect(Number(ratio.toFixed(2)), `${resolveToken(tokens, fg)} on ${resolveToken(tokens, bg)}`).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('derivePalette (prompt-driven costumes)', () => {
  const hex = fc.tuple(fc.nat(255), fc.nat(255), fc.nat(255)).map((rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`);

  it('any accent, background and scheme yields a complete palette with every text pair at AA', () => {
    fc.assert(
      fc.property(hex, fc.option(hex, { nil: undefined }), fc.option(fc.constantFrom('dark', 'light'), { nil: undefined }), (accent, background, scheme) => {
        if (background && scheme && schemeOf(background) !== scheme) {
          expect(() => derivePalette({ accent, background, scheme })).toThrow(RangeError);
          return;
        }
        const { tokens, scheme: chosen } = derivePalette({ accent, background, scheme });
        for (const t of PALETTE_TOKENS) expect(tokens[t], t).toMatch(HEX_COLOR);
        expect(checkPalette(tokens)).toEqual([]);
        expect(tokens['--accent-primary']).toBe(accent);
        if (scheme) expect(chosen).toBe(scheme);
        if (background) expect(chosen).toBe(schemeOf(background));
      }),
      FC_PARAMS,
    );
  });

  it('keeps the requested background unless it is too close to mid-grey', () => {
    expect(derivePalette({ accent: '#4ade80', background: '#f4ecd8' })).toMatchObject({ scheme: 'light', adjustedBackground: null });
    expect(derivePalette({ accent: '#e11d48', background: '#0b090c' }).tokens['--bg-canvas']).toBe('#0b090c');
    const grey = derivePalette({ accent: '#777777', background: '#808080' });
    expect(grey.adjustedBackground).not.toBeNull();
    expect(checkPalette(grey.tokens)).toEqual([]);
  });
});
