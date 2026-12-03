import { createCounterClock, type AuditEntry } from '@specforge/skeleton-core';
import {
  FindingsList,
  HauntScoreMeter,
  LatencyBadge,
  LedgerDrawer,
  PrivacyBanner,
  RuleRegistryList,
  parseEventJsonl,
  timedEvaluate,
  type ParseWarning,
  type TimedEvaluation,
} from '@specforge/skeleton-ui';
import { useCallback, useId, useRef, useState } from 'react';
import sample from './fixtures/sample.jsonl?raw';
import { discoverDomainRules } from './rules/registry';

const RULES = discoverDomainRules();

export function App() {
  const [text, setText] = useState('');
  const [warnings, setWarnings] = useState<readonly ParseWarning[]>([]);
  const [evaluation, setEvaluation] = useState<TimedEvaluation | null>(null);
  const [ledger, setLedger] = useState<readonly AuditEntry[]>([]);
  const clock = useRef(createCounterClock(1));
  const ledgerRef = useRef<readonly AuditEntry[]>([]);
  const textId = useId();
  const helpId = useId();

  const analyse = useCallback((source: string) => {
    const parsed = parseEventJsonl(source);
    const timed = timedEvaluate(parsed.records, RULES, clock.current, ledgerRef.current);
    ledgerRef.current = timed.result.ledger;
    setWarnings(parsed.warnings);
    setEvaluation(timed);
    setLedger(timed.result.ledger);
  }, []);

  const loadSample = () => {
    setText(sample);
    analyse(sample);
  };

  const result = evaluation?.result;

  return (
    <>
      <a className="sf-skip-link" href="#main">
        Skip to results
      </a>
      <div className="sf-shell">
        <header className="sf-header">
          <div>
            <h1>
              <span aria-hidden="true">__COOKIE_MONSTER_EMOJI__ </span>__COOKIE_APP_TITLE__
            </h1>
            <p>Explainable, LLM-free anomaly detection, scaffolded from the SpecForge skeleton.</p>
          </div>
          <LatencyBadge elapsedMs={evaluation?.elapsedMs ?? null} recordCount={result?.recordCount} />
        </header>

        <PrivacyBanner />

        <main id="main" tabIndex={-1} className="app-main">
          <div className="sf-grid">
            <section className="sf-panel" aria-labelledby="events-heading">
              <h2 id="events-heading" className="sf-panel__title">
                Events
              </h2>
              <div className="sf-field">
                <label htmlFor={textId}>JSONL events (one JSON object per line)</label>
                <p id={helpId} className="events__help sf-muted">
                  Each line needs <code>id</code>, <code>ts</code> and <code>type</code>; every other field is passed to the rules unchanged.
                </p>
                <textarea
                  id={textId}
                  className="sf-textarea events__text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  aria-describedby={helpId}
                  spellCheck={false}
                />
              </div>
              <div className="sf-actions">
                <button type="button" className="sf-button" onClick={loadSample}>
                  Load sample
                </button>
                <button type="button" className="sf-button sf-button--ghost" onClick={() => analyse(text)} disabled={text.trim() === ''}>
                  Analyse pasted events
                </button>
              </div>
              <p className="events__status" role="status">
                {warnings.length === 0 ? '' : `${warnings.length} ${warnings.length === 1 ? 'line was' : 'lines were'} skipped while parsing.`}
              </p>
            </section>
            <div className="app-side">
              <HauntScoreMeter score={result?.hauntScore ?? null} findingCount={result?.findings.length ?? 0} findingNoun="__COOKIE_MONSTER_CLASS__" />
              <RuleRegistryList rules={RULES} findings={result?.findings} />
            </div>
          </div>

          <FindingsList findings={result?.findings ?? []} auditHash={result?.auditEntry.hash ?? null} analysed={result !== undefined} />
          <LedgerDrawer ledger={ledger} />
        </main>

        <footer className="app-footer sf-muted">
          Powered by <code>@specforge/skeleton-core</code> · deterministic, zero-dependency, MIT licensed.
        </footer>
      </div>
    </>
  );
}
