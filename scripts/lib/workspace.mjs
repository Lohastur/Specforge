import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Repository root (two levels above scripts/lib). */
export const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));

const WORKSPACE_GLOBS = ['packages', 'apps'];

/**
 * @typedef {object} WorkspacePackage
 * @property {string} name
 * @property {string} dir        absolute directory
 * @property {string} relDir     POSIX path relative to the repo root
 * @property {'app' | 'package'} kind
 * @property {Record<string, any>} pkg
 * @property {string[]} workspaceDeps names of workspace packages it depends on
 */

/** Lists every workspace package under packages/* and apps/*: libraries first, then apps, each by relDir. */
export function listWorkspacePackages(root = ROOT) {
  /** @type {WorkspacePackage[]} */
  const found = [];
  for (const group of WORKSPACE_GLOBS) {
    const groupDir = join(root, group);
    if (!existsSync(groupDir)) continue;
    for (const entry of readdirSync(groupDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = join(groupDir, entry.name);
      const manifest = join(dir, 'package.json');
      if (!existsSync(manifest)) continue;
      let pkg;
      try {
        pkg = JSON.parse(readFileSync(manifest, 'utf8'));
      } catch {
        continue; // A half-written package.json is picked up on the next sync.
      }
      if (typeof pkg.name !== 'string') continue;
      const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
      found.push({
        name: pkg.name,
        dir,
        relDir: `${group}/${entry.name}`,
        kind: group === 'apps' ? 'app' : 'package',
        pkg,
        workspaceDeps: Object.entries(deps)
          .filter(([, spec]) => typeof spec === 'string' && spec.startsWith('workspace:'))
          .map(([dep]) => dep)
          .sort(),
      });
    }
  }
  // Libraries before apps, so tests and builds run dependencies first.
  const rank = (p) => (p.kind === 'package' ? 0 : 1);
  return found.sort((a, b) => rank(a) - rank(b) || (a.relDir < b.relDir ? -1 : a.relDir > b.relDir ? 1 : 0));
}

/** An app is buildable once it has an index.html and a build script. */
export function isBuildableApp(p) {
  return p.kind === 'app' && typeof p.pkg.scripts?.build === 'string' && existsSync(join(p.dir, 'index.html'));
}

/** Names of all workspace packages `name` depends on, transitively, excluding itself. */
export function transitiveDeps(name, packages) {
  const byName = new Map(packages.map((p) => [p.name, p]));
  const seen = new Set();
  const stack = [...(byName.get(name)?.workspaceDeps ?? [])];
  while (stack.length > 0) {
    const dep = stack.pop();
    if (seen.has(dep) || dep === name) continue;
    seen.add(dep);
    stack.push(...(byName.get(dep)?.workspaceDeps ?? []));
  }
  return [...seen].sort();
}

/** Names of all workspace packages that depend on `name`, transitively, excluding itself. */
export function transitiveDependents(name, packages) {
  return packages
    .filter((p) => p.name !== name && transitiveDeps(p.name, packages).includes(name))
    .map((p) => p.name)
    .sort();
}

/** Converts an absolute or root-relative path to a POSIX path relative to the root, or null if outside. */
export function toRepoPath(path, root = ROOT) {
  const abs = isAbsolute(path) ? path : resolve(root, path);
  const rel = relative(root, abs);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return null;
  return rel.split(sep).join('/');
}

/**
 * Decides which packages' tests to run for a set of edited paths.
 * A change inside a package runs it and every package that depends on it.
 * Returns `scripts: true` when workflow scripts or hooks changed.
 */
export function testTargetsForPaths(paths, packages, root = ROOT) {
  const targets = new Set();
  let scripts = false;
  for (const path of paths) {
    const rel = toRepoPath(path, root);
    if (rel === null) continue;
    if (rel.startsWith('scripts/') || rel.startsWith('.kiro/hooks/')) scripts = true;
    if (rel === 'pnpm-lock.yaml' || rel === 'tsconfig.base.json' || rel === 'package.json') {
      for (const p of packages) targets.add(p.name);
      continue;
    }
    const owner = packages.find((p) => rel === p.relDir || rel.startsWith(`${p.relDir}/`));
    if (!owner) continue;
    targets.add(owner.name);
    for (const dependent of transitiveDependents(owner.name, packages)) targets.add(dependent);
  }
  const order = packages.map((p) => p.name);
  return { packages: [...targets].sort((a, b) => order.indexOf(a) - order.indexOf(b)), scripts };
}
