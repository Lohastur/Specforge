import type { AnomalyFinding, AnomalyRule } from '@specforge/skeleton-core';
import { formatDuration, groupBy, isoUtc, webhookEvents, type WebhookEvent } from '../domain/telemetry';

const RULE_ID = 'rule-retry-storm';
export const STORM_MIN_FAILURES = 5;
export const STORM_WINDOW_MS = 60_000;

/** Shortest time spanned by any STORM_MIN_FAILURES consecutive failures in the run, or undefined if the run is too short. */
function tightestBurstMs(run: readonly WebhookEvent[]): number | undefined {
  let best: number | undefined;
  for (let i = 0; i + STORM_MIN_FAILURES - 1 < run.length; i++) {
    const span = run[i + STORM_MIN_FAILURES - 1]!.timestamp - run[i]!.timestamp;
    if (best === undefined || span < best) best = span;
  }
  return best;
}

function describeFailures(run: readonly WebhookEvent[]): string {
  const counts = new Map<string, number>();
  for (const e of run) {
    const label = e.status === 'timeout' ? 'timeout' : String(e.statusCode ?? e.status);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([label, n]) => `${n}× ${label}`)
    .join(', ');
}

/**
 * Poltergeist: an endpoint that fails (5xx or timeout) at least 5 times in a
 * row with 5 of those failures inside 60 s. One finding per unbroken run of
 * failures; any successful delivery ends the run.
 */
export const rule: AnomalyRule = {
  id: RULE_ID,
  name: 'Webhook retry storm',
  monsterClass: 'poltergeist',
  evaluate(sortedRecords) {
    const findings: AnomalyFinding[] = [];
    for (const [endpoint, events] of groupBy(webhookEvents(sortedRecords), (e) => e.endpoint)) {
      const runs: WebhookEvent[][] = [];
      let current: WebhookEvent[] = [];
      for (const e of events) {
        if (e.failed) current.push(e);
        else if (current.length > 0) {
          runs.push(current);
          current = [];
        }
      }
      if (current.length > 0) runs.push(current);

      for (const run of runs) {
        const burstMs = tightestBurstMs(run);
        if (burstMs === undefined || burstMs > STORM_WINDOW_MS) continue;
        const first = run[0]!;
        const last = run[run.length - 1]!;
        const ongoing = last === events[events.length - 1];
        findings.push({
          ruleId: RULE_ID,
          monsterClass: 'poltergeist',
          severityWeight: 30,
          recordIds: run.map((e) => e.id),
          explanation:
            `${endpoint} failed ${run.length} times in a row (${describeFailures(run)}) between ${isoUtc(first.timestamp)} and ` +
            `${isoUtc(last.timestamp)}; ${STORM_MIN_FAILURES} failures landed within ${formatDuration(burstMs)}. ` +
            (ongoing ? 'No successful delivery since: the storm is ongoing.' : 'A later delivery succeeded.'),
          evidence: {
            endpoint,
            service: endpoint,
            failureCount: run.length,
            firstAt: first.timestamp,
            lastAt: last.timestamp,
            tightestBurstMs: burstMs,
            failures: describeFailures(run),
            ongoing,
          },
        });
      }
    }
    return findings;
  },
};
