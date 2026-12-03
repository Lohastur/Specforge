import { compareStrings, type AnomalyFinding, type AnomalyRule } from '@specforge/skeleton-core';
import { groupBy, isoUtc, payloadEvents, valueType, type PayloadEvent } from '../domain/telemetry';

const RULE_ID = 'rule-schema-drift';
export const BASELINE_SIZE = 5;

interface Drift {
  readonly event: PayloadEvent;
  /** 'missing' or the observed value type. */
  readonly observed: string;
}

/**
 * Baseline schema of a payload type: keys present in all of the first
 * BASELINE_SIZE healthy events with one consistent value type. Keys that are
 * optional or polymorphic in the baseline are not enforced.
 */
export function deriveBaseline(events: readonly PayloadEvent[]): Map<string, string> {
  const baseline = new Map<string, string>();
  const [first, ...rest] = events;
  if (!first) return baseline;
  for (const key of Object.keys(first.data).sort(compareStrings)) {
    const type = valueType(first.data[key]);
    if (rest.every((e) => Object.hasOwn(e.data, key) && valueType(e.data[key]) === type)) baseline.set(key, type);
  }
  return baseline;
}

/**
 * Poltergeist: a payload type whose shape changes silently. The baseline comes
 * from the first 5 healthy (`status === "ok"`) events of each schema in
 * (timestamp, id) order. Each later healthy event that drops a baseline key or
 * changes its type is drift. One finding per drifted key (all offending events
 * attached), so a single broken producer does not flood the score.
 */
export const rule: AnomalyRule = {
  id: RULE_ID,
  name: 'Schema drift',
  monsterClass: 'poltergeist',
  evaluate(sortedRecords) {
    const findings: AnomalyFinding[] = [];
    const healthy = payloadEvents(sortedRecords).filter((e) => e.status === 'ok');
    for (const [schema, events] of groupBy(healthy, (e) => e.schema)) {
      if (events.length <= BASELINE_SIZE) continue;
      const baselineEvents = events.slice(0, BASELINE_SIZE);
      const baseline = deriveBaseline(baselineEvents);

      const drifts = new Map<string, Drift[]>();
      for (const event of events.slice(BASELINE_SIZE)) {
        for (const [key, expected] of baseline) {
          const observed = Object.hasOwn(event.data, key) ? valueType(event.data[key]) : 'missing';
          if (observed === expected) continue;
          const list = drifts.get(key);
          if (list) list.push({ event, observed });
          else drifts.set(key, [{ event, observed }]);
        }
      }

      for (const [key, list] of drifts) {
        const first = list[0]!;
        const expected = baseline.get(key)!;
        const observedTypes = [...new Set(list.map((d) => d.observed))].sort(compareStrings);
        const what = first.observed === 'missing' ? `dropped "${key}"` : `changed "${key}" from ${expected} to ${first.observed}`;
        findings.push({
          ruleId: RULE_ID,
          monsterClass: 'poltergeist',
          severityWeight: 20,
          recordIds: list.map((d) => d.event.id),
          explanation:
            `${schema} ${what} at ${isoUtc(first.event.timestamp)} (event ${first.event.id}); ` +
            `${list.length} healthy ${list.length === 1 ? 'event' : 'events'} drifted from the baseline of the first ${BASELINE_SIZE}.`,
          evidence: {
            schema,
            service: schema,
            key,
            expectedType: expected,
            observedTypes,
            driftedEvents: list.length,
            firstDriftAt: first.event.timestamp,
            baselineEventIds: baselineEvents.map((e) => e.id),
          },
        });
      }
    }
    return findings;
  },
};
