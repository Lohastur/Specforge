import { verifyLedgerChain, type AuditEntry } from '@specforge/skeleton-core';
import { useMemo } from 'react';

export interface LedgerDrawerProps {
  readonly ledger: readonly AuditEntry[];
  /** Only the most recent entries are listed; verification always covers the full chain. */
  readonly maxVisible?: number | undefined;
}

function short(hash: string): string {
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`;
}

/** Inspectable SHA-256 audit chain. Uses <details> so it is keyboard-operable with no extra script. */
export function LedgerDrawer({ ledger, maxVisible = 20 }: LedgerDrawerProps) {
  const valid = useMemo(() => verifyLedgerChain(ledger), [ledger]);
  const visible = ledger.slice(-maxVisible).reverse();

  return (
    <details className="sf-ledger">
      <summary>
        Audit ledger · {ledger.length} {ledger.length === 1 ? 'entry' : 'entries'} ·{' '}
        <span className={valid ? 'sf-ok' : 'sf-alert'}>{valid ? 'chain verified ✓' : 'chain BROKEN ✗'}</span>
      </summary>
      {ledger.length === 0 ? (
        <p className="sf-muted">No evaluations yet.</p>
      ) : (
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
              {visible.map((entry) => (
                <tr key={entry.index}>
                  <td>{entry.index}</td>
                  <td>{entry.logicalTime}</td>
                  <td>{entry.recordCount}</td>
                  <td>{entry.findingCount}</td>
                  <td>{entry.hauntScore}</td>
                  <td>
                    <code title={entry.prevHash}>{short(entry.prevHash)}</code>
                  </td>
                  <td>
                    <code title={entry.hash}>{short(entry.hash)}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
