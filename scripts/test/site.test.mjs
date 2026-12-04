import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { NEUTRAL_ACCENT, REPO_URL, SECURITY_HEADERS, assembleSite, cardMeta, hostConfig, landingPage } from '../build-site.mjs';
import { ROOT, isBuildableApp, listWorkspacePackages } from '../lib/workspace.mjs';

const apps = listWorkspacePackages(ROOT).filter(isBuildableApp);
const allBuilt = apps.every((a) => existsSync(join(a.dir, 'dist', 'index.html')));
const temp = mkdtempSync(join(tmpdir(), 'specforge-site-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

describe('static site assembly (Wave 4)', () => {
  it.skipIf(!allBuilt)('lists every buildable app and copies each build under its slug', () => {
    const outDir = join(temp, 'site');
    const { apps: listed } = assembleSite({ outDir });
    expect(listed.map((a) => a.name)).toEqual(apps.map((a) => a.name));
    const landing = readFileSync(join(outDir, 'index.html'), 'utf8');
    for (const a of listed) {
      expect(landing).toContain(`href="./${a.slug}/"`);
      const html = readFileSync(join(outDir, a.slug, 'index.html'), 'utf8');
      for (const [, url] of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
        if (url.startsWith('data:')) continue;
        expect(url).toMatch(/^\.\//);
        expect(existsSync(join(outDir, a.slug, url))).toBe(true);
      }
    }
    expect(JSON.parse(readFileSync(join(outDir, 'vercel.json'), 'utf8')).trailingSlash).toBe(true);
    expect(readFileSync(join(outDir, '_headers'), 'utf8')).toContain("connect-src 'none'");
  });

  it('the landing page has the CSP before anything else and escapes app metadata', () => {
    const html = landingPage([{ slug: 'app-9-x', name: 'app-9-x', title: 'A <b>bold</b> app', description: 'Uses "quotes" & ampersands' }]);
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<title>'));
    expect(html).toContain('A &lt;b&gt;bold&lt;/b&gt; app');
    expect(html).toContain('Uses &quot;quotes&quot; &amp; ampersands');
    expect(html).not.toMatch(/<script/i);
  });

  it('builds app cards from package.json metadata, in order, and escapes every value (REQ-LAND-02)', () => {
    const html = landingPage([
      { slug: 'app-1-a', name: 'app-1-a', title: 'A', description: 'first', ...cardMeta({ emoji: '🧛', accent: '#E11D48', input: 'CSV <in>', visual: 'Gauge', output: 'Cards & $', preview: 'gauge' }) },
      { slug: 'app-2-b', name: 'app-2-b', title: 'B', description: 'second', ...cardMeta({ accent: 'red;} body{display:none', input: 'x', visual: 'y' }) },
      { slug: 'app-3-c', name: 'app-3-c', title: 'C', description: 'third' },
    ]);
    expect([...html.matchAll(/<a class="card" data-app-card href="([^"]+)"/g)].map((m) => m[1])).toEqual(['./app-1-a/', './app-2-b/', './app-3-c/']);
    expect(html).toContain('style="--card-accent: #e11d48"');
    expect(html).toContain('<li>CSV &lt;in&gt;</li><li>Gauge</li><li>Cards &amp; $</li>');
    expect(html).toContain('class="preview"');
    // Invalid accent falls back to the neutral one; an incomplete flow is not shown.
    expect(html).toContain(`style="--card-accent: ${NEUTRAL_ACCENT}"`);
    expect(html).not.toContain('display:none');
    expect(html.match(/class="flow"/g)).toHaveLength(1);
  });

  it('cardMeta keeps only valid values', () => {
    expect(cardMeta(undefined)).toEqual({ accent: NEUTRAL_ACCENT, emoji: undefined, flow: null, preview: null });
    expect(cardMeta({ accent: '#A855F7', preview: 'meter', input: 'a', visual: 'b', output: 'c', emoji: '😱' })).toEqual({
      accent: '#a855f7',
      emoji: '😱',
      flow: ['a', 'b', 'c'],
      preview: 'meter',
    });
    expect(cardMeta({ preview: 'javascript:', input: 'x'.repeat(61), visual: 'b', output: 'c' })).toMatchObject({ flow: null, preview: null });
  });

  it('shows the hero, the fact badges linking to their proof, the extend card and the privacy prompt (REQ-LAND-01, 03, 04)', () => {
    const html = landingPage([]);
    expect(html).toContain('<h1 id="hero-title">');
    for (const file of ['packages/skeleton-core/package.json', 'packages/skeleton-core/src/hash.ts', 'packages/skeleton-core/test/engine.property.test.ts']) {
      expect(html).toContain(`href="${REPO_URL}/blob/main/${file}"`);
    }
    expect(html.match(/class="fact"/g)).toHaveLength(4);
    expect(html).toContain('Add a domain in under 60 s');
    expect(html).toContain('docs/HOW-TO-NEW-APP.md');
    expect(html).toContain('DevTools → Network');
    expect(html).toContain("connect-src 'none'");
    // Only app cards carry data-app-card, so the site check can tell them from other links.
    expect(html).not.toContain('data-app-card');
  });

  it('both hosts get the same security headers, including connect-src none', () => {
    const { vercel, cloudflare } = hostConfig();
    expect(SECURITY_HEADERS['Content-Security-Policy']).toContain("connect-src 'none'");
    expect(SECURITY_HEADERS['Content-Security-Policy']).toContain("frame-ancestors 'none'");
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
      expect(vercel.headers[0].headers).toContainEqual({ key, value });
      expect(cloudflare).toContain(`${key}: ${value}`);
    }
  });
});
