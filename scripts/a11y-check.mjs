#!/usr/bin/env node
/**
 * Automated keyboard and screen-reader audit for every buildable app
 * (REQ-A11Y-01, REQ-A11Y-02). Zero dependencies; needs headless Chromium.
 *
 *   node scripts/a11y-check.mjs [app ...]
 *
 * For each app (production build, CSP on):
 *  1. Static: <html lang>, one <h1>, a <main id="main"> landmark, every
 *     interactive control has an accessible name (Chromium's AX tree), the
 *     score meter has role=meter with value attributes, one polite atomic live
 *     region, decorative SVG hidden from assistive tech.
 *  2. Keyboard: the first Tab lands on a visible skip link and Enter moves focus
 *     into <main>; Tab then reaches the fixture button, Enter on it loads the
 *     fixture; Tab walks every enabled control and each shows a focus ring.
 *  3. Motion: with prefers-reduced-motion: reduce, loading the fixture leaves
 *     no running CSS animations.
 */
import { launch, open, sleep, startPreview } from './lib/cdp.mjs';
import { ROOT, isBuildableApp, listWorkspacePackages } from './lib/workspace.mjs';

const INTERACTIVE_ROLES = new Set(['button', 'link', 'textbox', 'combobox', 'listbox', 'checkbox', 'radio', 'slider', 'spinbutton', 'switch', 'tab', 'menuitem', 'searchbox']);
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

const only = new Set(process.argv.slice(2));
const apps = listWorkspacePackages(ROOT).filter((p) => isBuildableApp(p) && (only.size === 0 || only.has(p.name)));

const describeActive = `(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const revisit = el.dataset.a11yVisited === '1';
  el.dataset.a11yVisited = '1';
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  return {
    tag: el.tagName.toLowerCase(),
    label: (el.getAttribute('aria-label') || el.textContent || el.id || '').trim().slice(0, 40),
    focusVisible: el.matches(':focus-visible'),
    ring: (cs.boxShadow && cs.boxShadow !== 'none') || (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0),
    onScreen: r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight * 50,
    isSkip: el.classList.contains('sf-skip-link'),
    revisit,
    inMain: !!el.closest('main'),
  };
})()`;

