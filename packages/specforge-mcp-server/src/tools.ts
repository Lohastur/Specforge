/**
 * The three SpecForge tools and the invariants resource (spec 05 §3.5).
 * Side effects go through `ToolContext`, so tests can point them at a temporary
 * apps folder and replace the dev-server sync.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import type { AuditEntry } from '@specforge/skeleton-core';
import { INVARIANTS_URI, invariantsMarkdown } from './invariants.ts';
import { headlessEntry, listEvaluableApps, type CoreModule, type HeadlessApp, type HeadlessDataset } from './loadApp.ts';
import { isPlainObject } from './protocol.ts';
import { ToolError, type Resource, type Tool } from './server.ts';
import {
  APP_SLUG,
  MAX_FIXTURE_BYTES,
  optionalString,
  rejectUnknownKeys,
  requireAppSlug,
  requireContent,
  resolveRepoFile,
} from './validate.ts';

export const MAX_FINDINGS = 50;
export const MAX_RECORD_IDS = 10;
export const MAX_LEDGER_ENTRIES = 10_000;

export interface SyncOutcome {
  readonly ok: boolean;
  readonly ms: number;
  readonly url: string | null;
  readonly error?: string;
}

export interface ToolContext {
  /** Repository root (real path). */
  readonly root: string;
  /** Folder holding the domain apps; `<root>/apps` outside tests. */
  readonly appsDir: string;
  loadCore(): Promise<CoreModule>;
  loadApp(slug: string): Promise<HeadlessApp>;
  /** Installs, builds and serves apps (dev.mjs sync) and returns the app's local URL. */
  syncApp(slug: string): Promise<SyncOutcome>;
}

const round2 = (ms: number): number => Math.round(ms * 100) / 100;

// ---------------------------------------------------------------------------
// specforge_evaluate_dataset
// ---------------------------------------------------------------------------

const EVALUATE_KEYS = ['app', 'filePath', 'content', 'secondaryFilePath', 'secondaryContent'] as const;

function readPart(ctx: ToolContext, args: Readonly<Record<string, unknown>>, pathKey: string, contentKey: string): string | undefined {
  const hasPath = args[pathKey] !== undefined;
  const hasContent = args[contentKey] !== undefined;
  if (hasPath && hasContent) throw new ToolError(`pass either ${pathKey} or ${contentKey}, not both`);
  if (hasPath) return readFileSync(resolveRepoFile(ctx.root, args[pathKey], pathKey), 'utf8');
  if (hasContent) return requireContent(args[contentKey], contentKey);
  return undefined;
}

function requireEvaluableApp(ctx: ToolContext, value: unknown): string {
  const slug = requireAppSlug(value);
  if (!existsSync(headlessEntry(ctx.appsDir, slug))) {
    const apps = listEvaluableApps(ctx.appsDir);
    throw new ToolError(`app ${slug} not found or has no src/headless.ts. Apps you can evaluate: ${apps.join(', ') || 'none'}`);
  }
  return slug;
}

