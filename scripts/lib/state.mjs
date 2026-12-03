import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { portAccepts } from './ports.mjs';

/** Writes JSON via a temp file and rename, so readers never see a partial file. */
export function writeJsonAtomic(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  renameSync(tmp, path);
}

export function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

export const statePaths = (stateDir) => ({
  dir: stateDir,
  servers: join(stateDir, 'servers.json'),
  state: join(stateDir, 'state.json'),
  lock: join(stateDir, 'sync.lock'),
  logs: join(stateDir, 'logs'),
});

/**
 * @typedef {object} ServerEntry
 * @property {string} app
 * @property {number} port
 * @property {number} pid
 * @property {string} url
 * @property {string} startedAt
 */

/** @returns {{ servers: Record<string, ServerEntry> }} */
export function readRegistry(stateDir) {
  const data = readJson(statePaths(stateDir).servers, null);
  return data && typeof data.servers === 'object' && data.servers !== null ? data : { servers: {} };
}

export function writeRegistry(stateDir, registry) {
  writeJsonAtomic(statePaths(stateDir).servers, registry);
}

/** @returns {{ installStamp: string | null, builds: Record<string, string>, ports: Record<string, number>, paused: string[] }} */
export function readState(stateDir) {
  const data = readJson(statePaths(stateDir).state, {});
  return {
    installStamp: typeof data.installStamp === 'string' ? data.installStamp : null,
    builds: data.builds && typeof data.builds === 'object' ? data.builds : {},
    ports: data.ports && typeof data.ports === 'object' ? data.ports : {},
    paused: Array.isArray(data.paused) ? data.paused : [],
  };
}

export function writeState(stateDir, state) {
  writeJsonAtomic(statePaths(stateDir).state, state);
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

/** Command line of a process, or null if it cannot be read. */
export function processCommandLine(pid) {
  try {
    return readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').join(' ').trim();
  } catch {}
  try {
    const r = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' });
    return r.status === 0 ? r.stdout.trim() : null;
  } catch {
    return null;
  }
}

/**
 * True only when `entry.pid` is alive AND is our `vite preview` for `entry.port`.
 * Guards against PID reuse: we never treat (or kill) an unrelated process as a server.
 */
export function isOurServer(entry, { pidAlive = isPidAlive, commandLine = processCommandLine } = {}) {
  if (!pidAlive(entry.pid)) return false;
  const cmd = commandLine(entry.pid);
  if (cmd === null) return true; // Platform without /proc or ps: fall back to the liveness check.
  return /\bvite\b/.test(cmd) && /\bpreview\b/.test(cmd) && new RegExp(`--port[ =]${entry.port}\\b`).test(cmd);
}

/**
 * Splits registry entries into live and dead ones. An entry is live only if
 * its process exists and its port still accepts connections.
 */
export async function partitionServers(registry, { isServer = isOurServer, accepts = portAccepts } = {}) {
  const live = {};
  const dead = {};
  for (const [app, entry] of Object.entries(registry.servers)) {
    const ok = isServer(entry) && (await accepts(entry.port));
    (ok ? live : dead)[app] = entry;
  }
  return { live, dead };
}
