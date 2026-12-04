#!/usr/bin/env node
/**
 * Headless Chromium smoke check over the DevTools protocol (zero dependencies).
 *
 *   node scripts/browser-check.mjs <url> | --serve <appDir>
 *        [--click "Button text"] [--wait-for "text"] [--then-click "Button text"]
 *        [--reduced-motion] [--screenshot out.png] [--timeout 15000]
 *
 * Loads the page in a fresh incognito-like profile, optionally clicks a button by
 * its visible text and waits for some text to appear, then prints JSON with the
 * rendered text, console errors, CSP violations, downloads and every network
 * request that left the page origin. Exits 1 on console errors, CSP violations,
 * outbound requests, or a missing button or text.
 */
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, open, sleep, startPreview } from './lib/cdp.mjs';

const args = process.argv.slice(2);
const VALUE_FLAGS = ['--click', '--wait-for', '--timeout', '--serve', '--screenshot', '--then-click'];
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]));
const serveDir = flag('--serve');
if (positional.length === 0 && !serveDir) {
  console.error('usage: browser-check.mjs <url> | --serve <appDir> [--click text] [--wait-for text] [--then-click text] [--reduced-motion] [--screenshot file]');
  process.exit(2);
}
const clickText = flag('--click');
const waitFor = flag('--wait-for');
const thenClick = flag('--then-click');
const screenshotPath = flag('--screenshot');
const timeoutMs = Number(flag('--timeout') ?? 15000);
const reducedMotion = args.includes('--reduced-motion');

const findButton = (text) => `[...document.querySelectorAll('button')].find((el) => el.textContent.trim() === ${JSON.stringify(text)})`;
const clickButton = (text) => `(() => {
  const b = ${findButton(text)};
  if (!b || b.disabled) return false; b.click(); return true; })()`;
/** Waits until the button exists and is enabled (apps evaluate on load, sometimes in a worker), then clicks it. */
async function clickWhenReady(page, text, timeout) {
  await page.until(`(() => { const b = ${findButton(text)}; return !!b && !b.disabled; })()`, timeout);
  return page.evaluate(clickButton(text));
}

async function main() {
  const preview = serveDir ? await startPreview(serveDir) : null;
  const url = preview?.url ?? positional[0];
  const page = await launch();
  try {
    const consoleErrors = [];
    const cspViolations = [];
    const requests = [];
    page.onEvent((msg) => {
      if (msg.method === 'Network.requestWillBeSent') requests.push({ url: msg.params.request.url, type: msg.params.type });
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
      if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
      if (msg.method === 'Log.entryAdded') {
        const { level, text, source } = msg.params.entry;
        if (/Content Security Policy/i.test(text)) cspViolations.push(text);
        else if (level === 'error') consoleErrors.push(`[${source}] ${text}`);
      }
    });
    const downloadDir = join(page.profile, 'downloads');
    await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir }).catch(() => {});

    await open(page, url, { reducedMotion });
    const clicked = clickText ? await clickWhenReady(page, clickText, timeoutMs) : null;
    const found = waitFor ? await page.until(`document.body.textContent.includes(${JSON.stringify(waitFor)})`, timeoutMs) : null;
    let thenClicked = null;
    if (thenClick) {
      thenClicked = await clickWhenReady(page, thenClick, timeoutMs);
      await sleep(1000);
    }
    await sleep(300);
    const text = await page.evaluate('document.body.innerText');
    const reducedMotionActive = await page.evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
    if (screenshotPath) {
      const shot = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      writeFileSync(screenshotPath, Buffer.from(shot.result.data, 'base64'));
    }
    let downloads = [];
    try {
      downloads = readdirSync(downloadDir);
    } catch {}
    const origin = new URL(url).origin;
    const outbound = requests.filter((r) => !r.url.startsWith(origin) && !/^(data|blob|chrome-extension|about):/.test(r.url));
    return { url, clicked, waitedFor: waitFor ?? null, found, thenClicked, downloads, reducedMotionActive, consoleErrors, cspViolations, requests, outbound, text };
  } finally {
    page.close();
    await preview?.close();
  }
}

main().then(
  (report) => {
    console.log(JSON.stringify(report, null, 2));
    const failed =
      report.consoleErrors.length > 0 || report.outbound.length > 0 || report.cspViolations.length > 0 || report.found === false || report.clicked === false || report.thenClicked === false;
    process.exit(failed ? 1 : 0);
  },
  (error) => {
    console.error(error);
    process.exit(2);
  },
);
