/** Minimal JSONL reader for script tests (the real parser is TypeScript in skeleton-ui). */
export function parseEventJsonlForTest(text) {
  const records = [];
  const warnings = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (line.trim() === '') return;
    try {
      const value = JSON.parse(line);
      if (typeof value.id !== 'string' || Number.isNaN(Date.parse(value.ts)) || typeof value.type !== 'string') warnings.push(i + 1);
      else records.push(value);
    } catch {
      warnings.push(i + 1);
    }
  });
  return { records, warnings };
}
