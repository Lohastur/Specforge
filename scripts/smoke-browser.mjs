#!/usr/bin/env node
/**
 * Browser smoke test for every buildable app (REQ-PRIV-01, REQ-PERF-01).
 *
 *   node scripts/smoke-browser.mjs [app ...]
 *
 * For each app with a dist/ build, serves it with Vite preview, opens it in
 * headless Chromium, clicks the button named in package.json
 * `specforge.smoke.click`, waits for `specforge.smoke.waitFor`, and fails on
 * console errors, CSP violations, outbound requests, or a latency badge at or
 * over 100 ms. Needs Chromium (set CHROMIUM=/path/to/chrome if not on PATH).
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, isBuildableApp, listWorkspacePackages } from './lib/workspace.mjs';

const only = new Set(process.argv.slice(2));
const apps = listWorkspacePackages(ROOT).filter((p) => isBuildableApp(p) && (only.size === 0 || only.has(p.name)));

function check(app) {
  const smoke = app.pkg.specforge?.smoke ?? {};
  const args = [join(ROOT, 'scripts', 'browser-check.mjs'), '--serve', app.dir, '--timeout', '30000'];
  if (smoke.click) args.push('--click', smoke.click);
  if (smoke.waitFor) args.push('--wait-for', smoke.waitFor);
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.on('exit', (code) => {
      let report = null;
      try {
        report = JSON.parse(out);
      } catch {}
      resolve({ code, report });
    });
  });
}

let failed = 0;
for (const app of apps) {
  if (!existsSync(join(app.dir, 'dist', 'index.html'))) {
    console.log(`- ${app.name}: no dist/ (run pnpm build first)`);
    failed++;
    continue;
  }
  const { code, report } = await check(app);
  const latency = report ? Number(/([\d.]+) ms/.exec(report.text)?.[1]) : NaN;
  const problems = [];
  if (!report) problems.push(`browser check crashed (exit ${code})`);
  else {
    if (report.clicked === false) problems.push(`button "${app.pkg.specforge?.smoke?.click}" not found`);
    if (report.found === false) problems.push(`text "${report.waitedFor}" never appeared`);
    if (report.consoleErrors.length > 0) problems.push(`console errors: ${report.consoleErrors.join(' | ')}`);
    if (report.cspViolations.length > 0) problems.push(`CSP violations: ${report.cspViolations.join(' | ')}`);
    if (report.outbound.length > 0) problems.push(`outbound requests: ${report.outbound.map((r) => r.url).join(', ')}`);
    if (!(latency < 100)) problems.push(`latency badge ${Number.isNaN(latency) ? 'missing' : `${latency} ms`} (budget 100 ms)`);
  }
  if (problems.length === 0) {
    console.log(`✓ ${app.name}: ${report.requests.length} same-origin requests, 0 outbound, 0 console errors, engine ${latency} ms`);
  } else {
    failed++;
    console.log(`✗ ${app.name}:\n    ${problems.join('\n    ')}`);
  }
}
if (apps.length === 0) console.log('No buildable apps.');
process.exit(failed > 0 ? 1 : 0);
