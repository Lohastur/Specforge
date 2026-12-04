import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { importCore, importHeadlessApp, type HeadlessApp } from '../src/loadApp.ts';
import { INVARIANTS_URI } from '../src/invariants.ts';
import { callTool, type Tool } from '../src/server.ts';
import { createResources, createTools, type SyncOutcome, type ToolContext } from '../src/tools.ts';

const ROOT = realpathSync(join(import.meta.dirname, '..', '..', '..'));
const APPS = join(ROOT, 'apps');

function context(overrides: Partial<ToolContext> = {}): ToolContext {
  return {
    root: ROOT,
    appsDir: APPS,
    loadCore: () => importCore(ROOT),
    loadApp: (slug) => importHeadlessApp(overrides.appsDir ?? APPS, slug),
    syncApp: async () => ({ ok: true, ms: 0, url: null }),
    ...overrides,
  };
}

function tool(name: string, ctx: ToolContext = context()): Tool {
  const found = createTools(ctx).find((t) => t.name === name);
  assert.ok(found, `tool ${name}`);
  return found;
}

const evaluate = (args: Record<string, unknown>) => callTool(tool('specforge_evaluate_dataset'), args, () => {});
const structured = async (args: Record<string, unknown>) => {
  const result = await evaluate(args);
  assert.ok(!result.isError, result.content[0]?.text);
  return result.structuredContent as Record<string, unknown> & { findings: { recordIds: string[] }[] };
};

