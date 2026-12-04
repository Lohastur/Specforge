import { formatCents } from '../domain/spend';
import type { DrainBreakdown } from '../ui/drain';

export interface DrainSummaryProps {
  readonly breakdown: DrainBreakdown | null;
}

/** Recoverable money next to the gauge (spec 06 REQ-APP1-04). Same numbers as the Slay Cards total. */
export function DrainSummary({ breakdown }: DrainSummaryProps) {
  if (breakdown === null) return null;
  const parts: [string, number][] = [
    ['Fee creep', breakdown.feeCreepCents],
    ['Zombie subscriptions', breakdown.zombieCents],
    ['Duplicate refunds (one-time)', breakdown.duplicateCents],
  ];
  if (breakdown.otherCents > 0) parts.push(['Other', breakdown.otherCents]);

  return (
    <section className="sf-panel drain" aria-labelledby="drain-heading">
      <h2 id="drain-heading" className="sf-panel__title">
        Recoverable drain
      </h2>
      <p className="drain__total">
        <span className="drain__amount">{formatCents(breakdown.totalCents)}</span>
        <span className="sf-muted"> per year, including one-time refunds</span>
      </p>
      <dl className="drain__parts">
        {parts.map(([label, cents]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{formatCents(cents)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
