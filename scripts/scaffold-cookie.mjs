#!/usr/bin/env node
/**
 * scaffold-domain: instantiate a new SpecForge domain app from the Power's
 * template in well under 50 ms, with zero dependencies and zero LLM credits.
 *
 *   node scripts/scaffold-cookie.mjs [--slug app-3-banshee-ci-flakiness] [--title "Banshee CI Flakiness"]
 *                                    [--monster banshee] [--accent "#A855F7"] [--fixture path/to/sample.jsonl]
 *                                    [--apps-dir apps] [--template dir]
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
import { readableOn, textOn, HEX_COLOR } from './lib/contrast.mjs';
import { ROOT, listWorkspacePackages } from './lib/workspace.mjs';

export const POWER_DIR = join(ROOT, 'powers', 'specforge-power');
export const DEFAULT_TEMPLATE = join(POWER_DIR, 'templates', 'domain-app');
// Must match templates/domain-app/src/costume.css. Accent text is derived against the lighter surface,
// which guarantees AA on both (lighter text only gains contrast on the darker one).
export const TEMPLATE_SURFACES = { card: '#15111c', raised: '#1d1727' };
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
};

export class ScaffoldError extends Error {}

export const VALIDATORS = {
  slug: [/^app-\d+-[a-z0-9]+(-[a-z0-9]+)*$/, 'lowercase "app-<number>-<words>" such as app-3-banshee-ci-flakiness'],
  // No quotes, angle brackets or ampersands: the title lands in HTML, JSX and JSON unescaped.
  title: [/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,59}$/, 'letters, digits, spaces, dots, dashes or underscores (max 60 characters)'],
  monster: [/^[a-z]{2,20}$/, 'one lowercase word such as banshee'],
  accent: [HEX_COLOR, 'a #rrggbb colour such as #A855F7'],
};

export function readDefaults() {
  const cookie = JSON.parse(readFileSync(join(POWER_DIR, 'cookiecutter.json'), 'utf8'));
  return { slug: cookie.app_slug, title: cookie.app_title, monster: cookie.monster_class, accent: cookie.accent_color };
}

export function parseArgs(argv) {
  const options = {};
  const names = { '--slug': 'slug', '--title': 'title', '--monster': 'monster', '--accent': 'accent', '--fixture': 'fixture', '--apps-dir': 'appsDir', '--template': 'template' };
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

/** Every token the template may use, derived from the four user-facing values. */
export function buildTokens({ slug, title, monster, accent }) {
  const emoji = MONSTER_EMOJI[monster] ?? '👻';
  const accentHex = accent.toLowerCase();
  return {
    __COOKIE_APP_SLUG__: slug,
    __COOKIE_APP_TITLE__: title,
    __COOKIE_MONSTER_CLASS__: monster,
    __COOKIE_ACCENT_COLOR__: accentHex,
    __COOKIE_ACCENT_TEXT__: readableOn(accentHex, TEMPLATE_SURFACES.raised, 4.5),
    __COOKIE_ACCENT_CONTRAST__: textOn(accentHex),
    __COOKIE_MONSTER_EMOJI__: emoji,
    __COOKIE_MONSTER_EMOJI_URI__: encodeURIComponent(emoji),
  };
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

  const tokens = buildTokens(options);
  const tokenPattern = new RegExp(Object.keys(tokens).join('|'), 'g');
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
    accent: tokens.__COOKIE_ACCENT_COLOR__,
    files: files.length,
    elapsedMs,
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
    console.log(JSON.stringify(scaffold(parseArgs(process.argv.slice(2))), null, 2));
  } catch (error) {
    console.error(error instanceof ScaffoldError ? `scaffold-cookie: ${error.message}` : (error.stack ?? String(error)));
    process.exit(1);
  }
}
