import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ToolError } from '../src/server.ts';
import { APP_SLUG, DATASET_EXTENSIONS, FORBIDDEN_SEGMENTS, requireAppSlug, requireContent, resolveRepoFile } from '../src/validate.ts';

const FC_PARAMS = { numRuns: 500, seed: 20261031 } as const;

let base: string;
let root: string;
let outside: string;

beforeAll(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'specforge-mcp-validate-')));
  root = join(base, 'repo');
  outside = join(base, 'outside');
  for (const dir of ['data', 'node_modules', '.git', 'apps/app-1-x']) mkdirSync(join(root, dir), { recursive: true });
  mkdirSync(outside, { recursive: true });
  for (const file of ['data/a.csv', 'data/b.jsonl', 'data/c.txt', 'data/d.JSON', 'node_modules/x.csv', '.git/config.json', 'apps/app-1-x/s.jsonl', 'top.csv']) {
    writeFileSync(join(root, file), 'id,timestamp\n1,2\n');
  }
  writeFileSync(join(outside, 'secret.csv'), 'secret\n');
  mkdirSync(join(root, 'data', 'folder.csv'));
  symlinkSync(outside, join(root, 'link-out'));
  symlinkSync(join(outside, 'secret.csv'), join(root, 'data', 'secret-link.csv'));
  symlinkSync(join(root, 'data', 'a.csv'), join(root, 'link-in.csv'));
});

afterAll(() => rmSync(base, { recursive: true, force: true }));

describe('resolveRepoFile (REQ-MCP-08)', () => {
  const segmentArb = fc.constantFrom('..', '.', 'data', 'apps', 'app-1-x', 'node_modules', '.git', 'link-out', 'a.csv', 'b.jsonl', 'c.txt', 'd.JSON', 'x.csv', 'config.json', 's.jsonl', 'secret.csv', 'secret-link.csv', 'link-in.csv', 'top.csv', 'folder.csv', 'missing.csv');
  const prefixArb = fc.constantFrom('', 'ROOT', 'OUTSIDE', '/');
  const pathArb = fc.tuple(prefixArb, fc.array(segmentArb, { minLength: 1, maxLength: 5 })).map(([prefix, segments]) => {
    const head = prefix === 'ROOT' ? `${root}/` : prefix === 'OUTSIDE' ? `${outside}/` : prefix;
    return head + segments.join('/');
  });

  it('accepts only regular dataset files whose real path is inside the root and outside .git/node_modules', () => {
    fc.assert(
      fc.property(pathArb, (input) => {
        let resolved: string;
        try {
          resolved = resolveRepoFile(root, input, 'filePath');
        } catch (error) {
          expect(error).toBeInstanceOf(ToolError);
          return;
        }
        expect(resolved.startsWith(root + sep)).toBe(true);
        expect(realpathSync(resolved)).toBe(resolved);
        expect(relative(root, resolved).split(sep).some((s) => FORBIDDEN_SEGMENTS.includes(s))).toBe(false);
        expect(DATASET_EXTENSIONS).toContain(extname(resolved).toLowerCase());
        expect(statSync(resolved).isFile()).toBe(true);
      }),
      FC_PARAMS,
    );
  });

  it('examples: accepted paths', () => {
    expect(resolveRepoFile(root, 'data/a.csv', 'filePath')).toBe(join(root, 'data', 'a.csv'));
    expect(resolveRepoFile(root, './data/../data/b.jsonl', 'filePath')).toBe(join(root, 'data', 'b.jsonl'));
    expect(resolveRepoFile(root, join(root, 'top.csv'), 'filePath')).toBe(join(root, 'top.csv'));
    expect(resolveRepoFile(root, 'data/d.JSON', 'filePath')).toBe(join(root, 'data', 'd.JSON'));
    expect(resolveRepoFile(root, 'link-in.csv', 'filePath')).toBe(join(root, 'data', 'a.csv'));
  });

  it.each([
    ['../outside/secret.csv', /inside the repository/],
    ['OUTSIDE/secret.csv', /inside the repository/],
    ['link-out/secret.csv', /resolves outside/],
    ['data/secret-link.csv', /resolves outside/],
    ['node_modules/x.csv', /node_modules/],
    ['.git/config.json', /\.git/],
    ['data/c.txt', /must be a/],
    ['data/folder.csv', /not a regular file/],
    ['data/missing.csv', /not found/],
    ['', /non-empty path/],
    ['data/a.csv\0', /non-empty path/],
    ['.', /inside the repository/],
  ])('rejects %s', (input, message) => {
    // `outside` only exists once beforeAll has run, so the table uses a placeholder.
    expect(() => resolveRepoFile(root, input.replace('OUTSIDE', outside), 'filePath')).toThrow(message);
  });

  it('rejects non-string input and files over the size limit', () => {
    expect(() => resolveRepoFile(root, 42, 'filePath')).toThrow(ToolError);
    expect(() => resolveRepoFile(root, 'data/a.csv', 'filePath', 4)).toThrow(/larger than/);
  });
});

describe('scalar validation', () => {
  it('APP_SLUG is the same pattern scaffold-cookie.mjs enforces', async () => {
    const scaffold = (await import(pathToFileURL(join(import.meta.dirname, '..', '..', '..', 'scripts', 'scaffold-cookie.mjs')).href)) as {
      VALIDATORS: { slug: [RegExp, string] };
    };
    expect(APP_SLUG.source).toBe(scaffold.VALIDATORS.slug[0].source);
  });

  it('requireAppSlug accepts exactly the strings that match APP_SLUG', () => {
    const slugish = fc.stringMatching(/^[a-z0-9-]{0,24}$/).map((s) => (s.startsWith('app') ? s : `app-${s}`));
    fc.assert(
      fc.property(fc.oneof(slugish, fc.string(), fc.constant('app-3-banshee-ci-flakiness')), (value) => {
        if (APP_SLUG.test(value)) expect(requireAppSlug(value)).toBe(value);
        else expect(() => requireAppSlug(value)).toThrow(ToolError);
      }),
      FC_PARAMS,
    );
    expect(() => requireAppSlug('../app-1-x')).toThrow(ToolError);
    expect(() => requireAppSlug(undefined)).toThrow(ToolError);
  });

  it('requireContent caps inline content at 1 MB of UTF-8', () => {
    expect(requireContent('a'.repeat(1024 * 1024), 'content')).toHaveLength(1024 * 1024);
    expect(() => requireContent('é'.repeat(600 * 1024), 'content')).toThrow(/larger than 1 MB/);
    expect(() => requireContent(12, 'content')).toThrow(ToolError);
  });
});
