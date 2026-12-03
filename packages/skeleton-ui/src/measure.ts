import {
  evaluate,
  type AnomalyRule,
  type AuditEntry,
  type EvaluationResult,
  type LogicalClock,
  type NormalizedRecord,
} from '@specforge/skeleton-core';

export interface TimedEvaluation {
  readonly result: EvaluationResult;
  /** Wall-clock time spent inside the engine, in milliseconds. */
  readonly elapsedMs: number;
}

/**
 * Runs the pure engine and measures it with `performance.now()`. Timing lives
 * here, in the browser shell, because the core must stay free of ambient time.
 */
export function timedEvaluate(
  records: readonly NormalizedRecord[],
  rules: readonly AnomalyRule[],
  clock: LogicalClock,
  ledger: readonly AuditEntry[] = [],
): TimedEvaluation {
  const start = performance.now();
  const result = evaluate(records, rules, { clock, ledger });
  return { result, elapsedMs: performance.now() - start };
}
