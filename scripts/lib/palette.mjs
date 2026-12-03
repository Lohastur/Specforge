/**
 * Costume palettes for domain apps: derive every token in a costume.css from
 * a few colours chosen by a human or an LLM (accent, optional background,
 * light/dark scheme) and guarantee WCAG AA (4.5:1) for every text/background
 * pair the shared UI actually renders.
 */
import { contrastRatio, mix, relativeLuminance, textOn } from './contrast.mjs';

/**
 * Text/background pairs that occur in the UI: `[text token, background, where]`.
 * `privacy-banner` is the banner background: --ok mixed 10% into --bg-canvas.
 */
export const TEXT_PAIRS = [
  ['--text-primary', '--bg-canvas', 'body text'],
  ['--text-primary', '--surface-card', 'panel text'],
  ['--text-primary', '--surface-raised', 'card text'],
  ['--text-primary', 'privacy-banner', 'privacy banner headline'],
  ['--text-muted', '--bg-canvas', 'footer, help text'],
  ['--text-muted', '--surface-card', 'help text in panels'],
  ['--text-muted', '--surface-raised', 'card metadata'],
  ['--text-muted', 'privacy-banner', 'privacy banner detail'],
  ['--accent-text', '--surface-card', 'panel titles, ghost buttons'],
  ['--accent-text', '--surface-raised', 'card amounts, chips'],
  ['--accent-text', '--bg-canvas', 'links'],
  ['--accent-contrast', '--accent-primary', 'filled buttons, skip link'],
  ['--accent-alert', '--surface-card', 'parse warnings'],
  ['--accent-alert', '--surface-raised', 'alert amounts'],
  ['--accent-alert', '--bg-canvas', 'latency badge over budget'],
  ['--ok', '--surface-card', 'chain verified'],
  ['--ok', '--bg-canvas', 'latency badge within budget'],
  ['--ok', 'privacy-banner', 'privacy banner border/text'],
];

export const PALETTE_TOKENS = [
  '--bg-canvas',
  '--surface-card',
  '--surface-raised',
  '--border-subtle',
  '--accent-primary',
  '--accent-text',
  '--accent-contrast',
  '--accent-alert',
  '--ok',
  '--text-primary',
  '--text-muted',
];

export function resolveToken(tokens, name) {
  if (name === 'privacy-banner') return mix(tokens['--bg-canvas'], tokens['--ok'], 0.1);
  return tokens[name];
}

/** Every pair below `ratio`, as `{ fg, bg, where, ratio }`. Empty means the palette passes. */
export function checkPalette(tokens, ratio = 4.5) {
  const failures = [];
  for (const [fg, bg, where] of TEXT_PAIRS) {
    const r = contrastRatio(resolveToken(tokens, fg), resolveToken(tokens, bg));
    if (Number(r.toFixed(2)) < ratio) failures.push({ fg, bg, where, ratio: Number(r.toFixed(2)) });
  }
  return failures;
}

/** Below this luminance white text reads better than black (the WCAG crossover). */
const SCHEME_THRESHOLD = 0.179;

export function schemeOf(background) {
  return relativeLuminance(background) < SCHEME_THRESHOLD ? 'dark' : 'light';
}

const DEFAULTS = {
  dark: { background: '#0c0a12', text: '#f8fafc', alert: '#f59e0b', ok: '#4ade80' },
  light: { background: '#faf7f2', text: '#1c1626', alert: '#b45309', ok: '#15803d' },
};

/** Moves `color` toward `toward` just enough to reach `ratio` on every background. */
export function ensureContrast(color, backgrounds, toward, ratio = 4.5) {
  for (let step = 0; step <= 40; step++) {
    const candidate = mix(color, toward, step / 40);
    if (backgrounds.every((bg) => contrastRatio(candidate, bg) >= ratio + 0.005)) return candidate;
  }
  return toward;
}

