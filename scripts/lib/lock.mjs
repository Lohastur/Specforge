import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import { isPidAlive } from './state.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tryCreate(path) {
  try {
    const fd = openSync(path, 'wx');
    writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }));
    closeSync(fd);
    return true;
  } catch (error) {
    if (error.code === 'EEXIST') return false;
    throw error;
  }
}

function isStale(path, staleMs, pidAlive) {
  try {
    const holder = JSON.parse(readFileSync(path, 'utf8'));
    return !pidAlive(holder.pid) || Date.now() - holder.at > staleMs;
  } catch {
    // Unreadable or half-written lock file: treat as stale.
    return true;
  }
}

/**
 * Takes an exclusive lock file. Returns a release function, or null if the
 * lock is still held by a live process after `waitMs`.
 */
export async function acquireLock(path, { waitMs = 0, staleMs = 120_000, pollMs = 100, pidAlive = isPidAlive } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  const deadline = Date.now() + waitMs;
  for (;;) {
    if (tryCreate(path)) {
      let released = false;
      return () => {
        if (released) return;
        released = true;
        try {
          unlinkSync(path);
        } catch {}
      };
    }
    if (isStale(path, staleMs, pidAlive)) {
      try {
        unlinkSync(path);
      } catch {}
      continue;
    }
    if (Date.now() >= deadline) return null;
    await sleep(pollMs);
  }
}
