import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { INVALID_PARAMS, METHOD_NOT_FOUND, PARSE_ERROR, INVALID_REQUEST, RpcError, handleLine, serveLines, type Methods } from '../src/protocol.ts';
import { SUPPORTED_PROTOCOL_VERSIONS, ToolError, callTool, createMcpMethods, negotiateProtocolVersion, type Tool } from '../src/server.ts';

const echo: Methods = {
  echo: (params) => params,
  fail: () => {
    throw new RpcError(INVALID_PARAMS, 'bad params');
  },
  crash: () => {
    throw new Error('boom');
  },
};

const parse = (line: string | null): Record<string, unknown> => JSON.parse(line ?? 'null') as Record<string, unknown>;

describe('JSON-RPC line handling (REQ-MCP-11)', () => {
  it('answers requests with their id and result', async () => {
    expect(parse(await handleLine(echo, '{"jsonrpc":"2.0","id":7,"method":"echo","params":{"a":1}}'))).toEqual({ jsonrpc: '2.0', id: 7, result: { a: 1 } });
  });

  it('reports malformed JSON with -32700 and id null', async () => {
    expect(parse(await handleLine(echo, '{not json'))).toMatchObject({ id: null, error: { code: PARSE_ERROR } });
  });

  it('reports unknown methods with -32601 and keeps the id', async () => {
    expect(parse(await handleLine(echo, '{"jsonrpc":"2.0","id":"x","method":"nope"}'))).toMatchObject({ id: 'x', error: { code: METHOD_NOT_FOUND } });
  });

  it('rejects messages that are not JSON-RPC 2.0 requests, including batches', async () => {
    for (const line of ['{"id":1,"method":"echo"}', '[{"jsonrpc":"2.0","id":1,"method":"echo"}]', '42', '{"jsonrpc":"2.0","id":{},"method":"echo"}']) {
      expect(parse(await handleLine(echo, line))).toMatchObject({ error: { code: INVALID_REQUEST } });
    }
  });

  it('maps RpcError to its code and unexpected errors to -32603', async () => {
    expect(parse(await handleLine(echo, '{"jsonrpc":"2.0","id":1,"method":"fail"}'))).toMatchObject({ error: { code: INVALID_PARAMS, message: 'bad params' } });
    expect(parse(await handleLine(echo, '{"jsonrpc":"2.0","id":2,"method":"crash"}'))).toMatchObject({ error: { code: -32603, message: 'boom' } });
  });

  it('never answers notifications, blank lines or responses from the client', async () => {
    expect(await handleLine(echo, '{"jsonrpc":"2.0","method":"echo"}')).toBeNull();
    expect(await handleLine(echo, '{"jsonrpc":"2.0","method":"crash"}')).toBeNull();
    expect(await handleLine(echo, '{"jsonrpc":"2.0","method":"unknown/notification"}')).toBeNull();
    expect(await handleLine(echo, '   ')).toBeNull();
    expect(await handleLine(echo, '{"jsonrpc":"2.0","id":3,"result":{}}')).toBeNull();
  });

  it('keeps serving after a bad line and answers in arrival order', async () => {
    const input = new PassThrough();
    const out: string[] = [];
    const done = serveLines(echo, input, (line) => out.push(line));
    input.end(['{"jsonrpc":"2.0","id":1,"method":"echo","params":1}', 'garbage', '{"jsonrpc":"2.0","id":2,"method":"echo","params":2}', ''].join('\n'));
    await done;
    expect(out.map((l) => parse(l).id)).toEqual([1, null, 2]);
    for (const line of out) expect(line).not.toContain('\n');
  });
});

describe('MCP methods', () => {
  const tool: Tool = {
    name: 'demo_tool',
    title: 'Demo',
    description: 'Demo tool.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: async (args) => {
      if (args.mode === 'user') throw new ToolError('fix your input');
      if (args.mode === 'bug') throw new Error('internal');
      return { ok: true };
    },
  };
  const methods = createMcpMethods({ name: 'specforge', title: 'SpecForge', version: '0.0.0' }, [tool], [
    { uri: 'specforge://x', name: 'x', title: 'X', description: 'X.', mimeType: 'text/markdown', read: async () => '# x' },
  ]);
  const call = async (method: string, params?: unknown) => parse(await handleLine(methods, JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })));

  it('negotiates the protocol version', () => {
    expect(negotiateProtocolVersion('2025-06-18')).toBe('2025-06-18');
    expect(negotiateProtocolVersion('1999-01-01')).toBe(SUPPORTED_PROTOCOL_VERSIONS[0]);
    expect(negotiateProtocolVersion(undefined)).toBe(SUPPORTED_PROTOCOL_VERSIONS[0]);
  });

  it('initialize declares tools and resources and echoes a supported version', async () => {
    const reply = await call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    expect(reply.result).toMatchObject({ protocolVersion: '2024-11-05', capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'specforge' } });
  });

  it('lists tools with names Kiro accepts', async () => {
    const reply = (await call('tools/list')) as { result: { tools: { name: string; description: string }[] } };
    for (const t of reply.result.tools) {
      expect(t.name).toMatch(/^[a-zA-Z][a-zA-Z0-9_]*$/);
      expect(`specforge_${t.name}`.length).toBeLessThanOrEqual(64);
      expect(t.description.trim()).not.toBe('');
    }
  });

  it('returns tool output as text plus structuredContent, and failures as isError results', async () => {
    expect(await call('tools/call', { name: 'demo_tool', arguments: {} })).toMatchObject({
      result: { content: [{ type: 'text', text: JSON.stringify({ ok: true }, null, 2) }], structuredContent: { ok: true } },
    });
    expect(await call('tools/call', { name: 'demo_tool', arguments: { mode: 'user' } })).toMatchObject({
      result: { isError: true, content: [{ text: 'fix your input' }] },
    });
    expect(await callTool(tool, { mode: 'bug' }, () => {})).toMatchObject({ isError: true });
  });

  it('rejects unknown tools and non-object arguments as invalid params', async () => {
    expect(await call('tools/call', { name: 'nope' })).toMatchObject({ error: { code: INVALID_PARAMS } });
    expect(await call('tools/call', { name: 'demo_tool', arguments: [1] })).toMatchObject({ error: { code: INVALID_PARAMS } });
  });

  it('reads resources and reports unknown ones', async () => {
    expect(await call('resources/read', { uri: 'specforge://x' })).toMatchObject({ result: { contents: [{ uri: 'specforge://x', text: '# x' }] } });
    expect(await call('resources/read', { uri: 'specforge://missing' })).toMatchObject({ error: { code: -32002 } });
  });
});
