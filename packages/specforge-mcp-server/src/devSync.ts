/**
 * Runs the repository's dev workflow after a scaffold. MCP tool calls do not
 * trigger the PostToolUse `shell` hook, so the scaffold tool calls the same
 * `dev.mjs sync` the hook would run, then reads the app's URL from `status`.
 */
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import type { SyncOutcome } from './tools.ts';

const MAX_OUTPUT_BYTES = 1024 * 1024;

interface RunError extends Error {
  stdout?: string;
  stderr?: string;
}

function run(args: readonly string[], cwd: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, args, { cwd, timeout: timeoutMs, maxBuffer: MAX_OUTPUT_BYTES, shell: false }, (error, stdout, stderr) => {
      if (error) reject(Object.assign(error as RunError, { stdout, stderr }));
      else resolve(stdout);
    });
  });
}

function lastLines(text: string | undefined, count: number): string {
  return (text ?? '').trim().split('\n').slice(-count).join('\n');
}

export async function syncApp(root: string, slug: string): Promise<SyncOutcome> {
  const dev = join(root, 'scripts', 'dev.mjs');
  const started = performance.now();
  try {
    await run([dev, 'sync', '--quiet'], root, 180_000);
  } catch (error) {
    const e = error as RunError;
    const detail = lastLines(e.stderr, 8) || lastLines(e.stdout, 8) || e.message;
    return { ok: false, ms: performance.now() - started, url: null, error: `dev.mjs sync failed; see .specforge/logs/. ${detail}` };
  }
  const ms = performance.now() - started;

  try {
    const status = JSON.parse(await run([dev, 'status', '--json'], root, 30_000)) as {
      apps?: readonly { app: string; server: { url?: string } | null }[];
    };
    const url = status.apps?.find((a) => a.app === slug)?.server?.url ?? null;
    return { ok: true, ms, url };
  } catch {
    return { ok: true, ms, url: null };
  }
}
