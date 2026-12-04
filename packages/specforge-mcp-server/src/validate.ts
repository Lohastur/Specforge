/**
 * Argument validation at the trust boundary (REQ-MCP-08). Every check runs
 * before the server reads, writes or spawns anything.
 */
import { realpathSync, statSync } from 'node:fs';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { ToolError } from './server.ts';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_CONTENT_BYTES = 1024 * 1024;
export const MAX_FIXTURE_BYTES = 1024 * 1024;
export const DATASET_EXTENSIONS: readonly string[] = ['.csv', '.json', '.jsonl'];
export const FORBIDDEN_SEGMENTS: readonly string[] = ['.git', 'node_modules'];

/** Same pattern as `VALIDATORS.slug` in scripts/scaffold-cookie.mjs (a test keeps them equal). */
export const APP_SLUG = /^app-\d+-[a-z0-9]+(-[a-z0-9]+)*$/;

function isInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function hasForbiddenSegment(root: string, path: string): boolean {
  return relative(root, path)
    .split(sep)
    .some((segment) => FORBIDDEN_SEGMENTS.includes(segment));
}

/**
 * Resolves `input` (relative to the repository root, or absolute) to the real
 * path of a regular dataset file inside the repository. Symlinks are followed
 * with realpath, so a link cannot point outside the root.
 */
export function resolveRepoFile(root: string, input: unknown, label: string, maxBytes: number = MAX_FILE_BYTES): string {
  if (typeof input !== 'string' || input.length === 0 || input.length > 4096 || input.includes('\0')) {
    throw new ToolError(`${label} must be a non-empty path relative to the repository root`);
  }
  const realRoot = realpathSync(root);
  const lexical = resolve(realRoot, input);
  // Checked before touching the file system, so the reply never reveals what exists outside the repository.
  if (!isInside(realRoot, lexical)) throw new ToolError(`${label} must be inside the repository: ${input}`);
  if (hasForbiddenSegment(realRoot, lexical)) throw new ToolError(`${label} must not point into .git/ or node_modules/: ${input}`);

  let real: string;
  try {
    real = realpathSync(lexical);
  } catch {
    throw new ToolError(`${label} not found: ${input}`);
  }
  if (!isInside(realRoot, real)) throw new ToolError(`${label} resolves outside the repository: ${input}`);
  if (hasForbiddenSegment(realRoot, real)) throw new ToolError(`${label} must not point into .git/ or node_modules/: ${input}`);

  const extension = extname(real).toLowerCase();
  if (!DATASET_EXTENSIONS.includes(extension)) {
    throw new ToolError(`${label} must be a ${DATASET_EXTENSIONS.join(', ')} file: ${input}`);
  }
  const stats = statSync(real);
  if (!stats.isFile()) throw new ToolError(`${label} is not a regular file: ${input}`);
  if (stats.size > maxBytes) throw new ToolError(`${label} is larger than ${Math.round(maxBytes / 1024 / 1024)} MB: ${input}`);
  return real;
}

export function requireContent(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new ToolError(`${label} must be a string`);
  if (Buffer.byteLength(value, 'utf8') > MAX_CONTENT_BYTES) throw new ToolError(`${label} is larger than 1 MB; pass a filePath instead`);
  return value;
}

export function requireAppSlug(value: unknown): string {
  if (typeof value !== 'string' || !APP_SLUG.test(value)) {
    throw new ToolError(`app must be an app folder name such as app-1-vampire-spend-slayer, got ${JSON.stringify(value)}`);
  }
  return value;
}

export function rejectUnknownKeys(args: Readonly<Record<string, unknown>>, allowed: readonly string[]): void {
  const unknown = Object.keys(args).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) throw new ToolError(`unknown argument(s): ${unknown.join(', ')}. Allowed: ${allowed.join(', ')}`);
}

/** Returns the value when it is a string or undefined; anything else is an error. */
export function optionalString(args: Readonly<Record<string, unknown>>, key: string): string | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new ToolError(`${key} must be a string`);
  return value;
}
