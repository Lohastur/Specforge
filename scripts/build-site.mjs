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

export const REPO_URL = 'https://github.com/Lohastur/Specforge';
const BLOB = `${REPO_URL}/blob/main`;
export const NEUTRAL_ACCENT = '#c4b5fd';
const HEX_ACCENT = /^#[0-9a-fA-F]{6}$/;
const PREVIEWS = new Set(['gauge', 'ecg', 'meter']);

/** A short, single-line metadata string, or undefined when missing or unusable. */
function cardText(value, max = 60) {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  return text.length > 0 && text.length <= max && !/[\p{Cc}]/u.test(text) ? text : undefined;
}

/**
 * Card metadata from the app's package.json `specforge` field (spec 06 REQ-LAND-02).
 * Invalid values are dropped so the card falls back to title + description.
 */
export function cardMeta(specforge) {
  const s = specforge && typeof specforge === 'object' ? specforge : {};
  const accent = typeof s.accent === 'string' && HEX_ACCENT.test(s.accent) ? s.accent.toLowerCase() : NEUTRAL_ACCENT;
  const flow = [cardText(s.input), cardText(s.visual), cardText(s.output)];
  return {
    accent,
    emoji: cardText(s.emoji, 16),
    flow: flow.every(Boolean) ? flow : null,
    preview: PREVIEWS.has(s.preview) ? s.preview : null,
  };
}

function appInfo(app) {
  const html = readFileSync(join(app.dir, 'dist', 'index.html'), 'utf8');
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1]?.replace(/\s*·\s*SpecForge\s*$/, '').trim() || app.name;
  const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? app.pkg.description ?? '';
  return { slug: app.relDir.split('/').pop(), name: app.name, title, description, ...cardMeta(app.pkg.specforge) };
}

// Decorative previews, drawn in the card's accent colour (aria-hidden).
const PREVIEW_SVG = {
  gauge: '<path d="M14 54 A36 36 0 0 1 86 54" class="track"/><path d="M14 54 A36 36 0 0 1 74 25" class="line"/><line x1="50" y1="54" x2="72" y2="30" class="line"/>',
  ecg: '<path d="M0 40 H22 L28 40 L33 14 L39 58 L45 30 L50 40 H64 L69 34 L74 46 L79 40 H100" class="line"/>',
  meter: '<rect x="8" y="30" width="84" height="12" rx="6" class="track"/><rect x="8" y="30" width="58" height="12" rx="6" class="fill"/>',
};

function previewSvg(kind) {
  if (!kind) return '';
  return `<svg class="preview" viewBox="0 0 100 64" aria-hidden="true" focusable="false">${PREVIEW_SVG[kind]}</svg>`;
}

function appCard(a) {
  const accent = a.accent ?? NEUTRAL_ACCENT;
  const flow = a.flow
    ? `<ol class="flow" aria-label="Input, visual and output">${a.flow.map((step) => `<li>${escapeHtml(step)}</li>`).join('')}</ol>`
    : '';
  return `        <li>
          <a class="card" data-app-card href="./${escapeHtml(a.slug)}/" style="--card-accent: ${accent}">
            <span class="card__head">
              <strong class="card__title">${a.emoji ? `<span aria-hidden="true">${escapeHtml(a.emoji)} </span>` : ''}${escapeHtml(a.title)}</strong>
              ${previewSvg(a.preview)}
            </span>
            <span class="card__desc">${escapeHtml(a.description)}</span>
            ${flow}
            <span class="card__cta">Open with its seeded data <span aria-hidden="true">→</span></span>
            <code>${escapeHtml(a.slug)}</code>
          </a>
        </li>`;
}

const FACTS = [
  ['0 runtime dependencies', `${BLOB}/packages/skeleton-core/package.json`, 'The engine package.json declares no dependencies'],
  ['Synchronous SHA-256 audit chain', `${BLOB}/packages/skeleton-core/src/hash.ts`, 'Pure TypeScript SHA-256, no crypto.subtle'],
  ['Engine under 100 ms', `${BLOB}/.kiro/specs/02-frontend-apps/spec.md`, 'Measured with performance.now() on the seeded fixtures'],
  ['5 invariants × 1,000 fast-check runs', `${BLOB}/packages/skeleton-core/test/engine.property.test.ts`, 'Property tests with seed 20261031'],
];

