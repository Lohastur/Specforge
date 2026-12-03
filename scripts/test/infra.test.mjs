import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acquireLock } from '../lib/lock.mjs';
import { findFreePort, isPortFree } from '../lib/ports.mjs';
import { isOurServer, partitionServers, readRegistry, writeRegistry } from '../lib/state.mjs';
import { buildFingerprint, fingerprint } from '../lib/stamps.mjs';

const temp = mkdtempSync(join(tmpdir(), 'specforge-scripts-'));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

function listen(port) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen({ port, host: '127.0.0.1' }, () => resolve(server));
  });
}

describe('ports', () => {
  let blocker;
  let base;
  beforeAll(async () => {
    base = await findFreePort(47000);
    blocker = await listen(base);
  });
  afterAll(() => blocker.close());

  it('detects a busy port and skips it', async () => {
    expect(await isPortFree(base)).toBe(false);
    const port = await findFreePort(base);
    expect(port).toBeGreaterThan(base);
    expect(await isPortFree(port)).toBe(true);
  });

  it('respects ports reserved by other apps', async () => {
    const next = await findFreePort(base);
    expect(await findFreePort(base, new Set([next]))).toBeGreaterThan(next);
  });
});

describe('server registry', () => {
  it('round-trips atomically and survives a corrupt file', () => {
    const dir = join(temp, 'registry');
    expect(readRegistry(dir)).toEqual({ servers: {} });
    const registry = { servers: { 'app-1': { app: 'app-1', port: 5173, pid: 1, url: 'http://127.0.0.1:5173/', startedAt: 'x' } } };
    writeRegistry(dir, registry);
    expect(readRegistry(dir)).toEqual(registry);
    writeFileSync(join(dir, 'servers.json'), '{"servers": {');
    expect(readRegistry(dir)).toEqual({ servers: {} });
  });

  it('treats dead PIDs, reused PIDs and closed ports as dead', async () => {
    const registry = {
      servers: {
        alive: { app: 'alive', port: 1, pid: 10 },
        deadPid: { app: 'deadPid', port: 2, pid: 11 },
        closedPort: { app: 'closedPort', port: 3, pid: 12 },
      },
    };
    const { live, dead } = await partitionServers(registry, {
      isServer: (e) => e.pid !== 11,
      accepts: async (port) => port !== 3,
    });
    expect(Object.keys(live)).toEqual(['alive']);
    expect(Object.keys(dead).sort()).toEqual(['closedPort', 'deadPid']);
  });

  it('never claims an unrelated live process as a server (PID reuse guard)', () => {
    const entry = { pid: 42, port: 5173 };
    const alive = () => true;
    expect(isOurServer(entry, { pidAlive: alive, commandLine: () => 'node /x/vite/bin/vite.js preview --port 5173 --strictPort' })).toBe(true);
    expect(isOurServer(entry, { pidAlive: alive, commandLine: () => 'node /x/vite/bin/vite.js preview --port 5174 --strictPort' })).toBe(false);
    expect(isOurServer(entry, { pidAlive: alive, commandLine: () => '/usr/bin/firefox' })).toBe(false);
    expect(isOurServer(entry, { pidAlive: () => false, commandLine: () => 'vite preview --port 5173' })).toBe(false);
  });
});

describe('lock', () => {
  it('lets only one holder in, then frees on release', async () => {
    const path = join(temp, 'lock', 'sync.lock');
    const release = await acquireLock(path);
    expect(release).toBeTypeOf('function');
    expect(await acquireLock(path, { waitMs: 200 })).toBeNull();
    release();
    const again = await acquireLock(path);
    expect(again).toBeTypeOf('function');
    again();
  });

  it('blocks a second OS process while held', async () => {
    const path = join(temp, 'lock2', 'sync.lock');
    const release = await acquireLock(path);
    const child = spawn(
      process.execPath,
      ['--input-type=module', '-e', `import { acquireLock } from ${JSON.stringify(new URL('../lib/lock.mjs', import.meta.url).href)}; const r = await acquireLock(${JSON.stringify(path)}, { waitMs: 300 }); process.stdout.write(r ? 'got' : 'blocked'); r?.();`],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    );
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    await new Promise((r) => child.on('exit', r));
    expect(output).toBe('blocked');
    release();
  });

  it('breaks a stale lock left by a dead process', async () => {
    const path = join(temp, 'lock3', 'sync.lock');
    mkdirSync(join(temp, 'lock3'), { recursive: true });
    writeFileSync(path, JSON.stringify({ pid: 999_999_999, at: Date.now() }));
    const release = await acquireLock(path);
    expect(release).toBeTypeOf('function');
    expect(JSON.parse(readFileSync(path, 'utf8')).pid).toBe(process.pid);
    release();
  });
});

describe('fingerprints', () => {
  it('change when a source file changes, and ignore dist and node_modules', () => {
    const root = join(temp, 'fp');
    mkdirSync(join(root, 'apps/a/src'), { recursive: true });
    mkdirSync(join(root, 'apps/a/dist'), { recursive: true });
    mkdirSync(join(root, 'packages/core/src'), { recursive: true });
    writeFileSync(join(root, 'apps/a/src/x.ts'), 'one');
    writeFileSync(join(root, 'packages/core/src/y.ts'), 'core');
    const packages = [
      { name: 'a', relDir: 'apps/a', workspaceDeps: ['core'] },
      { name: 'core', relDir: 'packages/core', workspaceDeps: [] },
    ];
    const app = packages[0];
    const first = buildFingerprint(app, packages, root);
    writeFileSync(join(root, 'apps/a/dist/out.js'), 'built');
    expect(buildFingerprint(app, packages, root)).toBe(first);
    writeFileSync(join(root, 'apps/a/src/x.ts'), 'two');
    const second = buildFingerprint(app, packages, root);
    expect(second).not.toBe(first);
    const later = new Date(Date.now() + 5000);
    utimesSync(join(root, 'packages/core/src/y.ts'), later, later);
    expect(buildFingerprint(app, packages, root)).not.toBe(second);
    expect(fingerprint(root, ['missing-file'])).toMatch(/^[0-9a-f]{16}$/);
  });
});
