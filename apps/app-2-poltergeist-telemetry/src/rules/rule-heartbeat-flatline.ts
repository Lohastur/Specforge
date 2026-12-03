import type { AnomalyFinding, AnomalyRule } from '@specforge/skeleton-core';
import { formatDuration, groupBy, heartbeats, isoUtc } from '../domain/telemetry';

const RULE_ID = 'rule-heartbeat-flatline';
export const DEFAULT_EXPECTED_INTERVAL_MS = 10_000;
export const FLATLINE_FACTOR = 3;

/**
 * Poltergeist: a service whose heartbeat went silent. Fires once per gap
 * between consecutive heartbeats that exceeds 3x the interval the earlier
 * heartbeat promised (default 10 s).
 */
export const rule: AnomalyRule = {
  id: RULE_ID,
  name: 'Heartbeat flatline',
  monsterClass: 'poltergeist',
  evaluate(sortedRecords) {
    const findings: AnomalyFinding[] = [];
    for (const [serviceId, beats] of groupBy(heartbeats(sortedRecords), (b) => b.serviceId)) {
      for (let i = 1; i < beats.length; i++) {
        const prev = beats[i - 1]!;
        const next = beats[i]!;
        const expectedIntervalMs = prev.expectedIntervalMs ?? DEFAULT_EXPECTED_INTERVAL_MS;
        const gapMs = next.timestamp - prev.timestamp;
        if (gapMs <= FLATLINE_FACTOR * expectedIntervalMs) continue;
        const missedBeats = Math.floor(gapMs / expectedIntervalMs) - 1;
        findings.push({
          ruleId: RULE_ID,
          monsterClass: 'poltergeist',
          severityWeight: 25,
          recordIds: [prev.id, next.id],
          explanation:
            `${serviceId} flatlined: no heartbeat for ${formatDuration(gapMs)} between ${isoUtc(prev.timestamp)} and ` +
            `${isoUtc(next.timestamp)} (expected every ${formatDuration(expectedIntervalMs)}, about ${missedBeats} beats missed).`,
          evidence: {
            serviceId,
            service: serviceId,
            gapMs,
            expectedIntervalMs,
            missedBeats,
            silentFrom: prev.timestamp,
            silentUntil: next.timestamp,
          },
        });
      }
    }
    return findings;
  },
};