export function landingPage(apps) {
  const cards = apps.map(appCard).join('\n');
  const facts = FACTS.map(([label, href, title]) => `<a class="fact" href="${href}" title="${escapeHtml(title)}">${escapeHtml(label)}</a>`).join('\n        ');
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
      :root { color-scheme: dark; --bg: #0b0a10; --card: #15131c; --raised: #1d1a27; --border: #34304a; --text: #f8fafc; --muted: #b3aec4; --accent: #c4b5fd; --ok: #4ade80; }
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; background: var(--bg); color: var(--text); font: 16px/1.55 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
      a { color: var(--accent); }
      a:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
      code, pre { font: 0.8rem/1.5 ui-monospace, 'JetBrains Mono', Menlo, monospace; color: var(--muted); }
      .skip { position: absolute; left: -9999px; }
      .skip:focus { left: 1rem; top: 1rem; padding: 0.5rem 0.75rem; background: var(--card); border-radius: 8px; z-index: 1; }
      .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; max-width: 1120px; margin: 0 auto; padding: 1rem 1.25rem 0; }
      .brand { font: 700 0.95rem ui-monospace, 'JetBrains Mono', Menlo, monospace; letter-spacing: 0.08em; }
      .top__right { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; }
      .pill { display: inline-flex; padding: 0.3rem 0.75rem; border: 1px solid var(--ok); border-radius: 999px; color: var(--ok); font-size: 0.85rem; }
      main { max-width: 1120px; margin: 0 auto; padding: 1.5rem 1.25rem 3rem; display: grid; gap: 1.5rem; }
      h1 { margin: 0; font-size: clamp(1.7rem, 3.6vw, 2.6rem); line-height: 1.15; }
      .lead { margin: 0.6rem 0 0; color: var(--muted); max-width: 70ch; }
      .facts { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1rem; }
      .fact { padding: 0.35rem 0.8rem; border: 1px solid var(--border); border-radius: 999px; background: var(--card); color: var(--text); text-decoration: none; font-size: 0.85rem; }
      .fact:hover { border-color: var(--accent); }
      h2 { margin: 0 0 0.75rem; font-size: 1rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); }
      .cards { list-style: none; margin: 0; padding: 0; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
      .card { display: grid; gap: 0.45rem; align-content: start; height: 100%; padding: 1rem 1.25rem 1.1rem; border: 1px solid var(--border); border-top: 4px solid var(--card-accent, var(--accent)); border-radius: 12px; background: var(--card); color: var(--text); text-decoration: none; }
      .card:hover { border-color: var(--card-accent, var(--accent)); }
      .card__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 0.75rem; }
      .card__title { font-size: 1.15rem; }
      .card__desc { color: var(--muted); font-size: 0.95rem; }
      .card__cta { font-weight: 600; }
      .preview { flex: none; width: 80px; height: 52px; fill: none; stroke-linecap: round; stroke-linejoin: round; }
      .preview .line { stroke: var(--card-accent, var(--accent)); stroke-width: 4; }
      .preview .track { stroke: var(--border); stroke-width: 6; fill: none; }
      .preview .fill { fill: var(--card-accent, var(--accent)); stroke: none; }
      .flow { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0.2rem 0; padding: 0; list-style: none; font-size: 0.8rem; }
      .flow li { padding: 0.2rem 0.55rem; border-radius: 6px; background: var(--raised); color: var(--text); }
      .flow li + li::before { content: '→ '; color: var(--muted); }
      .extend { display: grid; gap: 0.5rem; padding: 1rem 1.25rem; border: 1px dashed var(--accent); border-radius: 12px; background: var(--card); }
      .extend h2 { margin: 0; color: var(--text); text-transform: none; letter-spacing: 0; font-size: 1.15rem; }
      .extend p { margin: 0; color: var(--muted); }
      pre { margin: 0; padding: 0.75rem 1rem; overflow-x: auto; border-radius: 8px; background: var(--bg); color: var(--text); }
      .arch { display: grid; gap: 0.5rem; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); margin: 0; padding: 0; list-style: none; }
      .arch li { padding: 0.75rem 1rem; border: 1px solid var(--border); border-radius: 10px; background: var(--card); }
      .arch strong { display: block; }
      .arch span { color: var(--muted); font-size: 0.9rem; }
      .privacy { margin: 0; padding: 0.75rem 1rem; border: 1px solid var(--ok); border-radius: 10px; }
      footer { max-width: 1120px; margin: 0 auto; padding: 0 1.25rem 2rem; font-size: 0.85rem; color: var(--muted); }
      @media (max-width: 720px) { .cards { grid-template-columns: 1fr; } .preview { display: none; } }
    </style>
  </head>
  <body>
    <a class="skip" href="#main">Skip to the apps</a>
    <header class="top">
      <span class="brand"><span aria-hidden="true">💀 </span>SPECFORGE // CHAOS SKELETON</span>
      <span class="top__right">
        <span class="pill">100% in your browser · 0 bytes uploaded</span>
        <a href="${REPO_URL}">Source on GitHub</a>
      </span>
    </header>
    <main id="main">
      <section aria-labelledby="hero-title">
        <h1 id="hero-title">One deterministic skeleton. Many explainable anomaly apps.</h1>
        <p class="lead">A zero-dependency TypeScript engine (<code>@specforge/skeleton-core</code>) scores CSV and JSONL data with plain, tested rules and no LLM, entirely in your browser. Every score is reproducible and every evaluation is chained into a SHA-256 audit ledger you can tamper-test.</p>
        <nav class="facts" aria-label="Verifiable facts">
        ${facts}
        </nav>
      </section>

      <section aria-labelledby="apps-title">
        <h2 id="apps-title">Domain apps: same engine, different costumes</h2>
        <ul class="cards">
