#!/usr/bin/env node
/**
 * scaffold-domain: instantiate a new SpecForge domain app from the Power's
 * template in well under 50 ms, with zero dependencies and zero LLM credits.
 *
 *   node scripts/scaffold-cookie.mjs [--slug app-3-banshee-ci-flakiness] [--title "Banshee CI Flakiness"]
 *                                    [--monster banshee] [--accent "#A855F7"] [--fixture path/to/sample.jsonl]
 *                                    [--emoji "😱"] [--tagline "One sentence shown under the title."]
 *                                    [--scheme dark|light] [--background "#0C0A12"]
 *                                    [--apps-dir apps] [--template dir]
 *   node scripts/scaffold-cookie.mjs --next-number     prints the next free app number
 *
 * Style comes from a few inputs: the accent, an optional background and
 * light/dark scheme. scripts/lib/palette.mjs derives every other costume token
 * and guarantees WCAG AA (4.5:1) for all text the shared UI renders.
 *
 * Defaults come from powers/specforge-power/cookiecutter.json. Template files
 * use TSX-safe __COOKIE_*__ tokens (no Jinja2 {{ }}, so JSX like style={{ }}
 * is never touched). The app is written to a hidden temp folder and renamed
 * into place, so the sync hook never sees a half-written app. Prints JSON:
 * { app, dir, files, elapsedMs, next }. It does not install or build; the
 * PostToolUse(shell) hook runs `dev.mjs sync`, which does both and serves it.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { HEX_COLOR } from './lib/contrast.mjs';
import { PALETTE_TOKENS, derivePalette } from './lib/palette.mjs';
import { ROOT, listWorkspacePackages } from './lib/workspace.mjs';

export const POWER_DIR = join(ROOT, 'powers', 'specforge-power');
export const DEFAULT_TEMPLATE = join(POWER_DIR, 'templates', 'domain-app');
const TEXT_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.js', '.mjs', '.json', '.jsonl', '.html', '.css', '.md', '.txt', '.svg']);
const MAX_FIXTURE_BYTES = 1_000_000;

export const MONSTER_EMOJI = {
  banshee: '😱',
  vampire: '🧛',
  zombie: '🧟',
  poltergeist: '👻',
  ghost: '👻',
  witch: '🧙',
  werewolf: '🐺',
  mummy: '🧻',
  skeleton: '💀',
  pumpkin: '🎃',
  bat: '🦇',
  spider: '🕷️',
  dragon: '🐉',
  kraken: '🐙',
  alien: '👽',
  robot: '🤖',
  demon: '😈',
  owl: '🦉',
  crow: '🐦‍⬛',
  cat: '🐈‍⬛',
  wraith: '🌫️',
  goblin: '👺',
  troll: '🧌',
};

export class ScaffoldError extends Error {}

// Titles and taglines land unescaped in HTML, JSX text, JSON and a CSS comment, so the characters
// that are special in any of those (" < > & { } ` \\ *) and control characters are refused.
const SAFE_TEXT = /^[^"<>&{}`\\*\p{Cc}]+$/u;

/** Required values: always validated (defaults come from cookiecutter.json). */
export const VALIDATORS = {
  slug: [/^app-\d+-[a-z0-9]+(-[a-z0-9]+)*$/, 'lowercase "app-<number>-<words>" such as app-3-banshee-ci-flakiness'],
  title: [
    { test: (v) => /^[\p{L}\p{N}]/u.test(v) && v.length <= 60 && v.trim() === v && SAFE_TEXT.test(v) },
    'up to 60 characters starting with a letter or digit; accents are fine, but not " < > & { } ` \\ *',
  ],
  monster: [/^[a-z]{2,20}$/, 'one lowercase word such as banshee'],
  accent: [HEX_COLOR, 'a #rrggbb colour such as #A855F7'],
  tagline: [{ test: (v) => v.length >= 1 && v.length <= 140 && v.trim() === v && SAFE_TEXT.test(v) }, 'one sentence of up to 140 characters, not " < > & { } ` \\ *'],
};

/** Optional values: validated only when given. */
export const OPTIONAL_VALIDATORS = {
  emoji: [/^\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Component}\u200d\ufe0f]{0,10}$/u, 'a single emoji such as 🦉'],
  scheme: [/^(dark|light)$/, 'dark or light'],
  background: [HEX_COLOR, 'a #rrggbb colour such as #0C0A12 (dark) or #FAF7F2 (light)'],
};

