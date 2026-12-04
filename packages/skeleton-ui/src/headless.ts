import type { AnomalyRule, NormalizedRecord } from '@specforge/skeleton-core';
import type { ParseWarning } from './parsing';

/** Raw dataset text, as read from a file or pasted. */
export interface HeadlessDataset {
  /** CSV or JSONL text. */
  readonly primary: string;
  /** Optional second input, e.g. App 1's seat/usage telemetry. */
  readonly secondary?: string;
}

/**
 * Contract of `apps/<slug>/src/headless.ts` (spec 05 §3.4): the app's rules,
 * parser and fixture without React, so the SpecForge MCP server evaluates a
 * dataset with exactly the code the page runs. Compose existing functions
 * only; no domain logic lives here.
 */
export interface HeadlessApp {
  readonly slug: string;
  readonly rules: readonly AnomalyRule[];
  parse(dataset: HeadlessDataset): { readonly records: readonly NormalizedRecord[]; readonly warnings: readonly ParseWarning[] };
  /** Records the engine sees, e.g. App 2's last-500 window. Identity when absent. */
  window?(records: readonly NormalizedRecord[]): readonly NormalizedRecord[];
  /** The seeded fixture the page evaluates on load. */
  fixture(): HeadlessDataset;
}
