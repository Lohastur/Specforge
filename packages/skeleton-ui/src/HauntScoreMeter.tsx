import { useEffect, useRef, useState } from 'react';
import { createFlashLimiter } from './flashLimiter';
import { usePrefersReducedMotion } from './hooks';
import { ScoreFormula } from './ScoreFormula';

export interface HauntScoreMeterProps {
  /** null before the first evaluation. */
  readonly score: number | null;
  readonly findingCount: number;
  /** Noun for one finding in the announcement, e.g. "banshee". */
  readonly findingNoun?: string | undefined;
  /** Sum of the findings' integer weights, shown in the live formula (spec 06 REQ-VER-03). */
  readonly totalWeight?: number | null | undefined;
}

export function scoreBand(score: number): string {
  if (score >= 75) return 'Possessed';
  if (score >= 50) return 'Haunted';
  if (score >= 25) return 'Uneasy';
  return 'Calm';
}

/**
 * Generic accessible Haunt Score meter for new domain apps: role="meter",
 * one polite live announcement per evaluation, and a single rate-limited pulse
 * when the score rises (skipped under prefers-reduced-motion).
 */
export function HauntScoreMeter({ score, findingCount, findingNoun = 'anomaly', totalWeight = null }: HauntScoreMeterProps) {
  const reducedMotion = usePrefersReducedMotion();
  const limiter = useRef(createFlashLimiter({ now: () => performance.now() }));
  const previous = useRef<number | null>(null);
  const [pulse, setPulse] = useState(0);
  const value = score === null || Number.isNaN(score) ? 0 : Math.min(100, Math.max(0, score));

  useEffect(() => {
    const before = previous.current;
    previous.current = score;
    if (score === null || reducedMotion) return;
    if ((before === null || score > before) && score > 0 && limiter.current.tryFlash()) setPulse((n) => n + 1);
  }, [score, reducedMotion]);

  const plural = findingCount === 1 ? findingNoun : `${findingNoun}s`;
  return (
    <section className="sf-panel sf-meter" aria-labelledby="sf-meter-heading">
      <h2 id="sf-meter-heading" className="sf-panel__title">
        Haunt Score
      </h2>
      <div
        className="sf-meter__row"
        role="meter"
        aria-label="Haunt Score"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={score === null ? 'No data' : `${value} of 100, ${scoreBand(value)}`}
      >
        <span className="sf-meter__number">{score === null ? '—' : value}</span>
        <div className={`sf-meter__track${reducedMotion ? ' sf-meter__track--static' : ''}`} aria-hidden="true">
          <div className="sf-meter__fill" style={{ width: `${value}%` }} />
          {pulse > 0 && <div key={pulse} className="sf-meter__pulse" />}
        </div>
        <span className="sf-meter__band">{score === null ? 'Awaiting data' : scoreBand(value)}</span>
      </div>
      <ScoreFormula totalWeight={score === null ? null : totalWeight} />
      <p className="sf-sr-only" aria-live="polite" aria-atomic="true">
        {score === null ? 'No data analysed yet.' : `Haunt Score ${value} out of 100: ${scoreBand(value)}. ${findingCount} ${plural} found.`}
      </p>
    </section>
  );
}
