import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseEventJsonlForTest } from './helpers/eventJsonl.mjs';
import { ROOT } from '../lib/workspace.mjs';

const POWER = join(ROOT, 'powers', 'specforge-power');
const read = (rel) => readFileSync(join(POWER, rel), 'utf8');

function frontMatter(markdown) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(markdown);
  if (!m) return null;
  return Object.fromEntries(
    m[1]
      .split('\n')
      .map((line) => /^([a-zA-Z_-]+):\s*(.*)$/.exec(line))
      .filter(Boolean)
      .map(([, k, v]) => [k, v.trim()]),
  );
}

describe('specforge-power (REQ-PWR-01)', () => {
  it('plugin.json follows the Agent Plugins manifest shape', () => {
    const manifest = JSON.parse(read('plugin.json'));
    expect(manifest.$schema).toBe('https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
    expect(manifest.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.description.length).toBeGreaterThan(40);
    expect(manifest.author?.name).toBeTruthy();
    expect(Array.isArray(manifest.keywords) && manifest.keywords.length >= 3).toBe(true);
    expect(manifest.keywords.every((k) => typeof k === 'string' && k.trim() !== '')).toBe(true);
    expect(manifest.license).toBe('MIT');
  });

  it('ships the scaffold-domain skill with valid front matter', () => {
    const skill = read('skills/scaffold-domain/SKILL.md');
    const fm = frontMatter(skill);
    expect(fm?.name).toBe('scaffold-domain');
    expect(fm?.description.length).toBeGreaterThan(40);
    expect(skill).toContain('node scripts/scaffold-cookie.mjs');
    expect(existsSync(join(ROOT, 'scripts', 'scaffold-cookie.mjs'))).toBe(true);
    expect(existsSync(join(POWER, 'dev.kiro', 'INSTRUCTIONS.md'))).toBe(true);
  });

  it('cookiecutter.json tokens are exactly the ones the template uses', () => {
    const cookie = JSON.parse(read('cookiecutter.json'));
    expect(Object.keys(cookie._specforge.tokens).sort()).toEqual(['__COOKIE_ACCENT_COLOR__', '__COOKIE_APP_SLUG__', '__COOKIE_APP_TITLE__', '__COOKIE_MONSTER_CLASS__', '__COOKIE_TAGLINE__']);
    for (const field of Object.values(cookie._specforge.tokens)) expect(cookie[field]).toBeTruthy();
    expect(cookie._specforge.template).toBe('templates/domain-app');
  });

  it('the Banshee reference sample is valid event JSONL with 3 planted flaky jobs', () => {
    const { records, warnings } = parseEventJsonlForTest(read('skills/scaffold-domain/references/banshee-ci-runs.jsonl'));
    expect(warnings).toEqual([]);
    expect(records.length).toBe(16);
    const groups = new Map();
    for (const r of records) {
      const key = `${r.jobId}@${r.commitSha}`;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    const flaky = [...groups.entries()]
      .filter(([, runs]) => {
        const ordered = [...runs].sort((a, b) => a.attempt - b.attempt);
        const firstFail = ordered.findIndex((r) => r.status === 'fail');
        return firstFail !== -1 && ordered.slice(firstFail + 1).some((r) => r.status === 'pass');
      })
      .map(([key]) => key)
      .sort();
    expect(flaky).toEqual(['api-contract@9f3c2e1', 'e2e-checkout@9f3c2e1', 'ui-snapshot@c5d9e8f']);
  });
});
