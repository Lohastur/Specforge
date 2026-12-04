import { readFileAsText } from '@specforge/skeleton-ui';
import { useId, type ChangeEvent } from 'react';
import type { ParseWarning } from '../parsers/csvParser';

export interface CsvDropzoneProps {
  readonly bankCsv: string;
  readonly usageText: string;
  readonly busy: boolean;
  readonly bankWarnings: readonly ParseWarning[];
  readonly usageWarnings: readonly ParseWarning[];
  /** Whether the usage input is sent to the parser (spec 06 REQ-APP1-07). */
  readonly useTelemetry: boolean;
  readonly onUseTelemetryChange: (use: boolean) => void;
  /** True when the last analysis had no usage records, so the zombie rule had nothing to check. */
  readonly analysedWithoutTelemetry: boolean;
  readonly onBankChange: (text: string) => void;
  readonly onUsageChange: (text: string) => void;
  readonly onAnalyse: () => void;
  readonly onLoadFixture: () => void;
  readonly onClear: () => void;
}

const MAX_LISTED_WARNINGS = 20;

function WarningList({ label, warnings }: { label: string; warnings: readonly ParseWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <details className="dropzone__warnings">
      <summary>
        {label}: {warnings.length} {warnings.length === 1 ? 'row' : 'rows'} skipped
      </summary>
      <ul>
        {warnings.slice(0, MAX_LISTED_WARNINGS).map((w, i) => (
          <li key={i}>
            {w.line > 0 ? `Line ${w.line}: ` : ''}
            {w.message}
          </li>
        ))}
        {warnings.length > MAX_LISTED_WARNINGS && <li>…and {warnings.length - MAX_LISTED_WARNINGS} more</li>}
      </ul>
    </details>
  );
}

/** Batch CSV input: file pickers, paste areas and the one-click seeded fixture. Files never leave the browser. */
export function CsvDropzone(props: CsvDropzoneProps) {
  const bankId = useId();
  const usageId = useId();
  const bankHelpId = useId();
  const usageHelpId = useId();
  const toggleHelpId = useId();
  const warningCount = props.bankWarnings.length + props.usageWarnings.length;

  const readInto = (setter: (text: string) => void) => async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) setter(await readFileAsText(file));
    event.target.value = '';
  };

  return (
    <section className="sf-panel dropzone" aria-labelledby="dropzone-heading">
      <h2 id="dropzone-heading" className="sf-panel__title">
        Statements
      </h2>

      <div className="sf-field">
        <label htmlFor={bankId}>Bank / card statement CSV</label>
        <p id={bankHelpId} className="dropzone__help sf-muted">
          Columns: date, vendor (or merchant), amount. Optional: id, description, plan_upgrade.
        </p>
        <textarea
          id={bankId}
          className="sf-textarea"
          value={props.bankCsv}
          onChange={(e) => props.onBankChange(e.target.value)}
          aria-describedby={bankHelpId}
          spellCheck={false}
          placeholder={'id,date,vendor,amount\nTX-1,2026-10-01,Netflix,17.99'}
        />
        <input className="dropzone__file" type="file" accept=".csv,text/csv" aria-label="Choose a bank statement CSV file" onChange={readInto(props.onBankChange)} />
      </div>

      <div className="sf-field">
        <label className="dropzone__toggle">
          <input type="checkbox" checked={props.useTelemetry} onChange={(e) => props.onUseTelemetryChange(e.target.checked)} aria-describedby={toggleHelpId} />
          Use seat/usage telemetry
        </label>
        <p id={toggleHelpId} className="dropzone__help sf-muted">
          {props.useTelemetry
            ? 'Zombie detection cross-checks charges against this usage data.'
            : 'Ignored: without usage data the zombie rule reports nothing instead of guessing. Click Hunt vampires to re-run.'}
        </p>
        <label htmlFor={usageId}>Seat / usage telemetry (optional)</label>
        <p id={usageHelpId} className="dropzone__help sf-muted">
          CSV, JSON or JSONL with vendor, active_seats, days_since_last_login. Needed for zombie detection.
        </p>
        <textarea
          id={usageId}
          className="sf-textarea"
          value={props.usageText}
          onChange={(e) => props.onUsageChange(e.target.value)}
          aria-describedby={usageHelpId}
          spellCheck={false}
          placeholder={'vendor,active_seats,days_since_last_login\nZoom,0,12'}
        />
        <input
          className="dropzone__file"
          type="file"
          accept=".csv,.json,.jsonl,text/csv,application/json"
          aria-label="Choose a usage telemetry file"
          onChange={readInto(props.onUsageChange)}
        />
      </div>

      <div className="sf-actions">
        <button type="button" className="sf-button" onClick={props.onLoadFixture} disabled={props.busy}>
          Load seeded fixture
        </button>
        <button type="button" className="sf-button sf-button--ghost" onClick={props.onAnalyse} disabled={props.busy || props.bankCsv.trim() === ''}>
          {props.busy ? 'Parsing…' : 'Hunt vampires'}
        </button>
        <button type="button" className="sf-button sf-button--ghost" onClick={props.onClear} disabled={props.busy}>
          Clear
        </button>
      </div>

      <p className="dropzone__status" role="status">
        {warningCount === 0 ? '' : `${warningCount} ${warningCount === 1 ? 'row was' : 'rows were'} skipped while parsing. `}
        {props.analysedWithoutTelemetry ? 'Analysed without usage telemetry: 0 zombie findings by design, no false positives.' : ''}
      </p>
      <WarningList label="Statement" warnings={props.bankWarnings} />
      <WarningList label="Telemetry" warnings={props.usageWarnings} />
    </section>
  );
}
