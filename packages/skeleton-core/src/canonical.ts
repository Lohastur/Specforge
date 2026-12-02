/**
 * Deterministic JSON serialization: object keys are sorted by UTF-16 code
 * units, so structurally equal values always produce the same string.
 * Follows JSON.stringify conventions for non-JSON values (undefined, functions
 * and symbols are dropped from objects and become null in arrays; non-finite
 * numbers become null). Bigints are serialized as decimal strings.
 */
export function canonicalize(value: unknown): string {
  return serialize(value, new Set<object>()) ?? 'null';
}

function serialize(value: unknown, seen: Set<object>): string | undefined {
  switch (typeof value) {
    case 'string':
      return JSON.stringify(value);
    case 'number':
      return Number.isFinite(value) ? JSON.stringify(value) : 'null';
    case 'boolean':
      return value ? 'true' : 'false';
    case 'bigint':
      return JSON.stringify(value.toString());
    case 'undefined':
    case 'function':
    case 'symbol':
      return undefined;
  }

  if (value === null) return 'null';

  const obj = value as object;
  if (seen.has(obj)) throw new TypeError('canonicalize: cyclic structure');
  seen.add(obj);
  try {
    if (Array.isArray(obj)) {
      return `[${obj.map((item) => serialize(item, seen) ?? 'null').join(',')}]`;
    }
    const entries: string[] = [];
    for (const key of Object.keys(obj).sort(compareStrings)) {
      const serialized = serialize((obj as Record<string, unknown>)[key], seen);
      if (serialized !== undefined) entries.push(`${JSON.stringify(key)}:${serialized}`);
    }
    return `{${entries.join(',')}}`;
  } finally {
    seen.delete(obj);
  }
}

/** Locale-independent string comparison by UTF-16 code units. */
export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
