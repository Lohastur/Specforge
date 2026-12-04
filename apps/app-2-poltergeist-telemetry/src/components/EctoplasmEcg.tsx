import { ScoreFormula, createFlashLimiter, usePrefersReducedMotion } from '@specforge/skeleton-ui';
import { useEffect, useRef, useState } from 'react';
import type { ScorePoint } from '../stream/replay';
import { ECG_VIEWBOX, ecgMarkers, ecgPath, scoreToY, sweepX } from '../ui/ecgPath';

/** Glyph and label per rule. Shapes differ, so the markers do not rely on colour. */
const RULE_MARKS: Readonly<Record<string, readonly [glyph: string, label: string]>> = {
  'rule-retry-storm': ['⚡', 'Retry storm'],
  'rule-heartbeat-flatline': ['♥', 'Heartbeat flatline'],
  'rule-schema-drift': ['◆', 'Schema drift'],
};
const mark = (ruleId: string) => RULE_MARKS[ruleId] ?? (['•', ruleId] as const);

export interface EctoplasmEcgProps {
  readonly history: readonly ScorePoint[];
  readonly score: number | null;
  readonly findingCount: number;
  readonly playing: boolean;
  /** Sum of the findings' integer weights, shown in the live formula (spec 06 REQ-VER-03). */
  readonly totalWeight?: number | null | undefined;
}

function bandLabel(score: number): string {
  if (score >= 75) return 'Full possession';
  if (score >= 50) return 'Active haunting';
  if (score >= 25) return 'Faint activity';
  return 'Quiet';
}

/**
 * Real-time Haunt Score oscilloscope (REQ-A11Y-01). The trace is SVG, the
 * scan-line sweep is a CSS animation that only runs while playing and with
 * motion allowed, and the alert glow on new anomalies goes through the flash
 * limiter (max 3/s).
 */
export function EctoplasmEcg({ history, score, findingCount, playing, totalWeight = null }: EctoplasmEcgProps) {
  const reducedMotion = usePrefersReducedMotion();
  const limiter = useRef(createFlashLimiter({ now: () => performance.now() }));
  const lastFindings = useRef(0);
  const [glow, setGlow] = useState(0);

  useEffect(() => {
    const before = lastFindings.current;
    lastFindings.current = findingCount;
    if (!reducedMotion && findingCount > before && limiter.current.tryFlash()) setGlow((n) => n + 1);
  }, [findingCount, reducedMotion]);

  const value = score ?? 0;
  const markers = ecgMarkers(history);
  const latestCounts = history[history.length - 1]?.ruleCounts ?? {};
  const announcement =
    score === null
      ? 'No events received yet.'
      : `Haunt Score ${value} out of 100: ${bandLabel(value)}. ${findingCount} ${findingCount === 1 ? 'anomaly' : 'anomalies'} detected.`;

  return (
    <section className="sf-panel ecg" aria-labelledby="ecg-heading">
      <div className="ecg__header">
        <h2 id="ecg-heading" className="sf-panel__title">
          Ectoplasm ECG
        </h2>
        <div
          className="ecg__score"
          role="meter"
          aria-label="Haunt Score"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={value}
          aria-valuetext={score === null ? 'No data' : `${value} of 100, ${bandLabel(value)}`}
        >
          <span className="ecg__number">{score === null ? '—' : value}</span>
          <span className="ecg__band">{score === null ? 'Awaiting signal' : bandLabel(value)}</span>
        </div>
      </div>
      <div className={`ecg__screen${playing && !reducedMotion ? ' ecg__screen--live' : ''}`}>
        <svg viewBox={`0 0 ${ECG_VIEWBOX.width} ${ECG_VIEWBOX.height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          {[25, 50, 75].map((s) => (
            <line key={s} className="ecg__grid" x1={0} x2={ECG_VIEWBOX.width} y1={scoreToY(s)} y2={scoreToY(s)} />
          ))}
          <path className="ecg__trace" d={ecgPath(history)} />
          <line className="ecg__cursor" x1={sweepX(history)} x2={sweepX(history)} y1={0} y2={ECG_VIEWBOX.height} />
        </svg>
        {glow > 0 && <div key={glow} className="ecg__glow" aria-hidden="true" />}
      </div>
      {/* Static markers (no animation, so no flashes): which rule fired at which step. */}
      <div className="ecg__lane" aria-hidden="true">
        {markers.map((m) => (
          <span
            key={`${m.x}-${m.ruleId}`}
            className="ecg__marker"
            style={{ left: `${(m.x / ECG_VIEWBOX.width) * 100}%`, marginLeft: `${m.stack * 1.1 - 0.4}rem` }}
            title={mark(m.ruleId)[1]}
          >
            {mark(m.ruleId)[0]}
          </span>
        ))}
      </div>
      <ul className="ecg__legend" aria-label="Anomalies by rule">
        {Object.keys(RULE_MARKS).map((ruleId) => (
          <li key={ruleId}>
            <span aria-hidden="true">{mark(ruleId)[0]} </span>
            {mark(ruleId)[1]}: {latestCounts[ruleId] ?? 0}
          </li>
        ))}
      </ul>
      <p className="ecg__caption sf-muted">
        Each blip is a step of the replay; spikes mark new anomalies. {history.length} {history.length === 1 ? 'evaluation' : 'evaluations'} so far.
      </p>
      <ScoreFormula totalWeight={score === null ? null : totalWeight} />
      <p className="sf-sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </section>
  );
}
