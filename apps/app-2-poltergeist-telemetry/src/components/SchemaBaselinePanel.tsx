import { BASELINE_SIZE } from '../rules/rule-schema-drift';
import type { SchemaBaselineView } from '../ui/schemaBaselines';

export interface SchemaBaselinePanelProps {
  readonly views: readonly SchemaBaselineView[];
}

/** What rule-schema-drift learned from the first 5 healthy events of each schema (spec 06 REQ-APP2-04). */
export function SchemaBaselinePanel({ views }: SchemaBaselinePanelProps) {
  return (
    <section className="sf-panel baseline" aria-labelledby="baseline-heading">
      <h2 id="baseline-heading" className="sf-panel__title">
        Schema baselines
      </h2>
      <p className="baseline__help sf-muted">
        Learned from the first {BASELINE_SIZE} healthy events of each payload schema, with no configuration. Later healthy events that drop a key or change
        its type are drift.
      </p>
      {views.length === 0 ? (
        <p className="sf-muted">No payload events received yet.</p>
      ) : (
        <div className="baseline__grid">
          {views.map((view) => {
            const drifted = view.keys.filter((k) => k.drift).length;
            return (
              <article key={view.schema} className="baseline__schema" aria-labelledby={`baseline-${view.schema}`}>
                <h3 id={`baseline-${view.schema}`} className="baseline__name">
                  <code>{view.schema}</code>{' '}
                  {view.calibrated ? (
                    <span className={drifted > 0 ? 'sf-alert' : 'sf-ok'}>
                      {drifted > 0 ? `${drifted} drifted ${drifted === 1 ? 'key' : 'keys'}` : 'no drift'}
                    </span>
                  ) : (
                    <span className="sf-muted">
                      Calibrating ({view.healthySeen}/{BASELINE_SIZE})
                    </span>
                  )}
                </h3>
                {view.calibrated && (
                  <>
                    <p className="baseline__meta sf-muted">
                      Baseline events: <code>{view.baselineEventIds.join(', ')}</code> · {view.healthySeen} healthy events seen
                    </p>
                    <table className="sf-table">
                      <caption className="sf-sr-only">Baseline keys of {view.schema}</caption>
                      <thead>
                        <tr>
                          <th scope="col">Key</th>
                          <th scope="col">Expected type</th>
                          <th scope="col">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {view.keys.map((k) => (
                          <tr key={k.key} className={k.drift ? 'baseline__row--drift' : undefined}>
                            <td>
                              <code>{k.key}</code>
                            </td>
                            <td>{k.type}</td>
                            <td>
                              {k.drift ? (
                                <span className="sf-alert" title={k.drift.explanation}>
                                  ✗ {k.drift.observedTypes.join(', ')} in {k.drift.driftedEvents} {k.drift.driftedEvents === 1 ? 'event' : 'events'}
                                </span>
                              ) : (
                                <span className="sf-ok">✓ stable</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
