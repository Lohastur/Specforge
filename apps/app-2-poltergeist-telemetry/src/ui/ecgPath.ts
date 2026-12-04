import { compareStrings } from '@specforge/skeleton-core';
import type { ScorePoint } from '../stream/replay';

export const ECG_VIEWBOX = { width: 600, height: 160 } as const;
const PADDING = 8;

const clamp = (v: number, lo: number, hi: number) => (Number.isNaN(v) ? lo : Math.min(hi, Math.max(lo, v)));
const fmt = (n: number) => Number(n.toFixed(2));

/** Maps a Haunt Score to a y coordinate: 0 at the bottom, 100 at the top. */
export function scoreToY(score: number): number {
  const usable = ECG_VIEWBOX.height - PADDING * 2;
  return fmt(PADDING + usable * (1 - clamp(score, 0, 100) / 100));
}

/**
 * ECG-style polyline for the score history. Each point is drawn as a short
 * flat segment followed by a spike whose height grows when new findings
 * appeared, so new anomalies read as heartbeat blips. Only the most recent
 * `maxPoints` are drawn.
 */
export function ecgPath(history: readonly ScorePoint[], maxPointsRequested = 60): string {
  const maxPoints = Math.max(1, Math.floor(maxPointsRequested) || 1);
  const points = history.slice(-maxPoints);
  if (points.length === 0) return `M 0 ${scoreToY(0)} L ${ECG_VIEWBOX.width} ${scoreToY(0)}`;
  const slot = ECG_VIEWBOX.width / maxPoints;
  let d = `M 0 ${scoreToY(points[0]!.hauntScore)}`;
  points.forEach((p, i) => {
    const prev = i > 0 ? points[i - 1]! : undefined;
    const x0 = i * slot;
    const y = scoreToY(p.hauntScore);
    const newFindings = prev ? Math.max(0, p.findingCount - prev.findingCount) : 0;
    if (newFindings > 0) {
      const spike = clamp(18 + newFindings * 12, 0, ECG_VIEWBOX.height);
      d += ` L ${fmt(x0 + slot * 0.3)} ${y} L ${fmt(x0 + slot * 0.45)} ${fmt(clamp(y - spike, PADDING, ECG_VIEWBOX.height - PADDING))}`;
      d += ` L ${fmt(x0 + slot * 0.6)} ${fmt(clamp(y + spike / 3, PADDING, ECG_VIEWBOX.height - PADDING))} L ${fmt(x0 + slot * 0.75)} ${y}`;
    }
    d += ` L ${fmt(x0 + slot)} ${y}`;
  });
  return d;
}

/** x position of the sweep cursor for the latest point. */
export function sweepX(history: readonly ScorePoint[], maxPointsRequested = 60): number {
  const maxPoints = Math.max(1, Math.floor(maxPointsRequested) || 1);
  return fmt(Math.min(history.length, maxPoints) * (ECG_VIEWBOX.width / maxPoints));
}

export interface EcgMarker {
  /** x of the spike tip in viewBox units, so markers line up with the trace. */
  readonly x: number;
  readonly ruleId: string;
  /** Position among the markers of the same step (0 for the first rule). */
  readonly stack: number;
  /** New findings of this rule at this step. */
  readonly added: number;
}

/**
 * One marker per rule whose finding count rose at a step (spec 06 REQ-APP2-05),
 * for the same visible window as `ecgPath`. Rules are taken in sorted id order,
 * so the result is deterministic.
 */
export function ecgMarkers(history: readonly ScorePoint[], maxPointsRequested = 60): EcgMarker[] {
  const maxPoints = Math.max(1, Math.floor(maxPointsRequested) || 1);
  const start = Math.max(0, history.length - maxPoints);
  const slot = ECG_VIEWBOX.width / maxPoints;
  const markers: EcgMarker[] = [];
  for (let i = start; i < history.length; i++) {
    const now = history[i]!.ruleCounts ?? {};
    const before = i > 0 ? (history[i - 1]!.ruleCounts ?? {}) : {};
    let stack = 0;
    for (const ruleId of Object.keys(now).sort(compareStrings)) {
      const added = (now[ruleId] ?? 0) - (before[ruleId] ?? 0);
      if (added > 0) markers.push({ x: fmt((i - start) * slot + slot * 0.45), ruleId, stack: stack++, added });
    }
  }
  return markers;
}
