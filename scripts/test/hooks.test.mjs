import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../dev.mjs';
import { ROOT } from '../lib/workspace.mjs';

const HOOK_DIR = join(ROOT, '.kiro', 'hooks');
const TRIGGERS = new Set([
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'Stop',
  'SubagentStop',
  'PreCompact',
  'PostCompact',
  'PostFileCreate',
  'PostFileSave',
  'PostFileDelete',
  'PreTaskExec',
  'PostTaskExec',
]);
const TOOL_CATEGORIES = new Set(['read', 'write', 'shell', 'web', 'spec']);

const files = readdirSync(HOOK_DIR).filter((f) => f.endsWith('.json'));
const hooks = files.flatMap((file) => {
  const json = JSON.parse(readFileSync(join(HOOK_DIR, file), 'utf8'));
  return (json.hooks ?? []).map((hook) => ({ file, version: json.version, hook }));
});

describe('.kiro/hooks (v1 schema)', () => {
  it('has the expected hook files', () => {
    expect(files.sort()).toEqual(['auto-wire-rule.json', 'session-bootstrap.json', 'sync-after-shell.json', 'verify-on-write.json']);
  });

  it.each(hooks.map((h) => [h.file, h]))('%s is a valid v1 hook', (_file, { version, hook }) => {
    expect(version).toBe('v1');
    expect(typeof hook.name).toBe('string');
    expect(TRIGGERS.has(hook.trigger)).toBe(true);
    expect(['command', 'agent']).toContain(hook.action?.type);
    if (hook.action.type === 'command') expect(hook.action.command.trim()).not.toBe('');
    if (hook.action.type === 'agent') expect(hook.action.prompt.trim().length).toBeGreaterThan(50);
    if (hook.matcher !== undefined && !TOOL_CATEGORIES.has(hook.matcher)) expect(() => new RegExp(hook.matcher)).not.toThrow();
    if (hook.timeout !== undefined) expect(Number.isInteger(hook.timeout) && hook.timeout > 0).toBe(true);
  });

  it('only calls dev.mjs subcommands that exist', () => {
    for (const { hook } of hooks) {
      if (hook.action.type !== 'command') continue;
      const m = /^node scripts\/dev\.mjs (\S+)/.exec(hook.action.command);
      expect(m, hook.action.command).not.toBeNull();
      expect(COMMANDS).toContain(m[1]);
      expect(existsSync(join(ROOT, 'scripts', 'dev.mjs'))).toBe(true);
    }
  });

  it('the rule-test matcher selects rule files only', () => {
    const { hook } = hooks.find((h) => h.file === 'auto-wire-rule.json');
    const re = new RegExp(hook.matcher);
    for (const p of [
      'apps/app-3-banshee-ci-flakiness/src/rules/rule-flaky-retry.ts',
      '/home/u/specforge/apps/app-2-poltergeist-telemetry/src/rules/rule-retry-storm.ts',
    ]) {
      expect(re.test(p), p).toBe(true);
    }
    for (const p of [
      'apps/app-1-vampire-spend-slayer/src/rules/registry.ts',
      'apps/app-1-vampire-spend-slayer/test/rules/rule-fee-creep.property.test.ts',
      'apps/app-1-vampire-spend-slayer/src/rules/nested/rule-x.ts',
      'powers/specforge-power/templates/domain-app/src/rules/rule-x.ts',
    ]) {
      expect(re.test(p), p).toBe(false);
    }
  });

  it('the rule-test prompt pins the seed, run count and test location', () => {
    const { hook } = hooks.find((h) => h.file === 'auto-wire-rule.json');
    expect(hook.action.prompt).toContain('numRuns: 500, seed: 20261031');
    expect(hook.action.prompt).toContain('test/rules/');
    expect(hook.action.prompt).toContain('Do not edit registry.ts');
  });
});