export function readDefaults() {
  const cookie = JSON.parse(readFileSync(join(POWER_DIR, 'cookiecutter.json'), 'utf8'));
  return { slug: cookie.app_slug, title: cookie.app_title, monster: cookie.monster_class, accent: cookie.accent_color, tagline: cookie.tagline };
}

/** App numbers already used by folders named app-<n>-… in `appsDir`. */
function usedAppNumbers(appsDir) {
  if (!existsSync(appsDir)) return [];
  return readdirSync(appsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => Number(/^app-(\d+)-/.exec(e.name)?.[1]))
    .filter(Number.isInteger);
}

/** Next unused app number in `appsDir` (default: the repo's apps/). */
export function nextAppNumber(appsDir = join(ROOT, 'apps')) {
  const used = usedAppNumbers(appsDir);
  return used.length === 0 ? 1 : Math.max(...used) + 1;
}

export function parseArgs(argv) {
  const options = {};
  const names = {
    '--slug': 'slug',
    '--title': 'title',
    '--monster': 'monster',
    '--accent': 'accent',
    '--tagline': 'tagline',
    '--emoji': 'emoji',
    '--scheme': 'scheme',
    '--background': 'background',
    '--fixture': 'fixture',
    '--apps-dir': 'appsDir',
    '--template': 'template',
  };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split(/=(.*)/s);
    const name = names[flag];
    if (!name) throw new ScaffoldError(`unknown option ${flag}. Options: ${Object.keys(names).join(', ')}`);
    const value = inline ?? argv[++i];
    if (value === undefined) throw new ScaffoldError(`${flag} needs a value`);
    options[name] = value;
  }
  return options;
}

/** `--bg-canvas` → `__COOKIE_CSS_BG_CANVAS__` */
export const cssToken = (name) => `__COOKIE_CSS_${name.slice(2).toUpperCase().replace(/-/g, '_')}__`;

/** Every token the template may use, derived from the user-facing values. */
export function buildTokens({ slug, title, monster, accent, tagline, emoji, scheme, background }) {
  const icon = emoji ?? MONSTER_EMOJI[monster] ?? '👻';
  const palette = derivePalette({ accent, background, scheme });
  const tokens = {
    __COOKIE_APP_SLUG__: slug,
    __COOKIE_APP_TITLE__: title,
    __COOKIE_TAGLINE__: tagline,
    __COOKIE_MONSTER_CLASS__: monster,
    __COOKIE_ACCENT_COLOR__: accent.toLowerCase(),
    __COOKIE_COLOR_SCHEME__: palette.scheme,
    __COOKIE_MONSTER_EMOJI__: icon,
    __COOKIE_MONSTER_EMOJI_URI__: encodeURIComponent(icon),
  };
  for (const name of PALETTE_TOKENS) tokens[cssToken(name)] = palette.tokens[name];
  Object.defineProperty(tokens, 'palette', { value: palette, enumerable: false });
  return tokens;
}

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? listFiles(join(dir, e.name)).map((f) => join(e.name, f)) : [e.name]))
    .sort();
}

function extensionOf(file) {
  const i = file.lastIndexOf('.');
  return i === -1 ? '' : file.slice(i).toLowerCase();
}

