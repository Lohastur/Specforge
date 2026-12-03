import type { AnomalyFinding } from '@specforge/skeleton-core';

export interface FindingsListProps {
  readonly findings: readonly AnomalyFinding[];
  readonly auditHash: string | null;
  /** False before the first evaluation. */
  readonly analysed: boolean;
}

/** Generic, explainable findings list: rule, monster, weight, plain-English explanation, evidence ids and audit hash. */
export function FindingsList({ findings, auditHash, analysed }: FindingsListProps) {
  return (
    <section className="sf-panel" aria-labelledby="sf-findings-heading">
      <h2 id="sf-findings-heading" className="sf-panel__title">
        Findings ({findings.length})
      </h2>
      {!analysed ? (
        <p className="sf-muted">Load the sample or paste events to start hunting.</p>
      ) : findings.length === 0 ? (
        <p className="sf-ok">Nothing spooky found.</p>
      ) : (
        <ol className="sf-findings">
          {findings.map((f, i) => (
            <li key={`${f.ruleId}:${f.recordIds.join('+')}:${i}`}>
              <article className="sf-finding" aria-labelledby={`sf-finding-${i}`}>
                <header className="sf-finding__header">
                  <h3 id={`sf-finding-${i}`} className="sf-finding__title">
                    <code>{f.ruleId}</code>
                  </h3>
                  <span className="sf-chip">{f.monsterClass}</span>
                  <span className="sf-finding__weight">weight {f.severityWeight}</span>
                </header>
                <p className="sf-finding__explanation">{f.explanation}</p>
                <p className="sf-finding__meta sf-muted">
                  Records:{' '}
                  {f.recordIds.map((id, j) => (
                    <span key={`${id}-${j}`}>
                      {j > 0 && ', '}
                      <code>{id}</code>
                    </span>
                  ))}
                  {auditHash && (
                    <>
                      {' '}
                      · audit <code title={auditHash}>{auditHash.slice(0, 16)}…</code>
                    </>
                  )}
                </p>
              </article>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
