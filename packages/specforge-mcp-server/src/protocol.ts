/**
 * Minimal JSON-RPC 2.0 over newline-delimited stdio, as used by the MCP stdio
 * transport. One message per line, UTF-8, no embedded newlines.
 */
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';

export const PARSE_ERROR = -32700;
export const INVALID_REQUEST = -32600;
export const METHOD_NOT_FOUND = -32601;
export const INVALID_PARAMS = -32602;
export const INTERNAL_ERROR = -32603;

export type RpcId = string | number | null;

/** Thrown by a method handler to answer with a specific JSON-RPC error. */
export class RpcError extends Error {
  readonly code: number;
  readonly data: unknown;

  constructor(code: number, message: string, data?: unknown) {
    super(message);
    this.code = code;
    this.data = data;
  }
}

export type MethodHandler = (params: unknown) => unknown;
export type Methods = Readonly<Record<string, MethodHandler>>;

interface RpcErrorBody {
  readonly code: number;
  readonly message: string;
  readonly data?: unknown;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is RpcId {
  return value === null || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
}

function errorLine(id: RpcId, code: number, message: string, data?: unknown): string {
  const error: RpcErrorBody = data === undefined ? { code, message } : { code, message, data };
  return JSON.stringify({ jsonrpc: '2.0', id, error });
}

/**
 * Handles one input line. Returns the response line, or null when nothing
 * must be sent (blank lines, notifications, responses from the client).
 * Never throws: every failure becomes a JSON-RPC error response.
 */
export async function handleLine(methods: Methods, line: string): Promise<string | null> {
  const text = line.trim();
  if (text === '') return null;

  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return errorLine(null, PARSE_ERROR, 'Parse error: each line must be one JSON-RPC message');
  }

  if (!isPlainObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    // We never send requests to the client, so a stray response is ignored rather than answered.
    if (isPlainObject(message) && message.jsonrpc === '2.0' && ('result' in message || 'error' in message)) return null;
    const id = isPlainObject(message) && isId(message.id) ? message.id : null;
    return errorLine(id, INVALID_REQUEST, 'Invalid Request: expected {"jsonrpc":"2.0","method":...}');
  }

  const isNotification = !('id' in message);
  if (!isNotification && !isId(message.id)) {
    return errorLine(null, INVALID_REQUEST, 'Invalid Request: id must be a string, a number or null');
  }
  const handler = Object.hasOwn(methods, message.method) ? methods[message.method] : undefined;

  if (isNotification) {
    if (handler) {
      try {
        await handler(message.params);
      } catch {
        // Notifications never get a response, not even an error.
      }
    }
    return null;
  }

  const id = message.id as RpcId;
  if (!handler) return errorLine(id, METHOD_NOT_FOUND, `Method not found: ${message.method}`);
  try {
    const result = await handler(message.params);
    return JSON.stringify({ jsonrpc: '2.0', id, result: result ?? {} });
  } catch (error) {
    if (error instanceof RpcError) return errorLine(id, error.code, error.message, error.data);
    return errorLine(id, INTERNAL_ERROR, error instanceof Error ? error.message : String(error));
  }
}

/**
 * Reads messages line by line and answers them in arrival order. `write`
 * receives complete response lines (without the trailing newline). Resolves
 * when the input closes and every pending message has been answered.
 */
export function serveLines(methods: Methods, input: Readable, write: (line: string) => void): Promise<void> {
  const lines = createInterface({ input, crlfDelay: Infinity });
  let queue: Promise<void> = Promise.resolve();
  lines.on('line', (line) => {
    queue = queue.then(async () => {
      const reply = await handleLine(methods, line);
      if (reply !== null) write(reply);
    });
  });
  return new Promise((resolve) => {
    lines.on('close', () => {
      void queue.then(resolve);
    });
  });
}