function build(scheme, bg, accent, text, alert) {
  const d = DEFAULTS[scheme];
  const away = scheme === 'dark' ? '#ffffff' : '#000000';
  const card = scheme === 'dark' ? mix(mix(bg, accent, 0.04), '#ffffff', 0.02) : mix(mix(bg, '#ffffff', 0.65), accent, 0.015);
  const raised = scheme === 'dark' ? mix(card, '#ffffff', 0.04) : mix(card, accent, 0.05);
  const border = mix(mix(card, accent, 0.15), away, 0.12);
  const ok = ensureContrast(d.ok, [bg, card, raised, mix(bg, d.ok, 0.1)], away);
  const banner = mix(bg, ok, 0.1);
  const surfaces = [bg, card, raised, banner];
  const textPrimary = ensureContrast(text ?? d.text, surfaces, away, 7);
  return {
    '--bg-canvas': bg,
    '--surface-card': card,
    '--surface-raised': raised,
    '--border-subtle': border,
    '--accent-primary': accent,
    '--accent-text': ensureContrast(accent, [bg, card, raised], away),
    '--accent-contrast': textOn(accent),
    '--accent-alert': ensureContrast(alert ?? d.alert, [bg, card, raised], away),
    '--ok': ok,
    '--text-primary': textPrimary,
    // Muted text keeps a hint of the accent so each costume's greys feel like its own.
    '--text-muted': ensureContrast(mix(mix(textPrimary, bg, 0.4), accent, 0.1), surfaces, away),
  };
}

/**
 * Full costume palette from an accent and, optionally, a background, scheme,
 * text and alert colour. The scheme is inferred from the background when only
 * the background is given. If the requested background is too close to
 * mid-grey for every pair to reach AA, it is pushed toward black (dark) or
 * white (light) until it does; `adjustedBackground` reports that.
 *
 * @returns {{ scheme: 'dark' | 'light', tokens: Record<string, string>, adjustedBackground: string | null }}
 */
export function derivePalette({ accent, background, scheme, text, alert }) {
  const accentHex = accent.toLowerCase();
  const inferred = background ? schemeOf(background) : undefined;
  if (scheme && inferred && scheme !== inferred) {
    throw new RangeError(`background ${background} is a ${inferred} colour but --scheme ${scheme} was requested; pick a ${scheme === 'dark' ? 'darker' : 'lighter'} background or drop --scheme`);
  }
  const s = scheme ?? inferred ?? 'dark';
  const requested = (background ?? DEFAULTS[s].background).toLowerCase();
  const extreme = s === 'dark' ? '#000000' : '#ffffff';
  for (let step = 0; step <= 20; step++) {
    const bg = mix(requested, extreme, step / 20);
    const tokens = build(s, bg, accentHex, text?.toLowerCase(), alert?.toLowerCase());
    if (checkPalette(tokens).length === 0) return { scheme: s, tokens, adjustedBackground: step === 0 ? null : bg };
  }
  throw new Error(`could not derive an accessible palette for accent ${accent} on ${requested}`);
}

/** costume.css text for a derived palette. */
export function costumeCss(palette, title = 'Domain app') {
  const lines = PALETTE_TOKENS.map((name) => `  ${name}: ${palette.tokens[name]};`);
  return `/* ${title} costume. Derived by scripts/lib/palette.mjs; every text pair reaches WCAG AA. */\n:root {\n  color-scheme: ${palette.scheme};\n${lines.join('\n')}\n}\n`;
}

/*
 * CLI: print a costume.css for a new style, e.g. to restyle an existing app.
 *   node scripts/lib/palette.mjs --accent "#C2A14D" [--background "#F4ECD8"] [--scheme light] [--title "Lechuza"]
 */
const invoked = process.argv[1] !== undefined && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href;
if (invoked) {
  const args = process.argv.slice(2);
  const get = (flag) => {
    const i = args.indexOf(flag);
    return i === -1 ? undefined : args[i + 1];
  };
  try {
    const accent = get('--accent');
    if (!accent) throw new Error('--accent "#rrggbb" is required');
    const palette = derivePalette({ accent, background: get('--background'), scheme: get('--scheme') });
    if (palette.adjustedBackground) process.stderr.write(`note: background adjusted to ${palette.adjustedBackground} to keep AA contrast\n`);
    process.stdout.write(costumeCss(palette, get('--title')));
  } catch (error) {
    process.stderr.write(`palette: ${error.message}\n`);
    process.exit(1);
  }
}
