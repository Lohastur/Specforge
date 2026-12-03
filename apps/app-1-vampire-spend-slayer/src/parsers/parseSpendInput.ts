import type { NormalizedRecord } from '@specforge/skeleton-core';
import { parseBankCsv, parseUsageTelemetry, type ParseWarning } from './csvParser';

export interface SpendInput {
  readonly bankCsv: string;
  readonly usageText: string;
}

export interface SpendParseResult {
  readonly records: NormalizedRecord[];
  readonly bankCount: number;
  readonly usageCount: number;
  readonly bankWarnings: ParseWarning[];
  readonly usageWarnings: ParseWarning[];
}

/** Single entry point used by the parse worker, the main-thread fallback and the tests. */
export function parseSpendInput({ bankCsv, usageText }: SpendInput): SpendParseResult {
  const bank = parseBankCsv(bankCsv);
  const usage = parseUsageTelemetry(usageText);
  return {
    records: [...bank.records, ...usage.records],
    bankCount: bank.records.length,
    usageCount: usage.records.length,
    bankWarnings: bank.warnings,
    usageWarnings: usage.warnings,
  };
}
