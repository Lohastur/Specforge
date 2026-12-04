import { ScoreFormula, createFlashLimiter, usePrefersReducedMotion } from '@specforge/skeleton-ui';
import { useEffect, useRef, useState } from 'react';
import {
  BAND_LABELS,
  CENTER,
  VIEWBOX,
  arcPath,
  clampScore,
  needleTip,
  severityBand,
  splatters,
  trackPath,
} from '../ui/gaugeGeometry';

export interface BloodSplatterGaugeProps {
  /** null before the first evaluation. */
  readonly score: number | null;
  readonly findingCount: number;
  /** Sum of the findings' integer weights, shown in the live formula (spec 06 REQ-VER-03). */
  readonly totalWeight?: number | null | undefined;
}

/**
 * Haunt Score dial (REQ-A11Y-01): role="meter" with a polite live announcement.
 * A rising score triggers one short pulse, rate-limited to 3 per second and
 * skipped entirely when the user prefers reduced motion.
 */
export function BloodSplatterGauge({ score, findingCount, totalWeight = null }: BloodSplatterGaugeProps) {
  const reducedMotion = usePrefersReducedMotion();
  const limiter = useRef(createFlashLimiter({ now: () => performance.now() }));
  const previous = useRef<number | null>(null);
  const [pulse, setPulse] = useState(0);

  const value = score === null ? 0 : clampScore(score);
  const band = severityBand(value);

  useEffect(() => {
    const before = previous.current;
    previous.current = score;
    if (score === null || reducedMotion) return;
    if ((before === null || score > before) && score > 0 && limiter.current.tryFlash()) setPulse((n) => n + 1);
  }, [score, reducedMotion]);

  const tip = needleTip(value);
  const announcement =
    score === null
      ? 'No data analysed yet.'
      : `Haunt Score ${value} out of 100: ${BAND_LABELS[band]}. ${findingCount} ${findingCount === 1 ? 'monster' : 'monsters'} found.`;

  return (
    <section className="sf-panel gauge" aria-labelledby="gauge-heading">
      <h2 id="gauge-heading" className="sf-panel__title">
        Haunt Score
      </h2>
      <div
        className={`gauge__dial gauge__dial--${band}${reducedMotion ? ' gauge__dial--static' : ''}`}
        role="meter"
        aria-label="Haunt Score"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={score === null ? 'No data' : `${value} of 100, ${BAND_LABELS[band]}`}
      >
        <svg viewBox={`0 0 ${VIEWBOX.width} ${VIEWBOX.height}`} aria-hidden="true" focusable="false">
          <path className="gauge__track" d={trackPath()} />
          {value > 0 && <path className="gauge__arc" d={arcPath(value)} />}
          {splatters(value).map((drop, i) => (
            <circle key={i} className="gauge__drop" cx={drop.x} cy={drop.y} r={drop.r} />
          ))}
          <line className="gauge__needle" x1={CENTER.x} y1={CENTER.y} x2={tip.x} y2={tip.y} />
          <circle className="gauge__hub" cx={CENTER.x} cy={CENTER.y} r={7} />
          {/* Keyed so React remounts it and the CSS animation restarts on each allowed pulse. */}
          {pulse > 0 && <path key={pulse} className="gauge__pulse" d={arcPath(value)} />}
        </svg>
        <p className="gauge__value">
          <span className="gauge__number">{score === null ? '—' : value}</span>
          <span className="gauge__band">{score === null ? 'Awaiting data' : BAND_LABELS[band]}</span>
        </p>
      </div>
      <ScoreFormula totalWeight={score === null ? null : totalWeight} />
      <p className="sf-sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </section>
  );
}
