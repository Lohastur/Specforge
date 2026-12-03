import { createServer, connect } from 'node:net';

export const DEFAULT_HOST = '127.0.0.1';

/** True when nothing is listening on host:port (we can bind it ourselves). */
export function isPortFree(port, host = DEFAULT_HOST) {
  return new Promise((resolve) => {
    const server = createServer();
    server.unref();
    server.once('error', () => resolve(false));
    server.listen({ port, host, exclusive: true }, () => server.close(() => resolve(true)));
  });
}

/** First free port >= start that is not in `taken`. */
export async function findFreePort(start, taken = new Set(), { host = DEFAULT_HOST, maxTries = 200 } = {}) {
  for (let port = start; port < start + maxTries && port <= 65535; port++) {
    if (taken.has(port)) continue;
    if (await isPortFree(port, host)) return port;
  }
  throw new Error(`No free port found in ${start}..${start + maxTries - 1}`);
}

/** True when a TCP connection to host:port succeeds. */
export function portAccepts(port, host = DEFAULT_HOST, timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = connect({ port, host });
    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/** Polls `url` until it answers with HTTP 200, the deadline passes, or `abort()` returns a reason. */
export async function waitForHttp(url, { timeoutMs = 20_000, abort = () => null } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'timeout';
  while (Date.now() < deadline) {
    const reason = abort();
    if (reason) throw new Error(reason);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
      await res.arrayBuffer();
      if (res.ok) return;
      lastError = `HTTP ${res.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`${url} did not respond in ${timeoutMs} ms (${lastError})`);
}
