#!/usr/bin/env node
/**
 * Assemble the static site for the one-time upload (Wave 4).
 *
 *   node scripts/build-site.mjs [--no-build] [--out dist-site] [--check]
 *
 * 1. `pnpm -r build` (skip with --no-build to reuse existing dist/ folders)
 * 2. dist-site/index.html: landing page linking every buildable app, same CSP
 * 3. dist-site/<slug>/: each app's dist/ (assets are relative, so sub-paths work)
 * 4. dist-site/vercel.json and dist-site/_headers: CSP + hardening headers for
 *    Vercel and Cloudflare Pages, with trailing-slash URLs
 * With --check, serves dist-site on a free local port (trailing-slash redirects
 * like the hosts) and runs the headless browser check on the landing page and
 * every app's fixture under its sub-path.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, open, sleep } from './lib/cdp.mjs';
import { findFreePort } from './lib/ports.mjs';
import { ROOT, isBuildableApp, listWorkspacePackages } from './lib/workspace.mjs';
import { STRICT_CSP } from '../packages/skeleton-ui/src/vite-csp.ts';

export const SECURITY_HEADERS = {
  'Content-Security-Policy': `${STRICT_CSP}; frame-ancestors 'none'`,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function appInfo(app) {
  const html = readFileSync(join(app.dir, 'dist', 'index.html'), 'utf8');
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1]?.replace(/\s*·\s*SpecForge\s*$/, '').trim() || app.name;
  const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? app.pkg.description ?? '';
  return { slug: app.relDir.split('/').pop(), name: app.name, title, description };
}

export function landingPage(apps) {
  const items = apps
    .map(
      (a) => `      <li>
        <a href="./${escapeHtml(a.slug)}/">
          <strong>${escapeHtml(a.title)}</strong>
          <span>${escapeHtml(a.description)}</span>
          <code>${escapeHtml(a.slug)}</code>
        </a>
      </li>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta http-equiv="Content-Security-Policy" content="${escapeHtml(STRICT_CSP)}">
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="dark" />
    <meta name="description" content="SpecForge Chaos Skeleton: an explainable, LLM-free anomaly detection engine that runs 100% in your browser." />
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E%F0%9F%92%80%3C/text%3E%3C/svg%3E" />
    <title>SpecForge Chaos Skeleton</title>
    <style>
      :root { color-scheme: dark; --bg: #0b0a10; --card: #15131c; --border: #34304a; --text: #f8fafc; --muted: #b3aec4; --accent: #c4b5fd; --ok: #4ade80; }
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; background: var(--bg); color: var(--text); font: 16px/1.55 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
      main { max-width: 860px; margin: 0 auto; padding: 3rem 1.25rem; }
      h1 { margin: 0 0 0.5rem; font-size: clamp(1.8rem, 4vw, 2.6rem); }
      p { color: var(--muted); }
      .privacy { margin: 1.5rem 0; padding: 0.75rem 1rem; border: 1px solid var(--ok); border-radius: 10px; color: var(--text); }
      ul { list-style: none; padding: 0; display: grid; gap: 1rem; }
      a { display: grid; gap: 0.3rem; padding: 1rem 1.25rem; border: 1px solid var(--border); border-radius: 10px; background: var(--card); color: var(--text); text-decoration: none; }
      a:hover { border-color: var(--accent); }
      a:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
      a strong { font-size: 1.15rem; color: var(--accent); }
      a span { color: var(--muted); }
      code { font: 0.8rem ui-monospace, 'JetBrains Mono', Menlo, monospace; color: var(--muted); }
      footer { margin-top: 2rem; font-size: 0.85rem; color: var(--muted); }
      footer a { display: inline; padding: 0; border: 0; background: none; color: var(--accent); text-decoration: underline; }
    </style>
  </head>
  <body>
    <main>
      <h1><span aria-hidden="true">💀 </span>SpecForge Chaos Skeleton</h1>
      <p>One explainable, LLM-free, zero-dependency anomaly engine (<code>@specforge/skeleton-core</code>) wearing different costumes. Every score is deterministic and every evaluation is chained into a SHA-256 audit ledger.</p>
      <p class="privacy"><strong>100% in your browser — zero data uploaded.</strong> These pages ship a Content-Security-Policy with <code>connect-src 'none'</code>, so the browser itself blocks every network request from the apps.</p>
      <h2>Domain apps</h2>
      <ul>
${items}
      </ul>
      <footer>MIT licensed · <a href="https://github.com/Lohastur/Specforge">source on GitHub</a> · Kiroween 2026, Skeleton Crew.</footer>
    </main>
  </body>
</html>
`;
}

export function hostConfig() {
  const headers = Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value }));
  const vercel = { trailingSlash: true, cleanUrls: false, headers: [{ source: '/(.*)', headers }] };
  const cloudflare = `/*\n${Object.entries(SECURITY_HEADERS)
    .map(([k, v]) => `  ${k}: ${v}`)
    .join('\n')}\n`;
  return { vercel, cloudflare };
}

/** Copies each app's dist/ into outDir/<slug>/ and writes the landing page and host config. */
export function assembleSite({ outDir = join(ROOT, 'dist-site'), root = ROOT } = {}) {
  const apps = listWorkspacePackages(root).filter(isBuildableApp);
  const missing = apps.filter((a) => !existsSync(join(a.dir, 'dist', 'index.html')));
  if (missing.length > 0) throw new Error(`not built: ${missing.map((a) => a.name).join(', ')} (run pnpm build)`);
  const infos = apps.map(appInfo);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  apps.forEach((app, i) => cpSync(join(app.dir, 'dist'), join(outDir, infos[i].slug), { recursive: true }));
  writeFileSync(join(outDir, 'index.html'), landingPage(infos));
  const { vercel, cloudflare } = hostConfig();
  writeFileSync(join(outDir, 'vercel.json'), `${JSON.stringify(vercel, null, 2)}\n`);
  writeFileSync(join(outDir, '_headers'), cloudflare);
  return { outDir, apps: infos };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain' };

/** Static server that mimics the hosts: trailing-slash redirects, index.html for folders, security headers. */
export async function serveStatic(dir) {
  const rootDir = resolve(dir);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = normalize(join(rootDir, decodeURIComponent(url.pathname)));
    if (path !== rootDir && !path.startsWith(rootDir + sep)) {
      res.writeHead(403).end();
      return;
    }
    let file = path;
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!url.pathname.endsWith('/')) {
        res.writeHead(308, { Location: `${url.pathname}/` }).end();
        return;
      }
      file = join(file, 'index.html');
    }
    if (!existsSync(file) || !statSync(file).isFile() || ['vercel.json', '_headers'].includes(file.split(sep).pop())) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', ...SECURITY_HEADERS });
    createReadStream(file).pipe(res);
  });
  const port = await findFreePort(4300);
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${port}/`, close: () => new Promise((r) => server.close(r)) };
}

/** Loads the landing page and each app's fixture under its sub-path; returns a list of problems. */
async function checkSite(outDir, apps) {
  const site = await serveStatic(outDir);
  const page = await launch();
  const problems = [];
  const errors = [];
  const outbound = [];
  page.onEvent((msg) => {
    if (msg.method === 'Network.requestWillBeSent' && !msg.params.request.url.startsWith(site.url) && !/^(data|blob):/.test(msg.params.request.url)) outbound.push(msg.params.request.url);
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.text);
    if (msg.method === 'Log.entryAdded' && (msg.params.entry.level === 'error' || /Content Security Policy/.test(msg.params.entry.text))) errors.push(msg.params.entry.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  try {
    await page.send('Page.navigate', { url: site.url });
    await page.until(`document.readyState === 'complete'`);
    const links = await page.evaluate(`[...document.querySelectorAll('main ul a')].map((a) => a.getAttribute('href'))`);
    const expected = apps.map((a) => `./${a.slug}/`);
    if (JSON.stringify(links) !== JSON.stringify(expected)) problems.push(`landing links ${JSON.stringify(links)} != ${JSON.stringify(expected)}`);
    for (const app of apps) {
      const pkg = listWorkspacePackages(ROOT).find((p) => p.name === app.name);
      const smoke = pkg?.pkg.specforge?.smoke ?? {};
      // Without the trailing slash: the server must redirect so relative assets resolve.
      const rendered = await open(page, `${site.url}${app.slug}`);
      if (!rendered) {
        problems.push(`${app.slug}: did not render under its sub-path`);
        continue;
      }
      if (smoke.click) {
        await page.evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(smoke.click)})?.click()`);
        if (smoke.waitFor && !(await page.until(`document.body.textContent.includes(${JSON.stringify(smoke.waitFor)})`, 30000))) problems.push(`${app.slug}: "${smoke.waitFor}" never appeared`);
      }
      await sleep(200);
    }
  } finally {
    page.close();
    await site.close();
  }
  if (errors.length > 0) problems.push(`console/CSP errors: ${errors.join(' | ')}`);
  if (outbound.length > 0) problems.push(`outbound requests: ${outbound.join(', ')}`);
  return problems;
}

async function main(argv) {
  const outIndex = argv.indexOf('--out');
  const outDir = resolve(outIndex === -1 ? join(ROOT, 'dist-site') : argv[outIndex + 1]);
  if (!argv.includes('--no-build')) {
    const r = spawnSync('pnpm', ['-r', '--if-present', 'build'], { cwd: ROOT, stdio: 'inherit' });
    if (r.status !== 0) return 1;
  }
  const { apps } = assembleSite({ outDir });
  console.log(`Assembled ${outDir} with ${apps.length} apps: ${apps.map((a) => a.slug).join(', ')}`);
  if (argv.includes('--check')) {
    const problems = await checkSite(outDir, apps);
    if (problems.length > 0) {
      console.log(`✗ site check:\n    ${problems.join('\n    ')}`);
      return 1;
    }
    console.log(`✓ site check: landing + ${apps.length} apps load under their sub-paths, fixtures run, 0 errors, 0 outbound requests`);
  }
  console.log('Deploy: pnpm dlx vercel deploy dist-site --project specforge-skeleton --prod --yes   (backup: pnpm dlx wrangler pages deploy dist-site --project-name specforge-skeleton)');
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(`build-site: ${error.message}`);
      process.exit(1);
    },
  );
}