${cards}
        </ul>
      </section>

      <section class="extend" aria-labelledby="extend-title">
        <h2 id="extend-title"><span aria-hidden="true">😱 </span>Add a domain in under 60 s</h2>
        <p>Describe the app in a sentence. Kiro's <code>scaffold-domain</code> skill (or the <code>specforge_scaffold_domain</code> MCP tool) generates the shell in milliseconds with zero LLM credits; Kiro writes one rule, and hooks test, build and serve it.</p>
        <pre><code>Create a new SpecForge app.
Topic:   CI jobs that fail and then pass on the same commit.
Name:    Banshee CI Flakiness
Monster: banshee</code></pre>
        <pre><code>node scripts/scaffold-cookie.mjs --slug app-3-banshee-ci-flakiness --title "Banshee CI Flakiness" --monster banshee --accent "#A855F7"</code></pre>
        <p><a href="${BLOB}/docs/HOW-TO-NEW-APP.md">Step-by-step guide</a> · <a href="${BLOB}/.kiro/specs/05-mcp-server/spec.md">MCP server spec</a></p>
      </section>

      <section aria-labelledby="arch-title">
        <h2 id="arch-title">How it fits together</h2>
        <ol class="arch">
          <li><strong>Inputs</strong><span>Bank CSV, JSONL event streams, CI logs: parsed in the page.</span></li>
          <li><strong>@specforge/skeleton-core</strong><span>Sort by (timestamp, id) → integer-weight rules → 100 × (1 − e^(−W/50)) → SHA-256 chain.</span></li>
          <li><strong>Costumes</strong><span>Each app adds its rules, theme and visual: gauge, ECG, meter.</span></li>
        </ol>
      </section>

      <p class="privacy"><strong>Check it yourself:</strong> open DevTools → Network, then open any app above. Each one evaluates its seeded data on arrival, and no request leaves the page: the Content-Security-Policy <code>connect-src 'none'</code> makes the browser block them.</p>
    </main>
    <footer>MIT licensed · <a href="${REPO_URL}">github.com/Lohastur/Specforge</a> · Built with Kiro for Kiroween 2026, Skeleton Crew.</footer>
  </body>
</html>
`;
}

export const SITE_ROOT_META = 'specforge-site-root';

/** Adds the site-root meta right after <meta charset>, keeping the CSP meta first. */
export function withSiteRootMeta(html) {
  if (html.includes(`name="${SITE_ROOT_META}"`)) return html;
  const tag = `<meta name="${SITE_ROOT_META}" content="../" />`;
  const charset = /<meta charset="[^"]*"\s*\/?>/i.exec(html);
  if (charset) return html.replace(charset[0], `${charset[0]}\n    ${tag}`);
  return html.replace(/<\/head>/i, `    ${tag}\n  </head>`);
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
  apps.forEach((app, i) => {
    const target = join(outDir, infos[i].slug);
    cpSync(join(app.dir, 'dist'), target, { recursive: true });
    // Tells the app it is part of the site, so it shows "← All apps" (spec 06 REQ-LAND-06).
    const index = join(target, 'index.html');
    writeFileSync(index, withSiteRootMeta(readFileSync(index, 'utf8')));
  });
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
    const links = await page.evaluate(`[...document.querySelectorAll('a[data-app-card]')].map((a) => a.getAttribute('href'))`);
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
      if (!(await page.evaluate(`!!document.querySelector('a.sf-back[href="../"]')`))) problems.push(`${app.slug}: no "← All apps" link`);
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
