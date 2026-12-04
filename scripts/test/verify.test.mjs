import { describe, expect, it } from 'vitest';
import { missingToolMessage, pathsFromHookEvent } from '../dev.mjs';
import { ROOT, listWorkspacePackages, testTargetsForPaths, toRepoPath } from '../lib/workspace.mjs';

const packages = listWorkspacePackages(ROOT);
const targets = (...paths) => testTargetsForPaths(paths, packages, ROOT);

describe('verify: path → test targets', () => {
  it('runs only the owning app for an app file', () => {
    expect(targets('apps/app-1-vampire-spend-slayer/src/rules/rule-fee-creep.ts')).toEqual({
      packages: ['app-1-vampire-spend-slayer'],
      scripts: false,
    });
  });

  it('runs core and every dependent for a core change', () => {
    const result = targets(`${ROOT}/packages/skeleton-core/src/engine.ts`);
    expect(result.packages[0]).toBe('@specforge/skeleton-core');
    expect(result.packages).toContain('@specforge/skeleton-ui');
    expect(result.packages).toContain('app-1-vampire-spend-slayer');
    expect(result.packages).toContain('app-2-poltergeist-telemetry');
  });

  it('runs the script tests for workflow and hook changes', () => {
    expect(targets('scripts/dev.mjs')).toEqual({ packages: [], scripts: true });
    expect(targets('.kiro/hooks/verify-on-write.json').scripts).toBe(true);
  });

  it('ignores docs and paths outside the repo', () => {
    expect(targets('docs/prd.md', 'README.md', '/etc/passwd', '../elsewhere/file.ts')).toEqual({ packages: [], scripts: false });
    expect(toRepoPath('/etc/passwd', ROOT)).toBeNull();
  });

  it('runs everything when the lockfile changes', () => {
    expect(targets('pnpm-lock.yaml').packages).toEqual(packages.map((p) => p.name));
  });
});

describe('verify: hook event parsing', () => {
  it('finds paths in the common tool input shapes', () => {
    expect(pathsFromHookEvent({ tool_name: 'fs_write', tool_input: { path: '/a/b.ts', text: 'x' } })).toEqual(['/a/b.ts']);
    expect(pathsFromHookEvent({ tool_input: { file_path: 'c.ts' } })).toEqual(['c.ts']);
    expect(pathsFromHookEvent({ tool_input: { targetFile: 'd.ts' } })).toEqual(['d.ts']);
    expect(pathsFromHookEvent({ tool_input: { edits: [{ path: 'e.ts' }, { path: 'f.ts' }] } })).toEqual(['e.ts', 'f.ts']);
    expect(pathsFromHookEvent({ file_path: 'g.ts' })).toEqual(['g.ts']);
  });

  it('ignores content fields and odd input', () => {
    expect(pathsFromHookEvent({ tool_input: { text: 'path: /etc/x', oldStr: 'a', newStr: 'b' } })).toEqual([]);
    expect(pathsFromHookEvent(null)).toEqual([]);
    expect(pathsFromHookEvent('nope')).toEqual([]);
  });
});

describe('verify: missing tools', () => {
  it('explains a missing pnpm as an editor PATH problem, not a test failure', () => {
    const message = missingToolMessage('pnpm');
    expect(message).toMatch(/^pnpm is not on the PATH/);
    expect(message).toContain('kiro .');
    expect(message).not.toMatch(/tests? failed/i);
  });
});
