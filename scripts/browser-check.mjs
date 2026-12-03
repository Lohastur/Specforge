#!/usr/bin/env node
/**
 * Headless Chromium smoke check over the DevTools protocol (zero dependencies).
 *
 *   node scripts/browser-check.mjs <url> [--click "Button text"] [--wait-for "text"] [--reduced-motion] [--timeout 15000]
 *
 * Loads the page in a fresh incognito-like profile, optionally clicks a button by
 * its visible text and waits for some text to appear, then prints JSON with the
 * rendered text, console errors, CSP violations and every network request that
 * left the page origin. Exits 1 if there were console errors or outbound requests.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const VALUE_FLAGS = ['--click', '--wait-for', '--timeout', '--chromium', '--serve', '--screenshot', '--then-click'];
function isFlagValue(a) {
  const i = args.indexOf(a);
  return i > 0 && VALUE_FLAGS.includes(args[i - 1]);
}
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const serveDir = flag('--serve');
let url = args.find((a) => !a.startsWith('--') && !isFlagValue(a));
if (!url && !serveDir) {
  console.error('usage: browser-check.mjs <url> | --serve <appDir> [--click text] [--wait-for text] [--reduced-motion]');
  process.exit(2);
}
const clickText = flag('--click');
const waitFor = flag('--wait-for');
const timeoutMs = Number(flag('--timeout') ?? 15000);
const chromium = flag('--chromium') ?? process.env.CHROMIUM ?? 'chromium';
const reducedMotion = args.includes('--reduced-motion');
const screenshotPath = flag('--screenshot');
const thenClick = flag('--then-click');

const profile = mkdtempSync(join(tmpdir(), 'specforge-chromium-'));
let previewServer;
const browser = spawn(
  chromium,
  ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cleanup() {
  browser.kill('SIGKILL');
  if (previewServer) await previewServer.close().catch(() => {});
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {}
}

/** Serves an app's built dist/ with Vite's preview server, in-process, on a free port. */
async function startPreview(appDir) {
  const root = resolve(appDir);
  const vite = await import(pathToFileURL(createRequire(join(root, 'package.json')).resolve('vite')).href);
  previewServer = await vite.preview({ root, logLevel: 'silent', preview: { host: '127.0.0.1', port: 0, strictPort: false, open: false } });
  const address = previewServer.httpServer.address();
  return `http://127.0.0.1:${address.port}/`;
}

async function devtoolsEndpoint() {
  let buffer = '';
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chromium did not start')), 15000);
    browser.stderr.on('data', (chunk) => {
      buffer += chunk;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buffer);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    browser.on('exit', (code) => reject(new Error(`Chromium exited with ${code}`)));
  });
}

async function main() {
  if (serveDir) url = await startPreview(serveDir);
  const browserWs = await devtoolsEndpoint();
  const httpBase = browserWs.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '');
  const targets = await (await fetch(`${httpBase}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));

  let nextId = 1;
  const waiting = new Map();
  const consoleErrors = [];
  const cspViolations = [];
  const requests = [];
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && waiting.has(msg.id)) {
      waiting.get(msg.id)(msg);
      waiting.delete(msg.id);
      return;
    }
    if (msg.method === 'Network.requestWillBeSent') requests.push({ url: msg.params.request.url, type: msg.params.type });
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
    if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    if (msg.method === 'Log.entryAdded') {
      const { level, text, source } = msg.params.entry;
      if (/Content Security Policy/i.test(text)) cspViolations.push(text);
      else if (level === 'error') consoleErrors.push(`[${source}] ${text}`);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = nextId++;
      waiting.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;

  await send('Network.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  const downloadDir = join(profile, 'downloads');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir }).catch(() => {});
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  if (reducedMotion) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Page.navigate', { url });

  const deadline = Date.now() + timeoutMs;
  const until = async (predicate) => {
    while (Date.now() < deadline) {
      if (await evaluate(predicate)) return true;
      await sleep(100);
    }
    return false;
  };

  await until(`document.readyState === 'complete' && document.querySelector('#root')?.childElementCount > 0`);
  let clicked = null;
  if (clickText) {
    clicked = await evaluate(`(() => {
      const b = [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === ${JSON.stringify(clickText)});
      if (!b) return false; b.click(); return true; })()`);
  }
  const found = waitFor ? await until(`document.body.textContent.includes(${JSON.stringify(waitFor)})`) : null;
  let thenClicked = null;
  if (thenClick) {
    thenClicked = await evaluate(`(() => {
      const b = [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === ${JSON.stringify(thenClick)});
      if (!b || b.disabled) return false; b.click(); return true; })()`);
    await sleep(1000);
  }
  await sleep(300);
  let downloads = [];
  try {
    downloads = readdirSync(downloadDir);
  } catch {}
  const text = await evaluate('document.body.innerText');
  const reducedMotionActive = await evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  if (screenshotPath) {
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    writeFileSync(screenshotPath, Buffer.from(shot.result.data, 'base64'));
  }

  const origin = new URL(url).origin;
  const outbound = requests.filter((r) => !r.url.startsWith(origin) && !/^(data|blob|chrome-extension|about):/.test(r.url));
  ws.close();
  return { url, clicked, waitedFor: waitFor ?? null, found, thenClicked, downloads, reducedMotionActive, consoleErrors, cspViolations, requests, outbound, text };
}

main()
  .then(async (report) => {
    await cleanup();
    console.log(JSON.stringify(report, null, 2));
    const failed = report.consoleErrors.length > 0 || report.outbound.length > 0 || report.cspViolations.length > 0 || report.found === false || report.clicked === false || report.thenClicked === false;
    process.exit(failed ? 1 : 0);
  })
  .catch(async (error) => {
    await cleanup();
    console.error(error);
    process.exit(2);
  });
