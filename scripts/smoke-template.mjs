#!/usr/bin/env node
/**
 * End-to-end check of the domain-app template (pnpm smoke:template):
 *   1. scaffold apps/app-99-template-smoke with scaffold-cookie.mjs
 *   2. pnpm install, then the generated app's tests, typecheck and build
 *   3. headless browser check of the build (skipped if Chromium is missing)
 *   4. always: delete the app, reinstall, and require pnpm-lock.yaml to be byte-identical
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib/workspace.mjs';
import { scaffold } from './scaffold-cookie.mjs';

const SLUG = 'app-99-template-smoke';
const appDir = join(ROOT, 'apps', SLUG);
const lockPath = join(ROOT, 'pnpm-lock.yaml');
const lockBefore = readFileSync(lockPath, 'utf8');

function run(label, command, args, cwd = ROOT, { optional = false } = {}) {
  const started = Date.now();
  const r = spawnSync(command, args, { cwd, encoding: 'utf8', env: { ...process.env, CI: 'true', NO_COLOR: '1' } });
  const ms = Date.now() - started;
  if (r.error?.code === 'ENOENT' && optional) {
    console.log(`- ${label}: skipped (${command} not found)`);
    return true;
  }
  if (r.status !== 0) {
    console.log(`✗ ${label} (${ms} ms)\n${`${r.stdout ?? ''}${r.stderr ?? ''}`.trimEnd().split('\n').slice(-40).join('\n')}`);
    return false;
  }
  const summary = /Tests\s{2,}(.+)/.exec(r.stdout ?? '')?.[1]?.trim();
  console.log(`✓ ${label} (${ms} ms)${summary ? `: ${summary}` : ''}`);
  return true;
}

let ok = true;
try {
  const result = scaffold({ slug: SLUG, title: 'Template Smoke', monster: 'ghost', accent: '#8A5CD6' });
  console.log(`✓ scaffold ${result.files} files in ${result.elapsedMs} ms`);
  ok =
    run('pnpm install', 'pnpm', ['install', '--no-frozen-lockfile', '--prefer-offline']) &&
    run('generated tests', 'pnpm', ['run', 'test'], appDir) &&
    run('generated typecheck + build', 'pnpm', ['run', 'build'], appDir) &&
    // The app evaluates its sample on load (ledger entry #0); the click evaluates it again, so 2 entries.
    run('browser check', process.execPath, [join(ROOT, 'scripts', 'browser-check.mjs'), '--serve', appDir, '--click', 'Load sample', '--wait-for', 'Audit ledger · 2 entries', '--timeout', '30000'], ROOT, {
      optional: true,
    });
} catch (error) {
  console.log(`✗ ${error.message}`);
  ok = false;
} finally {
  rmSync(appDir, { recursive: true, force: true });
  const restored = run('cleanup reinstall', 'pnpm', ['install', '--no-frozen-lockfile', '--prefer-offline']);
  const same = readFileSync(lockPath, 'utf8') === lockBefore;
  console.log(same ? '✓ pnpm-lock.yaml unchanged' : '✗ pnpm-lock.yaml changed; restore it with `git checkout pnpm-lock.yaml && pnpm install`');
  ok = ok && restored && same;
}
process.exit(ok ? 0 : 1);
