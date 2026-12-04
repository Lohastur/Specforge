#!/usr/bin/env node
/**
 * SpecForge local workflow (zero dependencies, Node built-ins only).
 *
 *   node scripts/dev.mjs bootstrap        install if needed, build stale apps, serve every app, print URLs
 *   node scripts/dev.mjs sync [--quiet]   same as bootstrap without the toolchain check and table; silent no-op with --quiet
 *   node scripts/dev.mjs verify [paths]   run tests for the packages touched by the edited paths (paths from
 *                                         argv or from the Kiro hook event on STDIN), then sync if they pass
 *   node scripts/dev.mjs status [--json]  list apps, build freshness and server URLs
 *   node scripts/dev.mjs start [app]      un-pause one app (or all) and sync
 *   node scripts/dev.mjs stop [app]       stop one app (or all) and pause it so sync hooks don't restart it
 *                                         (the next bootstrap, i.e. the next Kiro session, serves it again)
 *
 * Each app is built with its own `build` script and served with `vite preview`
 * (production build + CSP) on the first free port from 5173, in a detached
 * process that outlives the Kiro hook. State lives in .specforge/ (gitignored).
 */
import { spawn } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { acquireLock } from './lib/lock.mjs';
import { planSync } from './lib/plan.mjs';
import { DEFAULT_HOST, findFreePort, isPortFree, waitForHttp } from './lib/ports.mjs';
import { isOurServer, isPidAlive, partitionServers, readRegistry, readState, statePaths, writeRegistry, writeState } from './lib/state.mjs';
import { buildFingerprint, installFingerprint, nodeModulesReady } from './lib/stamps.mjs';
import { ROOT, isBuildableApp, listWorkspacePackages, testTargetsForPaths } from './lib/workspace.mjs';

export const BASE_PORT = Number(process.env.SPECFORGE_BASE_PORT ?? 5173);
const STATE_DIR = process.env.SPECFORGE_STATE_DIR ?? join(ROOT, '.specforge');
const PATHS = statePaths(STATE_DIR);
const LOCK_WAIT_MS = 240_000;
const LOCK_STALE_MS = 600_000;

class UserError extends Error {}

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

const out = (line = '') => process.stdout.write(`${line}\n`);
const err = (line = '') => process.stderr.write(`${line}\n`);
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;

function tail(file, lines = 40) {
  try {
    return readFileSync(file, 'utf8').trimEnd().split('\n').slice(-lines).join('\n');
  } catch {
    return '(no log)';
  }
}

/** Runs a command with output appended to a log file. Resolves with the exit code. */
function runLogged(command, args, { cwd, logFile, env = {} }) {
  mkdirSync(PATHS.logs, { recursive: true });
  const fd = openSync(logFile, 'a');
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', fd, fd], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...env } });
    child.on('error', (error) => {
      closeSync(fd);
      resolve({ code: 127, error });
    });
    child.on('exit', (code, signal) => {
      closeSync(fd);
      resolve({ code: code ?? (signal ? 1 : 0) });
    });
  });
}

/** Runs a command and captures its combined output. */
function runCaptured(command, args, { cwd, env = {} }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', ...env } });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', (error) => resolve({ code: 127, output: String(error), missing: error.code === 'ENOENT' }));
    child.on('exit', (code) => resolve({ code: code ?? 1, output }));
  });
}

/**
 * Hooks inherit the editor's environment. An IDE started from a desktop
 * launcher may not see version-manager paths (mise, nvm, asdf), so say so
 * plainly instead of reporting a test failure.
 */
export function missingToolMessage(tool) {
  return (
    `${tool} is not on the PATH this process was started with. Hooks inherit the editor's environment, and an editor opened ` +
    `from a desktop launcher may not load your shell profile (mise, nvm, asdf). Start the editor from a terminal ` +
    `(e.g. \`kiro .\`), or make ${tool} visible system-wide, then open a new session.`
  );
}

// ---------------------------------------------------------------------------
// Snapshot of the workspace
// ---------------------------------------------------------------------------

