/**
 * Minimal headless-Chromium driver over the DevTools protocol (zero dependencies).
 * Used by browser-check.mjs and a11y-check.mjs.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Serves an app's built dist/ with Vite's preview server, in-process, on a free port. */
export async function startPreview(appDir) {
  const root = resolve(appDir);
  const vite = await import(pathToFileURL(createRequire(join(root, 'package.json')).resolve('vite')).href);
  const server = await vite.preview({ root, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0, strictPort: false, open: false } });
  return { url: `http://127.0.0.1:${server.httpServer.address().port}/`, close: () => server.close() };
}

/**
 * Launches headless Chromium with a throwaway profile (no extensions, no
 * history: equivalent to incognito) and returns a page session.
 */
export async function launch({ chromium = process.env.CHROMIUM ?? 'chromium', width = 1280, height = 900 } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'specforge-chromium-'));
  const browser = spawn(
    chromium,
    ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const close = () => {
    browser.kill('SIGKILL');
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {}
  };

  try {
    const browserWs = await new Promise((res, rej) => {
      let buffer = '';
      const timer = setTimeout(() => rej(new Error('Chromium did not start (set CHROMIUM=/path/to/chrome)')), 15000);
      browser.stderr.on('data', (chunk) => {
        buffer += chunk;
        const m = /DevTools listening on (ws:\/\/\S+)/.exec(buffer);
        if (m) {
          clearTimeout(timer);
          res(m[1]);
        }
      });
      browser.on('error', (e) => rej(e));
      browser.on('exit', (code) => rej(new Error(`Chromium exited with ${code}`)));
    });
    const httpBase = browserWs.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '');
    const targets = await (await fetch(`${httpBase}/json/list`)).json();
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));

    let nextId = 1;
    const waiting = new Map();
    const listeners = new Set();
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && waiting.has(msg.id)) {
        waiting.get(msg.id)(msg);
        waiting.delete(msg.id);
      } else if (msg.method) {
        for (const l of listeners) l(msg);
      }
    });
    const send = (method, params = {}) =>
      new Promise((res) => {
        const id = nextId++;
        waiting.set(id, res);
        ws.send(JSON.stringify({ id, method, params }));
      });
    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(`page error: ${r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text}`);
      return r.result?.result?.value;
    };
    const until = async (predicate, timeoutMs = 15000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (await evaluate(predicate)) return true;
        await sleep(100);
      }
      return false;
    };
    const press = async (key, { shift = false } = {}) => {
      const codes = { Tab: 9, Enter: 13, Space: 32, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
      const base = { key: key === 'Space' ? ' ' : key, code: key, windowsVirtualKeyCode: codes[key], modifiers: shift ? 8 : 0 };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(key === 'Enter' ? { text: '\r' } : key === 'Space' ? { text: ' ' } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Log.enable');
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

    return { send, evaluate, until, press, onEvent: (fn) => listeners.add(fn), profile, close: () => (ws.close(), close()) };
  } catch (error) {
    close();
    throw error;
  }
}

/** Navigates and waits until React has rendered into #root. */
export async function open(page, url, { reducedMotion = false } = {}) {
  if (reducedMotion) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.send('Page.navigate', { url });
  return page.until(`document.readyState === 'complete' && document.querySelector('#root')?.childElementCount > 0`);
}
