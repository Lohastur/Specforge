import { inspectLedgerChain, type AuditEntry, type LedgerBreakReason } from '@specforge/skeleton-core';
import { useMemo, useState } from 'react';
import { shortHash, tamperedCopy, type TamperedLedger } from './verification';

export interface LedgerDrawerProps {
  readonly ledger: readonly AuditEntry[];
  /** Only the most recent entries are listed; verification always covers the full chain. */
  readonly maxVisible?: number | undefined;
}

const REASON_TEXT: Readonly<Record<LedgerBreakReason, string>> = {
  hash: 'hash mismatch',
  prevHash: 'link to the previous entry broken',
  index: 'entry out of position',
};

/**
 * Inspectable SHA-256 audit chain. Uses <details> so it is keyboard-operable with no extra script.
 * "Simulate tamper" edits a copy (spec 06 REQ-VER-02); the real ledger is never modified.
 */
export function LedgerDrawer({ ledger, maxVisible = 20 }: LedgerDrawerProps) {
  const [tamper, setTamper] = useState<{ readonly base: readonly AuditEntry[]; readonly value: TamperedLedger } | null>(null);
  const [restored, setRestored] = useState(false);

  // A simulation belongs to the ledger it was made from; a new evaluation ends it.
  const active = tamper !== null && tamper.base === ledger ? tamper.value : null;
  const shown = active ? active.ledger : ledger;
  const inspection = useMemo(() => (active ? active.inspection : inspectLedgerChain(ledger)), [active, ledger]);
  const visible = shown.slice(-maxVisible).reverse();
  // The oldest entry still listed, so the edited row is visible.
  const target = Math.max(0, ledger.length - maxVisible);

  const toggle = () => {
    if (active) {
      setTamper(null);
      setRestored(true);
    } else if (ledger.length > 0) {
      setTamper({ base: ledger, value: tamperedCopy(ledger, target) });
      setRestored(false);
    }
  };

  const status = inspection.valid ? (
    <span className="sf-ok">chain verified ✓</span>
  ) : (
    <span className="sf-alert">
      chain BROKEN at entry #{inspection.firstInvalidIndex} ✗{active ? ' (simulated)' : ''}
    </span>
  );

  return (
    <details className="sf-ledger">
      <summary>
        Audit ledger · {ledger.length} {ledger.length === 1 ? 'entry' : 'entries'} · {status}
      </summary>
      {ledger.length === 0 ? (
        <p className="sf-muted">No evaluations yet.</p>
      ) : (
        <>
          <div className="sf-ledger__tamper">
            <button type="button" className="sf-button sf-button--ghost" onClick={toggle} aria-pressed={active !== null}>
              {active ? 'Restore real chain' : 'Simulate tamper'}
            </button>
            <p className="sf-ledger__tamper-status" role="status" aria-atomic="true">
              {active ? (
                <>
                  <strong className="sf-alert">
                    Chain broken at entry #{active.inspection.firstInvalidIndex}: {REASON_TEXT[active.inspection.reason ?? 'hash']}.
                  </strong>{' '}
                  On a copy, entry #{active.index} had its Haunt Score changed from {active.before} to {active.after} without recomputing its hash. The
                  real ledger is untouched.
                </>
              ) : restored ? (
                <span className="sf-ok">Restored: the real chain verifies ✓</span>
              ) : (
                <span className="sf-muted">Edits one score on a copy of the ledger to show that the SHA-256 chain catches it.</span>
              )}
            </p>
          </div>
          <div className="sf-table-wrap" tabIndex={0} role="region" aria-label="Audit ledger entries">
            <table className="sf-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Logical time</th>
                  <th scope="col">Records</th>
                  <th scope="col">Findings</th>
                  <th scope="col">Score</th>
                  <th scope="col">Prev hash</th>
                  <th scope="col">Hash</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((entry) => {
                  const edited = active !== null && entry.index === active.index;
                  return (
                    <tr key={entry.index} className={edited ? 'sf-ledger__row--edited' : undefined}>
                      <td>{entry.index}</td>
                      <td>{entry.logicalTime}</td>
                      <td>{entry.recordCount}</td>
                      <td>{entry.findingCount}</td>
                      <td>
                        {edited ? (
                          <>
                            <span className="sf-alert">{entry.hauntScore}</span> <span className="sf-muted">(was {active.before})</span>
                          </>
                        ) : (
                          entry.hauntScore
                        )}
                      </td>
                      <td>
                        <code title={entry.prevHash}>{shortHash(entry.prevHash)}</code>
                      </td>
                      <td>
                        <code title={entry.hash}>{shortHash(entry.hash)}</code>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </details>
  );
}