export function scaffold(rawOptions) {
  const started = performance.now();
  const defaults = readDefaults();
  const options = { ...defaults, ...Object.fromEntries(Object.entries(rawOptions).filter(([, v]) => v !== undefined)) };
  for (const [key, [pattern, hint]] of Object.entries(VALIDATORS)) {
    if (typeof options[key] !== 'string' || !pattern.test(options[key])) {
      throw new ScaffoldError(`invalid --${key} ${JSON.stringify(options[key])}: expected ${hint}`);
    }
  }
  for (const [key, [pattern, hint]] of Object.entries(OPTIONAL_VALIDATORS)) {
    if (options[key] !== undefined && (typeof options[key] !== 'string' || !pattern.test(options[key]))) {
      throw new ScaffoldError(`invalid --${key} ${JSON.stringify(options[key])}: expected ${hint}`);
    }
  }

  const appsDir = resolve(options.appsDir ?? join(ROOT, 'apps'));
  const templateDir = resolve(options.template ?? DEFAULT_TEMPLATE);
  const target = join(appsDir, options.slug);
  if (existsSync(target)) throw new ScaffoldError(`${relative(ROOT, target) || target} already exists; refusing to overwrite it`);
  if (resolve(appsDir) === resolve(ROOT, 'apps') && listWorkspacePackages(ROOT).some((p) => p.name === options.slug)) {
    throw new ScaffoldError(`a workspace package named ${options.slug} already exists`);
  }
  if (!existsSync(join(templateDir, 'package.json'))) throw new ScaffoldError(`template not found at ${templateDir}`);

  let fixture;
  if (options.fixture) {
    const fixturePath = resolve(options.fixture);
    if (!existsSync(fixturePath) || !statSync(fixturePath).isFile()) throw new ScaffoldError(`fixture ${options.fixture} is not a file`);
    if (statSync(fixturePath).size > MAX_FIXTURE_BYTES) throw new ScaffoldError(`fixture ${options.fixture} is larger than 1 MB`);
    fixture = readFileSync(fixturePath, 'utf8');
  }

  let tokens;
  try {
    tokens = buildTokens(options);
  } catch (error) {
    throw new ScaffoldError(error.message);
  }
  const warnings = [];
  const number = Number(/^app-(\d+)-/.exec(options.slug)[1]);
  if (usedAppNumbers(appsDir).includes(number)) warnings.push(`app number ${number} is already used; the next free number is ${nextAppNumber(appsDir)}`);
  if (!options.emoji && !MONSTER_EMOJI[options.monster]) warnings.push(`no emoji known for "${options.monster}"; using 👻 (pass --emoji to choose one)`);
  if (tokens.palette.adjustedBackground) {
    warnings.push(`background ${options.background} was too close to mid-grey for AA text; using ${tokens.palette.adjustedBackground}`);
  }
  // Longest first, so no token can match a prefix of another.
  const tokenPattern = new RegExp(Object.keys(tokens).sort((a, b) => b.length - a.length).join('|'), 'g');
  const staging = join(appsDir, `.${options.slug}.scaffold-${process.pid}`);
  rmSync(staging, { recursive: true, force: true });

  const files = listFiles(templateDir);
  try {
    for (const file of files) {
      const from = join(templateDir, file);
      const to = join(staging, file);
      mkdirSync(join(to, '..'), { recursive: true });
      if (!TEXT_EXTENSIONS.has(extensionOf(file))) {
        copyFileSync(from, to);
        continue;
      }
      let text = readFileSync(from, 'utf8').replace(tokenPattern, (t) => tokens[t]);
      if (file === join('src', 'fixtures', 'sample.jsonl') && fixture !== undefined) text = fixture;
      const leftover = /__COOKIE_[A-Z_]+__/.exec(text);
      if (leftover) throw new ScaffoldError(`${file} still contains ${leftover[0]} after substitution (unknown token in template)`);
      writeFileSync(to, text);
    }
    JSON.parse(readFileSync(join(staging, 'package.json'), 'utf8'));
    mkdirSync(appsDir, { recursive: true });
    renameSync(staging, target);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    if (error instanceof SyntaxError) throw new ScaffoldError(`generated package.json is not valid JSON: ${error.message}`);
    throw error;
  }

  const elapsedMs = Math.round((performance.now() - started) * 100) / 100;
  const relDir = relative(ROOT, target).split('\\').join('/');
  return {
    app: options.slug,
    dir: relDir,
    title: options.title,
    monsterClass: options.monster,
    emoji: tokens.__COOKIE_MONSTER_EMOJI__,
    scheme: tokens.palette.scheme,
    palette: tokens.palette.tokens,
    files: files.length,
    elapsedMs,
    warnings,
    next: [
      `The sync hook installs, builds and serves ${options.slug}; run \`node scripts/dev.mjs status\` for its URL.`,
      `Write exactly one rule at ${relDir}/src/rules/rule-<name>.ts exporting \`rule\` (see skills/scaffold-domain/references/rule-contract.md).`,
      'The PostFileCreate hook writes its property test; the write hook runs it and rebuilds.',
    ],
  };
}

const invokedDirectly = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  try {
    if (process.argv.includes('--next-number')) {
      console.log(nextAppNumber());
      process.exit(0);
    }
    console.log(JSON.stringify(scaffold(parseArgs(process.argv.slice(2))), null, 2));
  } catch (error) {
    console.error(error instanceof ScaffoldError ? `scaffold-cookie: ${error.message}` : (error.stack ?? String(error)));
    process.exit(1);
  }
}
