import { spawnSync } from 'node:child_process';
import fc from 'fast-check';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ScaffoldError, buildTokens, nextAppNumber, parseArgs, readDefaults, scaffold } from '../scaffold-cookie.mjs';
import { checkPalette } from '../lib/palette.mjs';
import { ROOT } from '../lib/workspace.mjs';

const temp = mkdtempSync(join(tmpdir(), 'specforge-scaffold-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}

describe('scaffold-cookie.mjs (REQ-SKEL-01)', () => {
  it('defaults come from cookiecutter.json', () => {
    expect(readDefaults()).toEqual({
      slug: 'app-3-banshee-ci-flakiness',
      title: 'Banshee CI Flakiness',
      monster: 'banshee',
      accent: '#A855F7',
      tagline: 'Explainable, LLM-free anomaly detection, scaffolded from the SpecForge skeleton.',
    });
  });

  it('generates a complete app in under 50 ms with every token replaced and JSX untouched', () => {
    const appsDir = join(temp, 'apps-ok');
    const result = scaffold({ appsDir });
    expect(result.elapsedMs).toBeLessThan(50);
    const dir = join(appsDir, 'app-3-banshee-ci-flakiness');
    const files = walk(dir);
    expect(result.files).toBe(files.length);
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toContain('__COOKIE_');

    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    expect(pkg.name).toBe('app-3-banshee-ci-flakiness');
    expect(pkg.dependencies['@specforge/skeleton-core']).toBe('workspace:*');
    expect(pkg.dependencies['@specforge/skeleton-ui']).toBe('workspace:*');
    expect(pkg.license).toBe('MIT');

    const app = readFileSync(join(dir, 'src', 'App.tsx'), 'utf8');
    expect(app).toContain('Banshee CI Flakiness');
    expect(app).toContain('findingNoun="banshee"');
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toContain('<title>Banshee CI Flakiness · SpecForge</title>');
    expect(readdirSync(appsDir)).toEqual(['app-3-banshee-ci-flakiness']); // no staging folder left behind
  });

  it('leaves JSX double braces alone', () => {
    const template = join(temp, 'tpl-braces');
    mkdirSync(join(template, 'src'), { recursive: true });
    writeFileSync(join(template, 'package.json'), '{"name":"__COOKIE_APP_SLUG__"}');
    writeFileSync(join(template, 'src', 'X.tsx'), 'export const X = () => <div style={{ color: "__COOKIE_ACCENT_COLOR__" }}>{{a:1}.a}</div>;');
    scaffold({ appsDir: join(temp, 'apps-braces'), template, slug: 'app-7-braces' });
    expect(readFileSync(join(temp, 'apps-braces', 'app-7-braces', 'src', 'X.tsx'), 'utf8')).toBe(
      'export const X = () => <div style={{ color: "#a855f7" }}>{{a:1}.a}</div>;',
    );
  });

  it('derives a full AA palette from the style inputs and writes it into costume.css', () => {
    fc.assert(
      fc.property(fc.tuple(fc.nat(255), fc.nat(255), fc.nat(255)), fc.constantFrom(undefined, 'dark', 'light'), (rgb, scheme) => {
        const accent = `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
        const t = buildTokens({ slug: 'app-9-x', title: 'X', monster: 'ghost', accent, tagline: 'T.', scheme });
        expect(checkPalette(t.palette.tokens)).toEqual([]);
        expect(t.__COOKIE_COLOR_SCHEME__).toBe(scheme ?? 'dark');
        expect(t.__COOKIE_CSS_ACCENT_PRIMARY__).toBe(accent);
      }),
      { numRuns: 500, seed: 20261031 },
    );
    const appsDir = join(temp, 'apps-style');
    const result = scaffold({ appsDir, slug: 'app-8-lechuza', title: 'Lechuza Señal', monster: 'owl', accent: '#C2A14D', background: '#F4ECD8', tagline: 'Detecta señales raras a tiempo.' });
    expect(result).toMatchObject({ emoji: '🦉', scheme: 'light', warnings: [] });
    const dir = join(appsDir, 'app-8-lechuza');
    const css = readFileSync(join(dir, 'src', 'costume.css'), 'utf8');
    expect(css).toContain('color-scheme: light;');
    expect(css).toContain('--bg-canvas: #f4ecd8;');
    expect(readFileSync(join(dir, 'index.html'), 'utf8')).toContain('<meta name="color-scheme" content="light" />');
    expect(readFileSync(join(dir, 'src', 'App.tsx'), 'utf8')).toContain('<p>Detecta señales raras a tiempo.</p>');
    expect(readFileSync(join(dir, 'src', 'App.tsx'), 'utf8')).toContain('Lechuza Señal');
  });

  it('accepts a custom emoji and warns about unknown monsters and reused app numbers', () => {
    const appsDir = join(temp, 'apps-emoji');
    expect(scaffold({ appsDir, slug: 'app-5-kraken', monster: 'kraken', emoji: '🦑' })).toMatchObject({ emoji: '🦑', warnings: [] });
    expect(scaffold({ appsDir, slug: 'app-6-yeti', monster: 'yeti' }).warnings).toEqual(['no emoji known for "yeti"; using 👻 (pass --emoji to choose one)']);
    expect(nextAppNumber(appsDir)).toBe(7);
    expect(scaffold({ appsDir, slug: 'app-5-otra', monster: 'ghost' }).warnings).toEqual(['app number 5 is already used; the next free number is 7']);
    expect(nextAppNumber(join(temp, 'does-not-exist'))).toBe(1);
    expect(nextAppNumber()).toBeGreaterThanOrEqual(3);
  });

  it('copies --fixture over the sample', () => {
    const fixture = join(ROOT, 'powers', 'specforge-power', 'skills', 'scaffold-domain', 'references', 'banshee-ci-runs.jsonl');
    const appsDir = join(temp, 'apps-fixture');
    scaffold({ appsDir, fixture });
    expect(readFileSync(join(appsDir, 'app-3-banshee-ci-flakiness', 'src', 'fixtures', 'sample.jsonl'), 'utf8')).toBe(readFileSync(fixture, 'utf8'));
  });

  it('rejects bad input and refuses to overwrite', () => {
    const appsDir = join(temp, 'apps-bad');
    const bad = [
      { slug: 'App-3-Bad' },
      { slug: 'app-x-bad' },
      { slug: '../escape' },
      { title: '<script>alert(1)</script>' },
      { title: 'Quote"s' },
      { title: 'Curly {brace}' },
      { title: ' leading space' },
      { title: 'x'.repeat(61) },
      { tagline: 'Has a */ comment end' },
      { tagline: 'Line\nbreak' },
      { emoji: 'owl' },
      { scheme: 'sepia' },
      { background: 'beige' },
      { background: '#ffffff', scheme: 'dark' },
      { monster: 'Banshee' },
      { monster: 'two words' },
      { accent: 'purple' },
      { accent: '#abc' },
      { fixture: join(temp, 'missing.jsonl') },
    ];
    for (const options of bad) expect(() => scaffold({ appsDir, ...options }), JSON.stringify(options)).toThrow(ScaffoldError);
    expect(existsSync(appsDir) ? readdirSync(appsDir) : []).toEqual([]);
    scaffold({ appsDir });
    expect(() => scaffold({ appsDir })).toThrow(/already exists/);
    expect(() => scaffold({ slug: 'app-1-vampire-spend-slayer' })).toThrow(/already exists/);
  });

  it('parses flags in both --flag value and --flag=value forms', () => {
    expect(parseArgs(['--slug', 'app-4-x', '--title=Four X', '--accent', '#000000', '--scheme', 'light', '--emoji', '🦉'])).toEqual({
      slug: 'app-4-x',
      title: 'Four X',
      accent: '#000000',
      scheme: 'light',
      emoji: '🦉',
    });
    expect(() => parseArgs(['--nope', '1'])).toThrow(ScaffoldError);
    expect(() => parseArgs(['--slug'])).toThrow(ScaffoldError);
  });

  it('prints JSON and exits 1 with a clear message from the CLI', () => {
    const ok = spawnSync(process.execPath, [join(ROOT, 'scripts', 'scaffold-cookie.mjs'), '--apps-dir', join(temp, 'apps-cli')], { encoding: 'utf8' });
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout)).toMatchObject({ app: 'app-3-banshee-ci-flakiness', files: expect.any(Number), elapsedMs: expect.any(Number) });
    const fail = spawnSync(process.execPath, [join(ROOT, 'scripts', 'scaffold-cookie.mjs'), '--slug', 'nope'], { encoding: 'utf8' });
    expect(fail.status).toBe(1);
    expect(fail.stderr).toMatch(/^scaffold-cookie: invalid --slug/);
  });
});
