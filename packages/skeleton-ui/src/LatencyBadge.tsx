export interface LatencyBadgeProps {
  /** Engine time in ms from `performance.now()`, or null before the first run. */
  readonly elapsedMs: number | null;
  readonly budgetMs?: number | undefined;
  readonly recordCount?: number | undefined;
}

export function formatMs(ms: number): string {
  return ms < 10 ? ms.toFixed(2) : ms.toFixed(1);
}

/** REQ-PERF-01: shows measured engine latency against the 100 ms budget. */
export function LatencyBadge({ elapsedMs, budgetMs = 100, recordCount }: LatencyBadgeProps) {
  if (elapsedMs === null) {
    return (
      <span className="sf-badge sf-badge--idle" role="status">
        Engine idle
      </span>
    );
  }
  const withinBudget = elapsedMs < budgetMs;
  return (
    <span
      className={`sf-badge ${withinBudget ? 'sf-badge--ok' : 'sf-badge--over'}`}
      role="status"
      title={`Measured with performance.now(); budget ${budgetMs} ms`}
    >
      <span aria-hidden="true">⏱</span> {formatMs(elapsedMs)} ms
      {recordCount !== undefined && <span className="sf-badge__meta"> · {recordCount} records</span>}
      <span className="sf-badge__meta"> · {withinBudget ? `under ${budgetMs} ms budget` : `over ${budgetMs} ms budget`}</span>
    </span>
  );
}
