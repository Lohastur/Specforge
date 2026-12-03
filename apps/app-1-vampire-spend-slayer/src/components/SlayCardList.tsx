import { useId, useMemo, useState } from 'react';
import { formatCents } from '../domain/spend';
import { SORT_LABELS, sortSlayCards, totalAnnualDrainCents, type SlayCard, type SlaySortKey } from '../ui/slayCards';

export interface SlayCardListProps {
  readonly cards: readonly SlayCard[];
  readonly analysed: boolean;
}

const MONSTER_ICON: Readonly<Record<string, string>> = { vampire: '🧛', zombie: '🧟' };

function drainLabel(card: SlayCard): string {
  if (card.cadence === 'one-time') return `${formatCents(card.annualizedDrainCents)} refund due`;
  return `${formatCents(card.annualizedDrainCents)} / year`;
}

/** REQ-APP1-03: sortable, actionable anomaly cards. */
export function SlayCardList({ cards, analysed }: SlayCardListProps) {
  const [sortBy, setSortBy] = useState<SlaySortKey>('drain');
  const selectId = useId();
  const sorted = useMemo(() => sortSlayCards(cards, sortBy), [cards, sortBy]);
  const total = totalAnnualDrainCents(cards);

  return (
    <section className="sf-panel slay" aria-labelledby="slay-heading">
      <div className="slay__header">
        <h2 id="slay-heading" className="sf-panel__title">
          Slay Cards ({cards.length})
        </h2>
        <div className="slay__sort">
          <label htmlFor={selectId}>Sort by</label>
          <select id={selectId} className="sf-select" value={sortBy} onChange={(e) => setSortBy(e.target.value as SlaySortKey)}>
            {(Object.keys(SORT_LABELS) as SlaySortKey[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!analysed ? (
        <p className="sf-muted">Load the seeded fixture or your own statement to hunt for vampires.</p>
      ) : cards.length === 0 ? (
        <p className="sf-ok">No vampires, zombies or duplicates found. Your wallet is safe.</p>
      ) : (
        <>
          <p className="slay__total">
            Total drain: <strong>{formatCents(total)}</strong> <span className="sf-muted">(annualised recurring + one-time refunds)</span>
          </p>
          <ol className="slay__list">
            {sorted.map((card) => (
              <li key={card.key}>
                <article className={`slay-card slay-card--${card.monsterClass}`} aria-labelledby={`${card.key}-title`}>
                  <header className="slay-card__header">
                    <span className="slay-card__icon" aria-hidden="true">
                      {MONSTER_ICON[card.monsterClass] ?? '👻'}
                    </span>
                    <h3 id={`${card.key}-title`} className="slay-card__title">
                      {card.vendor}
                    </h3>
                    <span className="sf-chip">{card.monsterClass}</span>
                  </header>
                  <p className="slay-card__drain">{drainLabel(card)}</p>
                  <p className="slay-card__explanation">{card.explanation}</p>
                  <dl className="slay-card__meta">
                    <div>
                      <dt>Rule</dt>
                      <dd>
                        <code>{card.ruleId}</code> · weight {card.severityWeight}
                      </dd>
                    </div>
                    <div>
                      <dt>Records</dt>
                      <dd>
                        {card.recordIds.map((id, i) => (
                          <span key={`${id}-${i}`}>
                            {i > 0 && ', '}
                            <code className="slay-card__record">{id}</code>
                          </span>
                        ))}
                      </dd>
                    </div>
                    <div>
                      <dt>Audit hash</dt>
                      <dd>
                        <code title={card.auditHash}>{card.auditHash.slice(0, 16)}…</code>
                      </dd>
                    </div>
                  </dl>
                </article>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
