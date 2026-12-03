import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT, isBuildableApp, listWorkspacePackages } from '../lib/workspace.mjs';

const apps = listWorkspacePackages(ROOT).filter(isBuildableApp);

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}

describe('production builds (REQ-PRIV-01)', () => {
  it('finds at least one buildable app', () => {
    expect(apps.length).toBeGreaterThan(0);
  });

  for (const app of apps) {
    const dist = join(app.dir, 'dist');
    const built = existsSync(join(dist, 'index.html'));

    it.skipIf(!built)(`${app.name}: index.html ships a CSP that blocks all network connections`, () => {
      const html = readFileSync(join(dist, 'index.html'), 'utf8');
      const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html);
      expect(meta, 'CSP meta tag').not.toBeNull();
      const csp = meta[1].replace(/&#39;/g, "'");
      expect(csp).toContain("connect-src 'none'");
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain("script-src 'self'");
      // The CSP must come before any script so it applies to all of them.
      expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script'));
    });

    it.skipIf(!built)(`${app.name}: every asset URL is relative (works from any sub-path)`, () => {
      const html = readFileSync(join(dist, 'index.html'), 'utf8');
      const urls = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
      expect(urls.length).toBeGreaterThan(0);
      for (const url of urls) {
        if (url.startsWith('data:')) continue;
        expect(url, url).toMatch(/^\.\//);
      }
    });

    it.skipIf(!built)(`${app.name}: bundles contain no network APIs`, () => {
      for (const file of walk(dist).filter((f) => f.endsWith('.js'))) {
        const js = readFileSync(file, 'utf8');
        for (const api of [/\bfetch\(/, /\bXMLHttpRequest\b/, /\bnew WebSocket\b/, /\bsendBeacon\b/, /\bEventSource\b/]) {
          expect(api.test(js), `${file} uses ${api}`).toBe(false);
        }
        // Absolute URLs in bundles are only allowed for well-known non-fetched identifiers (SVG/XML namespaces, React error docs).
        const external = (js.match(/https?:\/\/[^\s"'`)\\]+/gi) ?? []).filter((u) => !/^https?:\/\/(www\.w3\.org|reactjs\.org|react\.dev)\//i.test(u));
        expect(external, file).toEqual([]);
      }
    });
  }
});