async function snapshot() {
  const packages = listWorkspacePackages(ROOT);
  const apps = packages.filter(isBuildableApp);
  const state = readState(STATE_DIR);
  const registry = readRegistry(STATE_DIR);
  const { live, dead } = await partitionServers(registry);
  const builds = {};
  for (const app of apps) {
    builds[app.name] = {
      current: buildFingerprint(app, packages, ROOT),
      saved: state.builds[app.name],
      distExists: existsSync(join(app.dir, 'dist', 'index.html')),
    };
  }
  return {
    packages,
    apps,
    state,
    registry,
    live,
    dead,
    builds,
    install: { current: installFingerprint(packages, ROOT), saved: state.installStamp, ready: nodeModulesReady(packages, ROOT) },
  };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function doInstall(snap) {
  const logFile = join(PATHS.logs, 'install.log');
  const started = Date.now();
  const { code, error } = await runLogged('pnpm', ['install', '--no-frozen-lockfile', '--prefer-offline'], { cwd: ROOT, logFile });
  if (error?.code === 'ENOENT') throw new UserError(missingToolMessage('pnpm'));
  if (code !== 0) throw new UserError(`pnpm install failed (exit ${code}). Last lines of ${logFile}:\n${tail(logFile)}`);
  const packages = listWorkspacePackages(ROOT);
  snap.state.installStamp = installFingerprint(packages, ROOT);
  writeState(STATE_DIR, snap.state);
  return `install (${seconds(Date.now() - started)})`;
}

async function doBuild(snap, appName) {
  const app = snap.apps.find((a) => a.name === appName);
  const stampBefore = snap.builds[appName].current;
  const logFile = join(PATHS.logs, `${appName}.build.log`);
  const started = Date.now();
  const { code } = await runLogged('pnpm', ['run', 'build'], { cwd: app.dir, logFile });
  if (code !== 0) {
    throw new UserError(`build ${appName} failed (exit ${code}). Last lines of ${logFile}:\n${tail(logFile)}`);
  }
  // Save the pre-build stamp: anything edited during the build triggers another build next time.
  snap.state.builds[appName] = stampBefore;
  writeState(STATE_DIR, snap.state);
  snap.builds[appName].distExists = true;
  return `build ${appName} (${seconds(Date.now() - started)})`;
}

function viteBin(appDir) {
  const require = createRequire(join(appDir, 'package.json'));
  const pkgPath = require.resolve('vite/package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin.vite;
  return join(pkgPath, '..', bin);
}

/** Port for an app: its previous port if still free, else the first free one not reserved by another app. */
async function choosePort(snap, appName) {
  const taken = new Set(Object.values(snap.live).map((s) => s.port));
  const appNames = new Set(snap.apps.map((a) => a.name));
  const reserved = new Set(
    Object.entries(snap.state.ports)
      .filter(([name]) => name !== appName && appNames.has(name))
      .map(([, port]) => port),
  );
  const preferred = snap.state.ports[appName];
  if (Number.isInteger(preferred) && !taken.has(preferred) && (await isPortFree(preferred))) return preferred;
  return findFreePort(BASE_PORT, new Set([...taken, ...reserved]));
}

async function spawnPreview(app, port) {
  mkdirSync(PATHS.logs, { recursive: true });
  const logFile = join(PATHS.logs, `${app.name}.preview.log`);
  const fd = openSync(logFile, 'a');
  const child = spawn(process.execPath, [viteBin(app.dir), 'preview', '--port', String(port), '--strictPort', '--host', DEFAULT_HOST], {
    cwd: app.dir,
    detached: true,
    stdio: ['ignore', fd, fd],
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
  });
  closeSync(fd);
  let exited = null;
  child.on('exit', (code) => (exited = code ?? 1));
  child.unref();
  const url = `http://${DEFAULT_HOST}:${port}/`;
  try {
    await waitForHttp(url, { timeoutMs: 20_000, abort: () => (exited === null ? null : `vite preview exited with ${exited}`) });
  } catch (error) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {}
    return { ok: false, error: `${error.message}. Last lines of ${logFile}:\n${tail(logFile, 20)}` };
  }
  return { ok: true, pid: child.pid, url };
}

async function doStart(snap, appName) {
  const app = snap.apps.find((a) => a.name === appName);
  if (!snap.builds[appName].distExists) throw new UserError(`cannot serve ${appName}: it has no successful build yet`);
  let lastError = '';
  // Two attempts: a port can be taken between the free-port probe and Vite binding it.
  for (let attempt = 0; attempt < 2; attempt++) {
    const port = await choosePort(snap, appName);
    const result = await spawnPreview(app, port);
    if (result.ok) {
      const entry = { app: appName, port, pid: result.pid, url: result.url, startedAt: new Date().toISOString() };
      snap.live[appName] = entry;
      snap.registry.servers[appName] = entry;
      writeRegistry(STATE_DIR, snap.registry);
      snap.state.ports[appName] = port;
      writeState(STATE_DIR, snap.state);
      return `serve ${appName} → ${result.url}`;
    }
    lastError = result.error;
  }
  throw new UserError(`could not start ${appName}: ${lastError}`);
}

async function killGroup(pid) {
  const signal = (sig) => {
    try {
      process.kill(-pid, sig);
    } catch {
      try {
        process.kill(pid, sig);
      } catch {}
    }
  };
  signal('SIGTERM');
  for (let i = 0; i < 30 && isPidAlive(pid); i++) await new Promise((r) => setTimeout(r, 100));
  if (isPidAlive(pid)) signal('SIGKILL');
}

async function doStop(snap, appName, reason) {
  const entry = snap.registry.servers[appName];
  if (entry && isOurServer(entry)) await killGroup(entry.pid);
  delete snap.registry.servers[appName];
  delete snap.live[appName];
  writeRegistry(STATE_DIR, snap.registry);
  return `stop ${appName} (${reason})`;
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

async function withLock(fn, { quiet }) {
  const release = await acquireLock(PATHS.lock, { waitMs: LOCK_WAIT_MS, staleMs: LOCK_STALE_MS });
  if (!release) {
    if (!quiet) out('Another sync is still running; skipped.');
    return 0;
  }
  try {
    return await fn();
  } finally {
    release();
  }
}

async function sync({ quiet = false } = {}) {
  return withLock(
    async () => {
      let snap = await snapshot();

      // Forget servers that died and state for apps that no longer exist.
      const appNames = new Set(snap.apps.map((a) => a.name));
      if (Object.keys(snap.dead).length > 0) {
        for (const name of Object.keys(snap.dead)) delete snap.registry.servers[name];
        writeRegistry(STATE_DIR, snap.registry);
      }
      for (const name of Object.keys(snap.state.builds)) if (!appNames.has(name)) delete snap.state.builds[name];
      for (const name of Object.keys(snap.state.ports)) if (!appNames.has(name)) delete snap.state.ports[name];
      // Forget pauses of deleted apps, so a new app reusing the slug is not born paused.
      const allApps = new Set(snap.packages.filter((p) => p.kind === 'app').map((p) => p.name));
      const keptPauses = snap.state.paused.filter((name) => allApps.has(name));
      if (keptPauses.length !== snap.state.paused.length) {
        snap.state.paused = keptPauses;
        writeState(STATE_DIR, snap.state);
      }

      const actions = planSync({
        apps: [...appNames],
        install: snap.install,
        builds: snap.builds,
        liveServers: Object.keys(snap.live),
        paused: snap.state.paused,
      });
      if (actions.length === 0) {
        if (!quiet) out('Everything is up to date.');
        return 0;
      }

      const done = [];
      const failures = [];
      for (const action of actions) {
        try {
          if (action.type === 'install') {
            done.push(await doInstall(snap));
            // Installing can change what is buildable (e.g. a new app's deps), so re-snapshot.
            const state = snap.state;
            snap = await snapshot();
            snap.state = state;
          } else if (action.type === 'build') {
            if (failures.some((f) => f.blocking)) continue;
            done.push(await doBuild(snap, action.app));
          } else if (action.type === 'start') {
            if (failures.some((f) => f.blocking)) continue;
            if (!snap.builds[action.app]?.distExists) continue; // its build failed; already reported
            done.push(await doStart(snap, action.app));
          } else if (action.type === 'stop') {
            done.push(await doStop(snap, action.app, action.reason));
          }
        } catch (error) {
          if (!(error instanceof UserError)) throw error;
          failures.push({ message: error.message, blocking: action.type === 'install' });
        }
      }
      writeState(STATE_DIR, snap.state);

      if (done.length > 0) {
        out('SpecForge sync:');
        for (const line of done) out(`  ✓ ${line}`);
      }
      if (failures.length > 0) {
        for (const f of failures) err(`  ✗ ${f.message}`);
        return 1;
      }
      return 0;
    },
    { quiet },
  );
}

function printStatusTable(snap) {
  const rows = snap.apps.map((app) => {
    const server = snap.live[app.name];
    const b = snap.builds[app.name];
    const build = !b.distExists ? 'not built' : b.current === b.saved ? 'fresh' : 'stale';
    const paused = snap.state.paused.includes(app.name);
    return [app.name, build, server ? server.url : paused ? 'paused' : 'not running', server ? String(server.pid) : '-'];
  });
  const skipped = snap.packages.filter((p) => p.kind === 'app' && !isBuildableApp(p)).map((p) => p.name);
  const header = ['APP', 'BUILD', 'URL', 'PID'];
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const fmt = (r) => r.map((c, i) => c.padEnd(widths[i])).join('  ').trimEnd();
  out(fmt(header));
  for (const r of rows) out(fmt(r));
  if (rows.length === 0) out('(no buildable apps yet)');
  if (skipped.length > 0) out(`Skipped (no index.html or build script yet): ${skipped.join(', ')}`);
}

async function status({ json = false } = {}) {
  const snap = await snapshot();
  if (json) {
    out(
      JSON.stringify(
        {
          apps: snap.apps.map((a) => ({
            app: a.name,
            dir: a.relDir,
            build: snap.builds[a.name],
            server: snap.live[a.name] ?? null,
            paused: snap.state.paused.includes(a.name),
          })),
        },
        null,
        2,
      ),
    );
  } else {
    printStatusTable(snap);
  }
  return 0;
}

function setPaused(appName, paused) {
  const state = readState(STATE_DIR);
  const all = listWorkspacePackages(ROOT)
    .filter((p) => p.kind === 'app')
    .map((p) => p.name);
  if (appName && !all.includes(appName)) throw new UserError(`unknown app "${appName}". Apps: ${all.join(', ')}`);
  const targets = appName ? [appName] : all;
  const set = new Set(state.paused);
  for (const t of targets) paused ? set.add(t) : set.delete(t);
  state.paused = [...set].sort();
  writeState(STATE_DIR, state);
  return targets;
}

async function stop(appName) {
  return withLock(
    async () => {
      const targets = setPaused(appName, true);
      const registry = readRegistry(STATE_DIR);
      for (const t of targets) {
        const entry = registry.servers[t];
        if (entry && isOurServer(entry)) {
          await killGroup(entry.pid);
          out(`Stopped ${t} (${entry.url})`);
        }
        delete registry.servers[t];
      }
      writeRegistry(STATE_DIR, registry);
      out(`Paused: ${targets.join(', ')}. Run \`pnpm apps:start\` to serve again.`);
      return 0;
    },
    { quiet: false },
  );
}

async function start(appName) {
  setPaused(appName, false);
  const code = await sync();
  await status();
  return code;
}

function checkToolchain() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  const warnings = [];
  if (major < 22 || (major === 22 && minor < 18)) warnings.push(`Node ${process.versions.node} is old; use Node 22.18+ (the repo is developed on Node 26).`);
  const wanted = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).packageManager?.split('@')[1];
  return runCaptured('pnpm', ['--version'], { cwd: ROOT }).then(({ code, output, missing }) => {
    if (missing) throw new UserError(missingToolMessage('pnpm'));
    if (code !== 0) throw new UserError(`pnpm --version failed (exit ${code}): ${output.trim().split('\n').pop() ?? ''}`);
    const have = output.trim().split('\n').pop();
    if (wanted && have.split('.')[0] !== wanted.split('.')[0]) warnings.push(`pnpm ${have} found but the repo pins pnpm ${wanted}. Run \`corepack enable\`.`);
    return warnings;
  });
}

