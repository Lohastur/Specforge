import { createCounterClock, type AuditEntry } from '@specforge/skeleton-core';
import { LatencyBadge, LedgerDrawer, PrivacyBanner, RuleRegistryList, timedEvaluate, type TimedEvaluation } from '@specforge/skeleton-ui';
import { useCallback, useMemo, useRef, useState } from 'react';
import { BloodSplatterGauge } from './components/BloodSplatterGauge';
import { CsvDropzone } from './components/CsvDropzone';
import { SlayCardList } from './components/SlayCardList';
import { createSpendFixture } from './fixtures/seededFixture';
import type { SpendInput, SpendParseResult } from './parsers/parseSpendInput';
import { discoverDomainRules } from './rules/registry';
import { toSlayCards } from './ui/slayCards';
import { parseInWorker } from './workers/parseClient';

const RULES = discoverDomainRules();

export function App() {
  const [bankCsv, setBankCsv] = useState('');
  const [usageText, setUsageText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<SpendParseResult | null>(null);
  const [evaluation, setEvaluation] = useState<TimedEvaluation | null>(null);
  const [ledger, setLedger] = useState<readonly AuditEntry[]>([]);

  // One logical tick per evaluation, so re-running the same data in a fresh tab reproduces the same hashes.
  const clock = useRef(createCounterClock(1));
  const ledgerRef = useRef<readonly AuditEntry[]>([]);

  const analyse = useCallback(async (input: SpendInput) => {
    setBusy(true);
    setError(null);
    try {
      const result = await parseInWorker(input);
      const timed = timedEvaluate(result.records, RULES, clock.current, ledgerRef.current);
      ledgerRef.current = timed.result.ledger;
      setParsed(result);
      setEvaluation(timed);
      setLedger(timed.result.ledger);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const loadFixture = useCallback(() => {
    const fixture = createSpendFixture();
    setBankCsv(fixture.bankCsv);
    setUsageText(fixture.usageCsv);
    void analyse({ bankCsv: fixture.bankCsv, usageText: fixture.usageCsv });
  }, [analyse]);

  const clear = useCallback(() => {
    setBankCsv('');
    setUsageText('');
    setParsed(null);
    setEvaluation(null);
    setError(null);
  }, []);

  const result = evaluation?.result;
  const cards = useMemo(() => (result ? toSlayCards(result.findings, result.auditEntry.hash) : []), [result]);

  return (
    <>
      <a className="sf-skip-link" href="#main">
        Skip to results
      </a>
      <div className="sf-shell">
        <header className="sf-header">
          <div>
            <h1>
              <span aria-hidden="true">🧛 </span>Vampire Spend Slayer
            </h1>
            <p>Explainable, LLM-free forensics for fee creep, duplicate charges and zombie subscriptions.</p>
          </div>
          <LatencyBadge elapsedMs={evaluation?.elapsedMs ?? null} recordCount={result?.recordCount} />
        </header>

        <PrivacyBanner detail="Statements are parsed in a Web Worker and scored on this device. Nothing is uploaded." />

        <main id="main" tabIndex={-1} className="app-main">
          {error && (
            <p className="sf-panel sf-alert" role="alert">
              Could not analyse the files: {error}
            </p>
          )}

          <div className="sf-grid">
            <CsvDropzone
              bankCsv={bankCsv}
              usageText={usageText}
              busy={busy}
              bankWarnings={parsed?.bankWarnings ?? []}
              usageWarnings={parsed?.usageWarnings ?? []}
              onBankChange={setBankCsv}
              onUsageChange={setUsageText}
              onAnalyse={() => void analyse({ bankCsv, usageText })}
              onLoadFixture={loadFixture}
              onClear={clear}
            />
            <div className="app-side">
              <BloodSplatterGauge score={result?.hauntScore ?? null} findingCount={result?.findings.length ?? 0} />
              <RuleRegistryList rules={RULES} findings={result?.findings} />
            </div>
          </div>

          <SlayCardList cards={cards} analysed={result !== undefined} />
          <LedgerDrawer ledger={ledger} />
        </main>

        <footer className="app-footer sf-muted">
          Powered by <code>@specforge/skeleton-core</code> · deterministic, zero-dependency, MIT licensed.
        </footer>
      </div>
    </>
  );
}
