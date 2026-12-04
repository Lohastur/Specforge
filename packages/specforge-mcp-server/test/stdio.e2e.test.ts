import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { describe, expect, it } from 'vitest';

const ENTRY = join(import.meta.dirname, '..', 'src', 'index.ts');

interface Reply {
  readonly id: number | null;
  readonly result?: Record<string, unknown>;
  readonly error?: { code: number; message: string };
}

/** Sends lines to the real server process and collects every stdout line until stdin closes. */
async function session(lines: readonly string[]): Promise<{ replies: Reply[]; rawLines: string[]; exitCode: number | null }> {
  const child = spawn(process.execPath, [ENTRY], { stdio: ['pipe', 'pipe', 'pipe'] });
  const rawLines: string[] = [];
  const reader = createInterface({ input: child.stdout });
  reader.on('line', (line) => rawLines.push(line));
  child.stderr.resume();
  child.stdin.end(`${lines.join('\n')}\n`);
  const exitCode = await new Promise<number | null>((resolve) => child.on('close', resolve));
  return { replies: rawLines.map((l) => JSON.parse(l) as Reply), rawLines, exitCode };
}

const request = (id: number, method: string, params?: unknown) => JSON.stringify({ jsonrpc: '2.0', id, method, params });

describe('stdio end to end (REQ-MCP-01, 10, 11)', () => {
  it('handshakes, lists 3 tools, survives a bad line and evaluates the App 1 fixture', { timeout: 30_000 }, async () => {
    const { replies, rawLines, exitCode } = await session([
      request(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } }),
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      'this is not json',
      request(2, 'tools/list'),
      request(3, 'tools/call', { name: 'specforge_evaluate_dataset', arguments: { app: 'app-1-vampire-spend-slayer' } }),
      request(4, 'resources/list'),
      request(5, 'ping'),
    ]);

    expect(exitCode).toBe(0);
    // Every stdout line is a protocol message: nothing else leaked onto stdout.
    expect(rawLines).toHaveLength(6);
    expect(replies.map((r) => r.id)).toEqual([1, null, 2, 3, 4, 5]);

    expect(replies[0]?.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'specforge' } });
    expect(replies[1]?.error?.code).toBe(-32700);
    const tools = (replies[2]?.result?.tools as { name: string }[]).map((t) => t.name).sort();
    expect(tools).toEqual(['specforge_evaluate_dataset', 'specforge_scaffold_domain', 'specforge_verify_ledger']);

    const evaluation = replies[3]?.result as { isError?: boolean; structuredContent: { hauntScore: number; auditHash: string; totalMs: number } };
    expect(evaluation.isError).toBeUndefined();
    expect(evaluation.structuredContent.hauntScore).toBeGreaterThan(0);
    expect(evaluation.structuredContent.auditHash).toMatch(/^[0-9a-f]{64}$/);
    expect(evaluation.structuredContent.totalMs).toBeLessThan(2_000);

    expect(replies[4]?.result).toMatchObject({ resources: [{ uri: 'specforge://invariants' }] });
    expect(replies[5]?.result).toEqual({});
  });
});
