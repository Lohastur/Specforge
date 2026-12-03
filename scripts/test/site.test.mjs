import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { SECURITY_HEADERS, assembleSite, hostConfig, landingPage } from '../build-site.mjs';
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