async function audit(app) {
  const smoke = app.pkg.specforge?.smoke ?? {};
  const problems = [];
  const notes = [];
  const preview = await startPreview(app.dir);
  const page = await launch();
  try {
    await open(page, preview.url);

    // ---- 1. Static structure ----
    const structure = await page.evaluate(`(() => ({
      lang: document.documentElement.lang,
      h1: document.querySelectorAll('h1').length,
      main: !!document.querySelector('main#main'),
      meters: [...document.querySelectorAll('[role=meter]')].map((m) => ['aria-valuemin','aria-valuemax','aria-valuenow','aria-label'].every((a) => m.hasAttribute(a))),
      live: [...document.querySelectorAll('[aria-live=polite]')].filter((e) => e.getAttribute('aria-atomic') === 'true').length,
      svgExposed: [...document.querySelectorAll('svg')].filter((s) => !s.closest('[aria-hidden=true]')).length,
    }))()`);
    if (!structure.lang) problems.push('<html> has no lang');
    if (structure.h1 !== 1) problems.push(`expected exactly one <h1>, found ${structure.h1}`);
    if (!structure.main) problems.push('no <main id="main"> landmark');
    if (structure.meters.length === 0 || !structure.meters.every(Boolean)) problems.push('score meter missing role=meter or its aria-value*/aria-label attributes');
    if (structure.live < 1) problems.push('no aria-live="polite" aria-atomic="true" announcement region');
    if (structure.svgExposed > 0) problems.push(`${structure.svgExposed} SVG(s) not hidden from assistive tech`);

    // Accessible names from Chromium's own accessibility tree.
    const { result } = await page.send('Accessibility.getFullAXTree');
    const unnamed = (result?.nodes ?? []).filter((n) => !n.ignored && INTERACTIVE_ROLES.has(n.role?.value) && !(n.name?.value ?? '').trim());
    if (unnamed.length > 0) problems.push(`${unnamed.length} interactive control(s) without an accessible name: ${unnamed.map((n) => n.role.value).join(', ')}`);

    // ---- 2. Keyboard ----
    await page.press('Tab');
    const first = await page.evaluate(describeActive);
    if (!first?.isSkip) problems.push(`first Tab focused ${first ? `${first.tag} "${first.label}"` : 'nothing'} instead of the skip link`);
    else {
      const top = await page.evaluate(`document.activeElement.getBoundingClientRect().top`);
      if (top < 0) problems.push('skip link is focused but off-screen');
      await page.press('Enter');
      await sleep(100);
      const inMain = await page.evaluate(`document.activeElement?.id === 'main' || !!document.activeElement?.closest('main')`);
      if (!inMain) problems.push('Enter on the skip link did not move focus into <main>');
    }

    // Tab to the fixture button and activate it with Enter.
    let loaded = !smoke.click;
    if (smoke.click) {
      for (let i = 0; i < 40; i++) {
        await page.press('Tab');
        const label = await page.evaluate(`document.activeElement?.textContent?.trim()`);
        if (label === smoke.click) {
          await page.press('Enter');
          loaded = smoke.waitFor ? await page.until(`document.body.textContent.includes(${JSON.stringify(smoke.waitFor)})`, 30000) : true;
          break;
        }
      }
      if (!loaded) problems.push(`could not reach and activate "${smoke.click}" with Tab + Enter`);
      else notes.push(`"${smoke.click}" activated with the keyboard`);
    }
    await sleep(300);

    // Walk the whole tab cycle once (until an element repeats) and check every stop shows a focus ring.
    await page.evaluate(`document.querySelectorAll('[data-a11y-visited]').forEach((e) => delete e.dataset.a11yVisited)`);
    const stops = [];
    let emptyPresses = 0;
    for (let i = 0; i < 200; i++) {
      await page.press('Tab');
      const d = await page.evaluate(describeActive);
      if (!d) {
        // Focus left the page (browser chrome) between cycles; keep pressing.
        if (++emptyPresses > 3) break;
        continue;
      }
      if (d.revisit) break;
      stops.push(d);
    }
    const noRing = stops.filter((s) => !(s.focusVisible && s.ring));
    if (noRing.length > 0) problems.push(`no visible focus ring on: ${noRing.map((s) => `${s.tag} "${s.label}"`).join('; ')}`);
    const unreachable = await page.evaluate(`[...document.querySelectorAll(${JSON.stringify(FOCUSABLE)})]
      .filter((e) => !e.dataset.a11yVisited && !e.classList.contains('sf-skip-link') && e.getClientRects().length > 0 && !e.closest('details:not([open]) > :not(summary)'))
      // A native radio group is one tab stop; the arrow keys move inside it (checked below).
      .filter((e) => !(e.type === 'radio' && e.name && [...document.getElementsByName(e.name)].some((r) => r.dataset.a11yVisited)))
      .map((e) => e.tagName.toLowerCase() + ' "' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30) + '"')`);
    if (unreachable.length > 0) problems.push(`not reachable with Tab: ${unreachable.join('; ')}`);
    notes.push(`${stops.length} tab stops, all with a focus ring`);

    // Radio groups: ArrowRight from the focused radio must select the next one.
    const radioName = await page.evaluate(`[...document.querySelectorAll('input[type=radio][data-a11y-visited]')][0]?.name ?? null`);
    if (radioName) {
      await page.evaluate(`[...document.getElementsByName(${JSON.stringify(radioName)})].find((r) => r.checked)?.focus()`);
      const before = await page.evaluate(`[...document.getElementsByName(${JSON.stringify(radioName)})].findIndex((r) => r.checked)`);
      await page.press('ArrowRight');
      await sleep(100);
      const after = await page.evaluate(`[...document.getElementsByName(${JSON.stringify(radioName)})].findIndex((r) => r.checked)`);
      if (after === before) problems.push('radio group: ArrowRight did not move the selection');
      else notes.push('radio group moves with the arrow keys');
    }

    // ---- 3. Reduced motion ----
    await open(page, preview.url, { reducedMotion: true });
    if (smoke.click) {
      await page.evaluate(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(smoke.click)})?.click()`);
      if (smoke.waitFor) await page.until(`document.body.textContent.includes(${JSON.stringify(smoke.waitFor)})`, 30000);
    }
    await sleep(200);
    const running = await page.evaluate(`document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getComputedTiming?.().duration ?? 0) > 1).length`);
    if (running > 0) problems.push(`${running} CSS animation(s) still running with prefers-reduced-motion: reduce`);
    else notes.push('no running animations under reduced motion');
  } finally {
    page.close();
    await preview.close();
  }
  return { problems, notes };
}

let failed = 0;
for (const app of apps) {
  try {
    const { problems, notes } = await audit(app);
    if (problems.length === 0) console.log(`✓ ${app.name}: ${notes.join(', ')}`);
    else {
      failed++;
      console.log(`✗ ${app.name}:\n    ${problems.join('\n    ')}`);
    }
  } catch (error) {
    failed++;
    console.log(`✗ ${app.name}: ${error.message}`);
  }
}
if (apps.length === 0) console.log('No buildable apps.');
process.exit(failed > 0 ? 1 : 0);
