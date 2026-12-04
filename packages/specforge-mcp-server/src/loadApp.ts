/**
 * Loads skeleton-core and a domain app's `src/headless.ts` through Vite, so
 * `import.meta.glob` rule discovery, extensionless imports, `?raw` fixtures
 * and TSX in @specforge/skeleton-ui behave exactly as in the browser build.
 * Modules are loaded fresh on every call: a rule written seconds ago counts.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { runnerImport, type InlineConfig } from 'vite';
import type { AnomalyRule, NormalizedRecord } from '@specforge/skeleton-core';
import { ToolError } from './server.ts';

export type CoreModule = typeof import('@specforge/skeleton-core');

/**
 * Structural copy of the contract in `apps/<slug>/src/headless.ts` (spec 05 §3.4).
 * Checked at runtime by `isHeadlessApp` and end to end by the tool tests.
 */
export interface HeadlessDataset {
  readonly primary: string;
  readonly secondary?: string;
}

export interface HeadlessApp {
  readonly slug: string;
  readonly rules: readonly AnomalyRule[];
  parse(dataset: HeadlessDataset): { readonly records: readonly NormalizedRecord[]; readonly warnings: readonly unknown[] };
  window?(records: readonly NormalizedRecord[]): readonly NormalizedRecord[];
  fixture(): HeadlessDataset;
}

const quietConfig = (root: string): InlineConfig => ({ configFile: false, root, logLevel: 'silent' });

export function headlessEntry(appsDir: string, slug: string): string {
  return join(appsDir, slug, 'src', 'headless.ts');
}

/** App folders that can be evaluated over MCP, sorted by name. */
export function listEvaluableApps(appsDir: string): string[] {
  if (!existsSync(appsDir)) return [];
  return readdirSync(appsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(headlessEntry(appsDir, entry.name)))
    .map((entry) => entry.name)
    .sort();
}

export async function importCore(repoRoot: string): Promise<CoreModule> {
  const dir = join(repoRoot, 'packages', 'skeleton-core');
  const { module } = await runnerImport<CoreModule>(join(dir, 'src', 'index.ts'), quietConfig(dir));
  return module;
}

function isHeadlessApp(value: unknown): value is HeadlessApp {
  if (typeof value !== 'object' || value === null) return false;
  const app = value as Partial<HeadlessApp>;
  return (
    typeof app.slug === 'string' &&
    Array.isArray(app.rules) &&
    typeof app.parse === 'function' &&
    typeof app.fixture === 'function' &&
    (app.window === undefined || typeof app.window === 'function')
  );
}

export async function importHeadlessApp(appsDir: string, slug: string): Promise<HeadlessApp> {
  const { module } = await runnerImport<{ readonly app?: unknown }>(headlessEntry(appsDir, slug), quietConfig(join(appsDir, slug)));
  if (!isHeadlessApp(module.app)) {
    throw new ToolError(`${slug}/src/headless.ts must export \`app\` with slug, rules, parse() and fixture()`);
  }
  return module.app;
}