function evaluateTool(ctx: ToolContext): Tool {
  return {
    name: 'specforge_evaluate_dataset',
    title: 'Evaluate a dataset with a SpecForge app',
    description:
      "Score a CSV/JSONL dataset locally with a SpecForge domain app's own rules and the deterministic engine. Returns the Haunt Score, findings, findings digest and SHA-256 audit hash, never the raw records. Omit filePath and content to evaluate the app's seeded fixture; its hash equals ledger entry #0 in a fresh browser tab.",
    inputSchema: {
      type: 'object',
      properties: {
        app: { type: 'string', pattern: APP_SLUG.source, description: 'App folder under apps/, e.g. app-1-vampire-spend-slayer or app-2-poltergeist-telemetry.' },
        filePath: { type: 'string', description: 'Dataset path relative to the repository root (.csv, .json or .jsonl, up to 5 MB), e.g. samples/poltergeist-black-friday.jsonl.' },
        content: { type: 'string', description: 'Inline dataset text (up to 1 MB) instead of filePath.' },
        secondaryFilePath: { type: 'string', description: 'App 1 only: seat/usage telemetry file, e.g. samples/vampire-seat-usage.json.' },
        secondaryContent: { type: 'string', description: 'App 1 only: inline seat/usage telemetry instead of secondaryFilePath.' },
      },
      required: ['app'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run(args) {
      const started = performance.now();
      rejectUnknownKeys(args, EVALUATE_KEYS);
      const slug = requireEvaluableApp(ctx, args.app);
      const primary = readPart(ctx, args, 'filePath', 'content');
      const secondary = readPart(ctx, args, 'secondaryFilePath', 'secondaryContent');
      if (primary === undefined && secondary !== undefined) {
        throw new ToolError('secondaryFilePath/secondaryContent need a primary dataset (filePath or content)');
      }

      const [core, app] = await Promise.all([ctx.loadCore(), ctx.loadApp(slug)]);
      const source = primary === undefined ? 'fixture' : args.filePath !== undefined ? 'file' : 'content';
      const dataset: HeadlessDataset =
        primary === undefined ? app.fixture() : secondary === undefined ? { primary } : { primary, secondary };

      const parsed = app.parse(dataset);
      const records = app.window ? app.window(parsed.records) : parsed.records;
      const engineStarted = performance.now();
      const result = core.evaluate(records, app.rules, { clock: core.createCounterClock(1) });
      const engineMs = performance.now() - engineStarted;

      let truncated = result.findings.length > MAX_FINDINGS;
      const findings = result.findings.slice(0, MAX_FINDINGS).map((f) => {
        if (f.recordIds.length > MAX_RECORD_IDS) truncated = true;
        return {
          ruleId: f.ruleId,
          monsterClass: f.monsterClass,
          severityWeight: f.severityWeight,
          explanation: f.explanation,
          recordIds: f.recordIds.slice(0, MAX_RECORD_IDS),
          recordCount: f.recordIds.length,
        };
      });

      return {
        app: slug,
        source,
        hauntScore: result.hauntScore,
        totalWeight: result.totalWeight,
        k: core.DEFAULT_K,
        recordCount: result.recordCount,
        parseWarningCount: parsed.warnings.length,
        rules: app.rules.map((r) => r.id).sort(),
        findingCount: result.findings.length,
        findingsDigest: result.auditEntry.findingsDigest,
        auditHash: result.auditEntry.hash,
        logicalTime: result.auditEntry.logicalTime,
        engineMs: round2(engineMs),
        totalMs: round2(performance.now() - started),
        truncated,
        findings,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// specforge_verify_ledger
// ---------------------------------------------------------------------------

const NUMERIC_ENTRY_FIELDS = ['index', 'logicalTime', 'recordCount', 'hauntScore', 'findingCount'] as const;
const STRING_ENTRY_FIELDS = ['prevHash', 'hash', 'findingsDigest'] as const;

function toAuditEntry(value: unknown, i: number): AuditEntry {
  if (!isPlainObject(value)) throw new ToolError(`entries[${i}] must be an object`);
  for (const key of NUMERIC_ENTRY_FIELDS) {
    if (typeof value[key] !== 'number' || !Number.isFinite(value[key])) throw new ToolError(`entries[${i}].${key} must be a finite number`);
  }
  for (const key of STRING_ENTRY_FIELDS) {
    const field = value[key];
    if (typeof field !== 'string' || field.length > 128) throw new ToolError(`entries[${i}].${key} must be a string of up to 128 characters`);
  }
  return {
    index: value.index as number,
    logicalTime: value.logicalTime as number,
    prevHash: value.prevHash as string,
    hash: value.hash as string,
    recordCount: value.recordCount as number,
    hauntScore: value.hauntScore as number,
    findingCount: value.findingCount as number,
    findingsDigest: value.findingsDigest as string,
  };
}

function verifyTool(ctx: ToolContext): Tool {
  return {
    name: 'specforge_verify_ledger',
    title: 'Verify a SpecForge audit ledger',
    description:
      'Check a SpecForge SHA-256 audit ledger (AuditEntry[] in order) and report whether it is intact or the first entry where it breaks and why (index, prevHash or hash).',
    inputSchema: {
      type: 'object',
      properties: {
        entries: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_LEDGER_ENTRIES,
          description: 'Audit entries from oldest to newest, as produced by @specforge/skeleton-core.',
          items: {
            type: 'object',
            properties: {
              index: { type: 'integer' },
              logicalTime: { type: 'number' },
              prevHash: { type: 'string' },
              hash: { type: 'string' },
              recordCount: { type: 'integer' },
              hauntScore: { type: 'integer' },
              findingCount: { type: 'integer' },
              findingsDigest: { type: 'string' },
            },
            required: ['index', 'logicalTime', 'prevHash', 'hash', 'recordCount', 'hauntScore', 'findingCount', 'findingsDigest'],
          },
        },
      },
      required: ['entries'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run(args) {
      rejectUnknownKeys(args, ['entries']);
      const { entries } = args;
      if (!Array.isArray(entries) || entries.length === 0 || entries.length > MAX_LEDGER_ENTRIES) {
        throw new ToolError(`entries must be an array of 1 to ${MAX_LEDGER_ENTRIES} audit entries`);
      }
      const ledger = entries.map(toAuditEntry);
      const core = await ctx.loadCore();
      return { ...core.inspectLedgerChain(ledger) };
    },
  };
}

// ---------------------------------------------------------------------------
// specforge_scaffold_domain
// ---------------------------------------------------------------------------

interface ScaffoldResult {
  readonly app: string;
  readonly dir: string;
  readonly files: number;
  readonly elapsedMs: number;
  readonly warnings: readonly string[];
}

interface ScaffoldModule {
  scaffold(options: Readonly<Record<string, string | undefined>>): ScaffoldResult;
  readonly ScaffoldError: abstract new (...args: never[]) => Error;
}

async function loadScaffoldModule(root: string): Promise<ScaffoldModule> {
  return (await import(pathToFileURL(join(root, 'scripts', 'scaffold-cookie.mjs')).href)) as ScaffoldModule;
}

const SCAFFOLD_KEYS = ['slug', 'title', 'monsterClass', 'accentColor', 'tagline', 'emoji', 'scheme', 'background', 'fixturePath'] as const;
const SCAFFOLD_REQUIRED = ['slug', 'title', 'monsterClass', 'accentColor'] as const;

function scaffoldTool(ctx: ToolContext): Tool {
  return {
    name: 'specforge_scaffold_domain',
    title: 'Scaffold a SpecForge domain app',
    description:
      'Create a new SpecForge domain app under apps/ from the specforge-power template (a Node script, zero LLM credits), then install, build and serve it locally. Returns the files, the local URL and the folder where you write its single rule next.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', pattern: APP_SLUG.source, description: 'Folder and package name, e.g. app-3-banshee-ci-flakiness.' },
        title: { type: 'string', maxLength: 60, description: 'Display name, e.g. Banshee CI Flakiness.' },
        monsterClass: { type: 'string', pattern: '^[a-z]{2,20}$', description: 'One lowercase word, e.g. banshee.' },
        accentColor: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$', description: 'Accent colour #rrggbb, e.g. #A855F7.' },
        tagline: { type: 'string', maxLength: 140, description: 'One sentence shown under the title.' },
        emoji: { type: 'string', description: 'A single emoji; derived from monsterClass when omitted.' },
        scheme: { type: 'string', enum: ['dark', 'light'] },
        background: { type: 'string', pattern: '^#[0-9A-Fa-f]{6}$', description: 'Background colour #rrggbb.' },
        fixturePath: {
          type: 'string',
          description: 'Sample data copied into the app, relative to the repository root, e.g. powers/specforge-power/skills/scaffold-domain/references/banshee-ci-runs.jsonl.',
        },
      },
      required: [...SCAFFOLD_REQUIRED],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    async run(args) {
      rejectUnknownKeys(args, SCAFFOLD_KEYS);
      for (const key of SCAFFOLD_REQUIRED) {
        if (typeof args[key] !== 'string') throw new ToolError(`${key} is required and must be a string`);
      }
      const fixture = args.fixturePath === undefined ? undefined : resolveRepoFile(ctx.root, args.fixturePath, 'fixturePath', MAX_FIXTURE_BYTES);
      const options = {
        slug: optionalString(args, 'slug'),
        title: optionalString(args, 'title'),
        monster: optionalString(args, 'monsterClass'),
        accent: optionalString(args, 'accentColor'),
        tagline: optionalString(args, 'tagline'),
        emoji: optionalString(args, 'emoji'),
        scheme: optionalString(args, 'scheme'),
        background: optionalString(args, 'background'),
        fixture,
        appsDir: ctx.appsDir,
      };

      const mod = await loadScaffoldModule(ctx.root);
      let created: ScaffoldResult;
      try {
        created = mod.scaffold(options);
      } catch (error) {
        if (error instanceof mod.ScaffoldError) throw new ToolError(error.message);
        throw error;
      }

      const sync = await ctx.syncApp(created.app);
      return {
        app: created.app,
        dir: created.dir,
        files: created.files,
        ruleDir: `${created.dir}/src/rules`,
        url: sync.url,
        served: sync.ok,
        ...(sync.error ? { syncError: sync.error } : {}),
        timings: { scaffoldMs: created.elapsedMs, syncMs: round2(sync.ms) },
        warnings: created.warnings,
        next: [
          `Write exactly one rule at ${created.dir}/src/rules/rule-<name>.ts exporting \`rule\` (contract: powers/specforge-power/skills/scaffold-domain/references/rule-contract.md). Do not edit registry.ts.`,
          'The PostFileCreate hook then asks for its fast-check property test, and the write hook runs the tests and rebuilds the app.',
          `Then call specforge_evaluate_dataset with app "${created.app}" to score its sample.`,
        ],
      };
    },
  };
}

// ---------------------------------------------------------------------------

export function createTools(ctx: ToolContext): Tool[] {
  return [evaluateTool(ctx), scaffoldTool(ctx), verifyTool(ctx)];
}

export function createResources(ctx: ToolContext): Resource[] {
  return [
    {
      uri: INVARIANTS_URI,
      name: 'invariants',
      title: 'SpecForge engine invariants',
      description: 'The five engine invariants, the Haunt Score formula and the fixed seed, generated from @specforge/skeleton-core.',
      mimeType: 'text/markdown',
      read: async () => invariantsMarkdown(await ctx.loadCore()),
    },
  ];
}