describe('specforge_evaluate_dataset (REQ-MCP-03, 04, 09)', () => {
  it('matches the documented results for the App 1 sample files (samples/README.md)', async () => {
    const out = await structured({
      app: 'app-1-vampire-spend-slayer',
      filePath: 'samples/vampire-bank-statement.csv',
      secondaryFilePath: 'samples/vampire-seat-usage.json',
    });
    expect(out).toMatchObject({ source: 'file', hauntScore: 86, findingCount: 5, parseWarningCount: 4, logicalTime: 1, truncated: false });
    expect(out.auditHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('matches the documented results for the App 2 Black Friday sample', async () => {
    const out = await structured({ app: 'app-2-poltergeist-telemetry', filePath: 'samples/poltergeist-black-friday.jsonl' });
    expect(out).toMatchObject({ hauntScore: 90, totalWeight: 115, findingCount: 5, recordCount: 70, parseWarningCount: 3 });
  });

  it('evaluates the seeded fixture with the same hash as the headless entry (and so the page)', async () => {
    const core = await importCore(ROOT);
    for (const slug of ['app-1-vampire-spend-slayer', 'app-2-poltergeist-telemetry']) {
      const app = await importHeadlessApp(APPS, slug);
      const { records } = app.parse(app.fixture());
      const expected = core.evaluate(app.window ? app.window(records) : records, app.rules, { clock: core.createCounterClock(1) });
      const out = await structured({ app: slug });
      expect(out).toMatchObject({ source: 'fixture', hauntScore: expected.hauntScore, findingsDigest: expected.auditEntry.findingsDigest, auditHash: expected.auditEntry.hash });
    }
  });

  it('accepts inline content and returns derived findings only', async () => {
    const out = await structured({ app: 'app-2-poltergeist-telemetry', content: '{"type":"heartbeat","serviceId":"a","ts":"2026-11-27T14:00:00Z"}\n' });
    expect(out.source).toBe('content');
    for (const f of out.findings) expect(Object.keys(f).sort()).toEqual(['explanation', 'monsterClass', 'recordCount', 'recordIds', 'ruleId', 'severityWeight']);
  });

  it('caps findings at 50 and record ids at 10 per finding, and says so', async () => {
    const noisy: HeadlessApp = {
      slug: 'app-2-poltergeist-telemetry',
      rules: [
        {
          id: 'rule-noisy',
          name: 'Noisy',
          monsterClass: 'poltergeist',
          evaluate: (records) =>
            Array.from({ length: 60 }, (_, i) => ({
              ruleId: 'rule-noisy',
              monsterClass: 'poltergeist',
              severityWeight: 1,
              recordIds: records.map((r) => r.id),
              explanation: `finding ${i}`,
              evidence: { i },
            })),
        },
      ],
      parse: () => ({ records: Array.from({ length: 15 }, (_, i) => ({ id: `r${i}`, timestamp: i, source: 'x', payload: {} })), warnings: [] }),
      fixture: () => ({ primary: '' }),
    };
    const ctx = context({ loadApp: async () => noisy });
    const result = await callTool(tool('specforge_evaluate_dataset', ctx), { app: 'app-2-poltergeist-telemetry' }, () => {});
    const out = result.structuredContent as { findingCount: number; truncated: boolean; findings: { recordIds: string[]; recordCount: number }[] };
    expect(out.findingCount).toBe(60);
    expect(out.findings).toHaveLength(50);
    expect(out.truncated).toBe(true);
    for (const f of out.findings) expect(f).toMatchObject({ recordCount: 15, recordIds: Array.from({ length: 10 }, (_, i) => `r${i}`) });
  });

  it.each([
    [{ app: 'app-9-missing-app' }, /not found or has no src\/headless.ts. Apps you can evaluate: app-1-vampire-spend-slayer, app-2-poltergeist-telemetry/],
    [{ app: '../etc' }, /app must be an app folder name/],
    [{ app: 'app-1-vampire-spend-slayer', filePath: 'samples/x.csv', content: 'a' }, /either filePath or content/],
    [{ app: 'app-1-vampire-spend-slayer', filePath: '../../etc/passwd.csv' }, /inside the repository/],
    [{ app: 'app-1-vampire-spend-slayer', filePath: 'package.json', extra: 1 }, /unknown argument\(s\): extra/],
    [{ app: 'app-1-vampire-spend-slayer', secondaryContent: '[]' }, /need a primary dataset/],
  ])('rejects %j', async (args, message) => {
    const result = await evaluate(args);
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toMatch(message);
  });
});

describe('specforge_verify_ledger (REQ-MCP-06)', () => {
  const verify = (args: Record<string, unknown>) => callTool(tool('specforge_verify_ledger'), args, () => {});

  async function ledger() {
    const core = await importCore(ROOT);
    const app = await importHeadlessApp(APPS, 'app-2-poltergeist-telemetry');
    const clock = core.createCounterClock(1);
    const { records } = app.parse(app.fixture());
    let entries = core.evaluate(records.slice(0, 20), app.rules, { clock }).ledger;
    entries = core.evaluate(records, app.rules, { clock, ledger: entries }).ledger;
    return entries;
  }

  it('reports an intact chain as valid', async () => {
    expect((await verify({ entries: [...(await ledger())] })).structuredContent).toEqual({ valid: true, length: 2, firstInvalidIndex: null, reason: null });
  });

  it('locates a tampered score', async () => {
    const entries = (await ledger()).map((e, i) => (i === 0 ? { ...e, hauntScore: e.hauntScore + 1 } : e));
    expect((await verify({ entries })).structuredContent).toEqual({ valid: false, length: 2, firstInvalidIndex: 0, reason: 'hash' });
  });

  it('rejects malformed entries', async () => {
    expect((await verify({ entries: [] })).isError).toBe(true);
    expect((await verify({ entries: [{ index: 0 }] })).content[0]?.text).toMatch(/entries\[0\]\.logicalTime/);
  });
});

describe('specforge_scaffold_domain (REQ-MCP-05, 08)', () => {
  const temp = mkdtempSync(join(tmpdir(), 'specforge-mcp-apps-'));
  afterAll(() => rmSync(temp, { recursive: true, force: true }));

  const valid = { slug: 'app-9-test-ghost', title: 'Test Ghost', monsterClass: 'ghost', accentColor: '#A855F7' };

  it('scaffolds into the apps folder, runs the sync and returns the next steps', async () => {
    const synced: string[] = [];
    const ctx = context({ appsDir: temp, syncApp: async (slug): Promise<SyncOutcome> => (synced.push(slug), { ok: true, ms: 12, url: 'http://127.0.0.1:5999/' }) });
    const result = await callTool(tool('specforge_scaffold_domain', ctx), { ...valid, fixturePath: 'powers/specforge-power/skills/scaffold-domain/references/banshee-ci-runs.jsonl' }, () => {});
    assert.ok(!result.isError, result.content[0]?.text);
    expect(result.structuredContent).toMatchObject({ app: valid.slug, url: 'http://127.0.0.1:5999/', served: true, timings: { syncMs: 12 } });
    expect(synced).toEqual([valid.slug]);
    // The template ships a headless entry, so once dev.mjs sync has installed the app it is
    // evaluable over MCP (covered for real by the template's headless test in `pnpm smoke:template`).
    expect(existsSync(join(temp, valid.slug, 'src', 'headless.ts'))).toBe(true);
    expect(existsSync(join(temp, valid.slug, 'src', 'fixtures', 'sample.jsonl'))).toBe(true);

    const again = await callTool(tool('specforge_scaffold_domain', ctx), valid, () => {});
    expect(again.isError).toBe(true);
    expect(again.content[0]?.text).toMatch(/already exists/);
  });

  it('never creates anything or syncs when any argument is invalid', async () => {
    const invalidValues = {
      slug: ['App-9-x', 'app-x', '../app-9-x', 'app-9-'],
      title: ['', ' padded', 'a<b', 'x'.repeat(61)],
      monsterClass: ['Ghost', 'g', 'two words'],
      accentColor: ['purple', '#abc', '#GGGGGG'],
      scheme: ['dim'],
      fixturePath: ['../outside.jsonl', 'package.json/..', 'node_modules/x.jsonl'],
      appsDir: ['/tmp'],
    } as const;
    const mutationArb = fc.constantFrom(...Object.keys(invalidValues)).chain((key) =>
      fc.constantFrom(...invalidValues[key as keyof typeof invalidValues]).map((value) => [key, value] as const),
    );
    let syncCalls = 0;
    const ctx = context({ appsDir: temp, syncApp: async () => (syncCalls++, { ok: true, ms: 0, url: null }) });
    const before = readdirSync(temp).sort();
    await fc.assert(
      fc.asyncProperty(mutationArb, fc.nat({ max: 99 }), async ([key, value], n) => {
        const result = await callTool(tool('specforge_scaffold_domain', ctx), { ...valid, slug: `app-${n}-never-made`, [key]: value }, () => {});
        expect(result.isError).toBe(true);
      }),
      { numRuns: 500, seed: 20261031 },
    );
    expect(syncCalls).toBe(0);
    expect(readdirSync(temp).sort()).toEqual(before);
  });
});

describe('specforge://invariants (REQ-MCP-07)', () => {
  it('is generated from the engine constants', async () => {
    const core = await importCore(ROOT);
    const resource = createResources(context()).find((r) => r.uri === INVARIANTS_URI);
    const text = await resource?.read();
    expect(text).toContain(`seed: ${core.DEFAULT_SEED}`);
    expect(text).toContain(`k = ${core.DEFAULT_K}`);
    expect(text).toMatch(/inspectLedgerChain/);
  });
});
