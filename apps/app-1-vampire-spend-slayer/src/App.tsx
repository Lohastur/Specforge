import { createCounterClock, type AuditEntry } from '@specforge/skeleton-core';
import {
  LedgerDrawer,
  PrivacyBanner,
  RuleRegistryList,
  SiteBackLink,
  TrustBar,
  timedEvaluate,
  type DataSource,
  type TimedEvaluation,
} from '@specforge/skeleton-ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BloodSplatterGauge } from './components/BloodSplatterGauge';
import { CsvDropzone } from './components/CsvDropzone';
import { DrainSummary } from './components/DrainSummary';
import { SlayCardList } from './components/SlayCardList';
import { createSpendFixture } from './fixtures/seededFixture';
import type { SpendInput, SpendParseResult } from './parsers/parseSpendInput';
import { discoverDomainRules } from './rules/registry';
import { drainBreakdown } from './ui/drain';
import { toSlayCards } from './ui/slayCards';
import { parseInWorker } from './workers/parseClient';

const RULES = discoverDomainRules();
const FIXTURE = createSpendFixture();

export function App() {
  const [bankCsv, setBankCsv] = useState('');
  const [usageText, setUsageText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<SpendParseResult | null>(null);
  const [evaluation, setEvaluation] = useState<TimedEvaluation | null>(null);
  const [ledger, setLedger] = useState<readonly AuditEntry[]>([]);
  const [source, setSource] = useState<DataSource | null>(null);
  const [useTelemetry, setUseTelemetry] = useState(true);

  // One logical tick per evaluation, so re-running the same data in a fresh tab reproduces the same hashes.
  const clock = useRef(createCounterClock(1));
  const ledgerRef = useRef<readonly AuditEntry[]>([]);
  const autoLoaded = useRef(false);

  const analyse = useCallback(async (input: SpendInput, from: DataSource) => {
    setBusy(true);
    setError(null);
    try {
      const result = await parseInWorker(input);
      const timed = timedEvaluate(result.records, RULES, clock.current, ledgerRef.current);
      ledgerRef.current = timed.result.ledger;
      setParsed(result);
      setEvaluation(timed);
      setLedger(timed.result.ledger);
      setSource(from);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, []);

  const loadFixture = useCallback(() => {
    setBankCsv(FIXTURE.bankCsv);
    setUsageText(FIXTURE.usageCsv);
    void analyse({ bankCsv: FIXTURE.bankCsv, usageText: useTelemetry ? FIXTURE.usageCsv : '' }, 'seeded');
  }, [analyse, useTelemetry]);

  // spec 06 REQ-APP1-07: with the toggle off the usage input never reaches the parser.
  const analyseInputs = useCallback(() => {
    const usage = useTelemetry ? usageText : '';
    const seeded = bankCsv === FIXTURE.bankCsv && (usage === '' || usage === FIXTURE.usageCsv);
    void analyse({ bankCsv, usageText: usage }, seeded ? 'seeded' : 'user');
  }, [analyse, bankCsv, usageText, useTelemetry]);

  // Results on first paint (spec 06 REQ-UX-01): the seeded fixture is entry #0 of the ledger in every fresh tab.
  useEffect(() => {
    if (autoLoaded.current) return;
    autoLoaded.current = true;
    loadFixture();
  }, [loadFixture]);

  const clear = useCallback(() => {
    setBankCsv('');
    setUsageText('');
    setParsed(null);
    setEvaluation(null);
    setError(null);
    setSource(null);
  }, []);

  const result = evaluation?.result;
  const cards = useMemo(() => (result ? toSlayCards(result.findings, result.auditEntry.hash) : []), [result]);
  const breakdown = useMemo(() => (cards.length > 0 ? drainBreakdown(cards) : null), [cards]);

  return (
    <>
      <a className="sf-skip-link" href="#main">
        Skip to results
      </a>
      <div className="sf-shell">
        <header className="sf-header">
          <div>
            <SiteBackLink />
            <h1>
              <span aria-hidden="true">🧛 </span>Vampire Spend Slayer
            </h1>
            <p>Explainable, LLM-free forensics for fee creep, duplicate charges and zombie subscriptions.</p>
          </div>
        </header>

        <TrustBar
          elapsedMs={evaluation?.elapsedMs ?? null}
          result={result ?? null}
          records={parsed?.records ?? []}
          rules={RULES}
          source={result ? source : null}
        />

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
              onAnalyse={analyseInputs}
              useTelemetry={useTelemetry}
              onUseTelemetryChange={setUseTelemetry}
              analysedWithoutTelemetry={parsed !== null && parsed.bankCount > 0 && parsed.usageCount === 0}
              onLoadFixture={loadFixture}
              onClear={clear}
            />
            <div className="app-side">
              <BloodSplatterGauge score={result?.hauntScore ?? null} findingCount={result?.findings.length ?? 0} totalWeight={result?.totalWeight ?? null} />
              <DrainSummary breakdown={breakdown} />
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
