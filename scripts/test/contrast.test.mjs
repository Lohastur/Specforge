import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HEX_COLOR, contrastRatio, mix } from '../lib/contrast.mjs';
import { ROOT, listWorkspacePackages } from '../lib/workspace.mjs';
import { buildTokens, DEFAULT_TEMPLATE, readDefaults } from '../scaffold-cookie.mjs';

/** Custom properties declared in `:root { … }` blocks. */
function rootTokens(css) {
  const tokens = {};
  for (const block of css.matchAll(/:root\s*\{([^}]*)\}/g)) {
    for (const m of block[1].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) tokens[m[1]] = m[2].trim().toLowerCase();
  }
  return tokens;
}

/**
 * Text/background pairs that actually occur in the UI (REQ-A11Y-02, WCAG AA 4.5:1).
 * `[text, background, where]`; backgrounds may be a mix() of tokens.
 */
const PAIRS = [
  ['--text-primary', '--bg-canvas', 'body text'],
  ['--text-primary', '--surface-card', 'panel text'],
  ['--text-primary', '--surface-raised', 'card text'],
  ['--text-muted', '--bg-canvas', 'footer, help text'],
  ['--text-muted', '--surface-card', 'help text in panels'],
  ['--text-muted', '--surface-raised', 'card metadata'],
  ['--accent-text', '--surface-card', 'panel titles, ghost buttons'],
  ['--accent-text', '--surface-raised', 'card amounts'],
  ['--accent-text', '--bg-canvas', 'links'],
  ['--accent-contrast', '--accent-primary', 'filled buttons'],
  ['--accent-alert', '--surface-card', 'parse warnings'],
  ['--accent-alert', '--surface-raised', 'zombie amounts'],
  ['--ok', '--surface-card', 'chain verified, latency badge'],
  ['--ok', 'privacy-banner', 'privacy banner: ok mixed 10% into canvas'],
  ['--text-muted', 'privacy-banner', 'privacy banner detail'],
];

function resolve(tokens, name) {
  if (name === 'privacy-banner') return mix(tokens['--bg-canvas'], tokens['--ok'], 0.1);
  return tokens[name];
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
      for (const t of ['--bg-canvas', '--surface-card', '--surface-raised', '--accent-primary', '--accent-text', '--accent-contrast', '--accent-alert', '--ok', '--text-primary', '--text-muted']) {
        expect(tokens[t], t).toMatch(HEX_COLOR);
      }
    });

    it.each(PAIRS)(`${name}: %s on %s (%s)`, (fg, bg) => {
      const ratio = contrastRatio(resolve(tokens, fg), resolve(tokens, bg));
      expect(Number(ratio.toFixed(2)), `${resolve(tokens, fg)} on ${resolve(tokens, bg)}`).toBeGreaterThanOrEqual(4.5);
    });
  }
});
