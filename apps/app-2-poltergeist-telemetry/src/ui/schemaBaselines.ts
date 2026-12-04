import { compareStrings, sortRecords, type AnomalyFinding, type NormalizedRecord } from '@specforge/skeleton-core';
import { groupBy, payloadEvents } from '../domain/telemetry';
import { BASELINE_SIZE, deriveBaseline } from '../rules/rule-schema-drift';

export interface BaselineKeyView {
  readonly key: string;
  /** Type learned from the baseline events (typeof, with null and array told apart). */
  readonly type: string;
  /** Set when rule-schema-drift reported this key. */
  readonly drift: { readonly observedTypes: readonly string[]; readonly driftedEvents: number; readonly explanation: string } | null;
}

export interface SchemaBaselineView {
  readonly schema: string;
  /** Healthy (`status === "ok"`) events of this schema in the evaluated window. */
  readonly healthySeen: number;
  readonly calibrated: boolean;
  readonly baselineEventIds: readonly string[];
  readonly keys: readonly BaselineKeyView[];
}

const DRIFT_RULE = 'rule-schema-drift';

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/**
 * What the schema-drift rule learned, per payload schema (spec 06 REQ-APP2-04).
 * It calls the rule's own `payloadEvents`, `groupBy` and `deriveBaseline` on the
 * same sorted window, so the panel cannot disagree with the rule; drift marks
 * come from the rule's findings.
 */
export function schemaBaselines(window: readonly NormalizedRecord[], findings: readonly AnomalyFinding[]): SchemaBaselineView[] {
  const healthy = payloadEvents(sortRecords(window)).filter((e) => e.status === 'ok');
  const drifts = new Map<string, AnomalyFinding>();
  for (const f of findings) {
    if (f.ruleId !== DRIFT_RULE || typeof f.evidence.schema !== 'string' || typeof f.evidence.key !== 'string') continue;
    drifts.set(`${f.evidence.schema}\u0000${f.evidence.key}`, f);
  }

  return [...groupBy(healthy, (e) => e.schema)]
    .sort(([a], [b]) => compareStrings(a, b))
    .map(([schema, events]) => {
      const calibrated = events.length >= BASELINE_SIZE;
      const baselineEvents = events.slice(0, BASELINE_SIZE);
      const keys: BaselineKeyView[] = calibrated
        ? [...deriveBaseline(baselineEvents)].map(([key, type]) => {
            const f = drifts.get(`${schema}\u0000${key}`);
            return {
              key,
              type,
              drift: f
                ? {
                    observedTypes: stringList(f.evidence.observedTypes),
                    driftedEvents: typeof f.evidence.driftedEvents === 'number' ? f.evidence.driftedEvents : f.recordIds.length,
                    explanation: f.explanation,
                  }
                : null,
            };
          })
        : [];
      return { schema, healthySeen: events.length, calibrated, baselineEventIds: calibrated ? baselineEvents.map((e) => e.id) : [], keys };
    });
}
