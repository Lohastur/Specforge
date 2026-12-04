/**
 * MCP method handlers (initialize, tools, resources) on top of protocol.ts.
 * Tools and resources are injected, so tests can run the server in memory.
 */
import { INVALID_PARAMS, RpcError, isPlainObject, type Methods } from './protocol.ts';

/** Newest first. The server answers with the client's version when it is listed here. */
export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;

/** MCP "resource not found" error code. */
export const RESOURCE_NOT_FOUND = -32002;

export type JsonSchema = Readonly<Record<string, unknown>>;

/** A failure the caller can fix (bad argument, unknown app). Reported as an `isError` tool result. */
export class ToolError extends Error {}

export interface ToolAnnotations {
  readonly title?: string;
  readonly readOnlyHint?: boolean;
  readonly destructiveHint?: boolean;
  readonly idempotentHint?: boolean;
  readonly openWorldHint?: boolean;
}

export interface Tool {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  readonly annotations: ToolAnnotations;
  run(args: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>>;
}

export interface Resource {
  readonly uri: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly mimeType: string;
  read(): Promise<string>;
}

export interface ServerInfo {
  readonly name: string;
  readonly title: string;
  readonly version: string;
  readonly instructions?: string;
}

export interface ToolResult {
  readonly content: readonly { readonly type: 'text'; readonly text: string }[];
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

export function negotiateProtocolVersion(requested: unknown): string {
  return typeof requested === 'string' && (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
    ? requested
    : SUPPORTED_PROTOCOL_VERSIONS[0];
}

function errorResult(message: string): ToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

/** Runs a tool and turns every failure into an `isError` result, so one bad call never ends the process. */
export async function callTool(tool: Tool, args: Readonly<Record<string, unknown>>, log: (message: string) => void): Promise<ToolResult> {
  try {
    const result = await tool.run(args);
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result };
  } catch (error) {
    if (error instanceof ToolError) return errorResult(error.message);
    log(`${tool.name} failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    return errorResult(`${tool.name} failed unexpectedly: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function createMcpMethods(
  info: ServerInfo,
  tools: readonly Tool[],
  resources: readonly Resource[],
  log: (message: string) => void = () => {},
): Methods {
  const toolsByName = new Map(tools.map((t) => [t.name, t]));
  const resourcesByUri = new Map(resources.map((r) => [r.uri, r]));

  return {
    initialize: (params) => ({
      protocolVersion: negotiateProtocolVersion(isPlainObject(params) ? params.protocolVersion : undefined),
      capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
      serverInfo: { name: info.name, title: info.title, version: info.version },
      ...(info.instructions ? { instructions: info.instructions } : {}),
    }),
    'notifications/initialized': () => undefined,
    'notifications/cancelled': () => undefined,
    ping: () => ({}),

    'tools/list': () => ({
      tools: tools.map((t) => ({
        name: t.name,
        title: t.title,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: { title: t.title, ...t.annotations },
      })),
    }),
    'tools/call': async (params) => {
      if (!isPlainObject(params) || typeof params.name !== 'string') {
        throw new RpcError(INVALID_PARAMS, 'tools/call needs params.name');
      }
      const tool = toolsByName.get(params.name);
      if (!tool) throw new RpcError(INVALID_PARAMS, `Unknown tool: ${params.name}. Tools: ${[...toolsByName.keys()].join(', ')}`);
      const args = params.arguments ?? {};
      if (!isPlainObject(args)) throw new RpcError(INVALID_PARAMS, 'tools/call params.arguments must be an object');
      return callTool(tool, args, log);
    },

    'resources/list': () => ({
      resources: resources.map((r) => ({ uri: r.uri, name: r.name, title: r.title, description: r.description, mimeType: r.mimeType })),
    }),
    'resources/templates/list': () => ({ resourceTemplates: [] }),
    'resources/read': async (params) => {
      const uri = isPlainObject(params) ? params.uri : undefined;
      const resource = typeof uri === 'string' ? resourcesByUri.get(uri) : undefined;
      if (!resource) throw new RpcError(RESOURCE_NOT_FOUND, `Resource not found: ${String(uri)}`, { uri });
      return { contents: [{ uri: resource.uri, mimeType: resource.mimeType, text: await resource.read() }] };
    },
  };
}