async function bootstrap() {
  const warnings = await checkToolchain();
  for (const w of warnings) err(`warning: ${w}`);
  // A new session serves everything again; `stop` only pauses apps for the rest of a session.
  setPaused(undefined, false);
  const code = await sync();
  out('');
  await status();
  return code;
}

// ---------------------------------------------------------------------------
// verify (PostToolUse write hook)
// ---------------------------------------------------------------------------

async function readStdin(timeoutMs = 2000) {
  if (process.stdin.isTTY) return '';
  return new Promise((resolve) => {
    let data = '';
    const timer = setTimeout(() => {
      process.stdin.pause();
      resolve(data);
    }, timeoutMs);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => (data += chunk));
    process.stdin.on('end', () => {
      clearTimeout(timer);
      resolve(data);
    });
    process.stdin.on('error', () => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

/** Collects file paths from a hook event without assuming one tool's input shape. */
export function pathsFromHookEvent(event) {
  const found = new Set();
  const visit = (value, key) => {
    if (typeof value === 'string') {
      if (/(^|_)(path|paths|file|files|file_path|target_file|targetfile)$/i.test(key ?? '') && value.trim() !== '') found.add(value.trim());
      return;
    }
    if (Array.isArray(value)) {
      for (const v of value) visit(v, key);
      return;
    }
    if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) visit(v, k);
  };
  if (event && typeof event === 'object') {
    visit(event.tool_input ?? event.toolInput ?? {}, undefined);
    if (typeof event.file_path === 'string') found.add(event.file_path);
    if (typeof event.path === 'string') found.add(event.path);
  }
  return [...found];
}

async function verify(argPaths) {
  let paths = argPaths;
  let fromHook = false;
  if (paths.length === 0) {
    const raw = await readStdin();
    if (raw.trim() !== '') {
      fromHook = true;
      try {
        paths = pathsFromHookEvent(JSON.parse(raw));
      } catch {
        paths = [];
      }
    }
  }
  const packages = listWorkspacePackages(ROOT);
  const target =
    paths.length === 0 ? { packages: packages.map((p) => p.name), scripts: true } : testTargetsForPaths(paths, packages, ROOT);
  if (fromHook && paths.length > 0 && target.packages.length === 0 && !target.scripts) {
    return sync({ quiet: true });
  }

  const results = [];
  const env = { CI: 'true' };
  for (const name of target.packages) {
    const pkg = packages.find((p) => p.name === name);
    if (typeof pkg.pkg.scripts?.test !== 'string') continue;
    const started = Date.now();
    const r = await runCaptured('pnpm', ['run', 'test'], { cwd: pkg.dir, env });
    results.push({ name, ...r, ms: Date.now() - started });
  }
  if (target.scripts) {
    const started = Date.now();
    const r = await runCaptured('pnpm', ['run', 'test:scripts'], { cwd: ROOT, env });
    results.push({ name: 'scripts', ...r, ms: Date.now() - started });
  }

  const summary = (output) => {
    const lines = [...output.matchAll(/^\s*Tests\s{2,}(.+)$/gm)];
    const tests = lines.at(-1)?.[1]?.trim();
    return tests ? tests.replace(/\s+\(\d+\)$/, '') : 'no summary';
  };
  if (results.some((r) => r.missing)) {
    err(`✗ ${missingToolMessage('pnpm')}`);
    return 1;
  }
  const failed = results.filter((r) => r.code !== 0);
  if (failed.length > 0) {
    for (const r of results) (r.code === 0 ? out : err)(`${r.code === 0 ? '✓' : '✗'} ${r.name}: ${summary(r.output)} (${seconds(r.ms)})`);
    for (const r of failed) {
      err(`\n----- ${r.name} test output (last 60 lines) -----`);
      err(r.output.trimEnd().split('\n').slice(-60).join('\n'));
    }
    err('\nTests failed, so the preview servers were not rebuilt.');
    return 1;
  }
  if (results.length > 0) out(`Tests: ${results.map((r) => `✓ ${r.name} (${summary(r.output)}, ${seconds(r.ms)})`).join(' · ')}`);
  return sync({ quiet: true });
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export const COMMANDS = ['bootstrap', 'sync', 'verify', 'status', 'start', 'stop'];

async function main(argv) {
  const [command, ...rest] = argv;
  const flags = new Set(rest.filter((a) => a.startsWith('--')));
  const positional = rest.filter((a) => !a.startsWith('--'));
  switch (command) {
    case 'bootstrap':
      return bootstrap();
    case 'sync':
      return sync({ quiet: flags.has('--quiet') });
    case 'verify':
      return verify(positional);
    case 'status':
      return status({ json: flags.has('--json') });
    case 'start':
      return start(positional[0]);
    case 'stop':
      return stop(positional[0]);
    default:
      err(`usage: node scripts/dev.mjs <${COMMANDS.join('|')}> [args]`);
      return 2;
  }
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const startedAt = Date.now();
  const record = (code) => {
    // One line per invocation, so hook activity can be audited (docs/evidence, KIRO_USAGE.md).
    try {
      mkdirSync(PATHS.logs, { recursive: true });
      appendFileSync(
        join(PATHS.logs, 'invocations.log'),
        `${JSON.stringify({ at: new Date(startedAt).toISOString(), argv: process.argv.slice(2), exit: code, ms: Date.now() - startedAt, ppid: process.ppid })}\n`,
      );
    } catch {}
  };
  main(process.argv.slice(2)).then(
    (code) => {
      record(code);
      process.exit(code);
    },
    (error) => {
      err(error instanceof UserError ? `✗ ${error.message}` : error.stack ?? String(error));
      record(1);
      process.exit(1);
    },
  );
}
