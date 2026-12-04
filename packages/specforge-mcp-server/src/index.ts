/**
 * SpecForge MCP server over stdio. Started by Kiro from .kiro/settings/mcp.json:
 *   node packages/specforge-mcp-server/src/index.ts
 * Node runs the TypeScript sources directly (built-in type stripping), so there
 * is no build step and nothing that can go stale.
 */
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { syncApp } from './devSync.ts';
import { importCore, importHeadlessApp } from './loadApp.ts';
import { serveLines } from './protocol.ts';
import { createMcpMethods } from './server.ts';
import { createResources, createTools, type ToolContext } from './tools.ts';

// stdout carries protocol messages only (REQ-MCP-10). Keep a private handle to it and
// send everything else that writes to stdout (console.log in loaded modules, tools) to stderr.
const writeProtocol = process.stdout.write.bind(process.stdout);
process.stdout.write = process.stderr.write.bind(process.stderr) as typeof process.stdout.write;

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = realpathSync(join(PACKAGE_DIR, '..', '..'));
const { version } = JSON.parse(readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8')) as { version: string };
const log = (message: string): void => {
  process.stderr.write(`[specforge-mcp] ${message}\n`);
};

const appsDir = join(ROOT, 'apps');
const context: ToolContext = {
  root: ROOT,
  appsDir,
  loadCore: () => importCore(ROOT),
  loadApp: (slug) => importHeadlessApp(appsDir, slug),
  syncApp: (slug) => syncApp(ROOT, slug),
};

const methods = createMcpMethods(
  {
    name: 'specforge',
    title: 'SpecForge Chaos Skeleton',
    version,
    instructions:
      'Evaluate datasets with SpecForge domain apps (specforge_evaluate_dataset), create a new domain app (specforge_scaffold_domain) and verify audit ledgers (specforge_verify_ledger). Everything runs locally; read specforge://invariants for the engine guarantees.',
  },
  createTools(context),
  createResources(context),
  log,
);

process.on('uncaughtException', (error) => log(`uncaught: ${error.stack ?? error.message}`));
process.on('unhandledRejection', (reason) => log(`unhandled rejection: ${String(reason)}`));

log(`ready (root ${ROOT})`);
await serveLines(methods, process.stdin, (line) => {
  writeProtocol(`${line}\n`);
});
process.exit(0);
