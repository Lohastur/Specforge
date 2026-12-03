import { createHash } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { transitiveDeps } from './workspace.mjs';

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.specforge', '.vite', 'coverage']);

/** Collects `relPath|size|mtimeMs` lines for a file or directory tree. */
function collect(root, rel, out) {
  const abs = join(root, rel);
  let stat;
  try {
    stat = statSync(abs);
  } catch {
    out.push(`${rel}|missing`);
    return;
  }
  if (stat.isDirectory()) {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
      collect(root, rel === '' ? entry.name : `${rel}/${entry.name}`, out);
    }
  } else {
    out.push(`${rel}|${stat.size}|${Math.trunc(stat.mtimeMs)}`);
  }
}

/** Cheap content fingerprint of the given root-relative paths, based on size and mtime. */
export function fingerprint(root, relPaths) {
  const lines = [];
  for (const rel of [...relPaths].sort()) collect(root, rel, lines);
  lines.sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
}

const APP_INPUTS = ['src', 'public', 'index.html', 'package.json', 'tsconfig.json', 'vite.config.ts', 'test'];
const PACKAGE_INPUTS = ['src', 'package.json', 'tsconfig.json'];

/** Everything that can change an app's `vite build` output, including its workspace dependencies. */
export function buildFingerprint(app, packages, root) {
  const rels = APP_INPUTS.map((f) => `${app.relDir}/${f}`);
  for (const depName of transitiveDeps(app.name, packages)) {
    const dep = packages.find((p) => p.name === depName);
    if (dep) rels.push(...PACKAGE_INPUTS.map((f) => `${dep.relDir}/${f}`));
  }
  rels.push('tsconfig.base.json');
  return fingerprint(root, rels);
}

/** Everything that requires `pnpm install` when it changes. */
export function installFingerprint(packages, root) {
  return fingerprint(root, ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'package.json', ...packages.map((p) => `${p.relDir}/package.json`)]);
}

/** True when the root and every package with dependencies have a node_modules folder. */
export function nodeModulesReady(packages, root) {
  if (!existsSync(join(root, 'node_modules', '.modules.yaml'))) return false;
  return packages.every((p) => {
    const hasDeps = Object.keys({ ...p.pkg.dependencies, ...p.pkg.devDependencies }).length > 0;
    return !hasDeps || existsSync(join(p.dir, 'node_modules'));
  });
}
