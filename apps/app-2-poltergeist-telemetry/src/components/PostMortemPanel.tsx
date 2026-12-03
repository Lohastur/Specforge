import { copyText, downloadText } from '@specforge/skeleton-ui';
import { useState } from 'react';

export interface PostMortemPanelProps {
  /** Null until the first evaluation. */
  readonly markdown: string | null;
  readonly findingCount: number;
  readonly auditHash: string | null;
}

/** REQ-APP2-03: Markdown incident report with one-click copy and download (Blob URL, no network). */
export function PostMortemPanel({ markdown, findingCount, auditHash }: PostMortemPanelProps) {
  const [status, setStatus] = useState('');

  const copy = async () => {
    if (!markdown) return;
    setStatus((await copyText(markdown)) ? 'Post-mortem copied to the clipboard.' : 'Copy failed: your browser blocked clipboard access. Use Download instead.');
  };
  const download = () => {
    if (!markdown || !auditHash) return;
    downloadText(`post-mortem-${auditHash.slice(0, 12)}.md`, markdown, 'text/markdown');
    setStatus('Post-mortem downloaded.');
  };

  return (
    <section className="sf-panel postmortem" aria-labelledby="postmortem-heading">
      <div className="postmortem__header">
        <h2 id="postmortem-heading" className="sf-panel__title">
          Incident Post-Mortem
        </h2>
        <div className="sf-actions">
          <button type="button" className="sf-button" onClick={copy} disabled={!markdown}>
            Copy Markdown
          </button>
          <button type="button" className="sf-button sf-button--ghost" onClick={download} disabled={!markdown}>
            Download .md
          </button>
        </div>
      </div>
      <p className="postmortem__status" role="status">
        {status}
      </p>
      {markdown === null ? (
        <p className="sf-muted">Replay a stream to compile the incident report.</p>
      ) : (
        <>
          {findingCount === 0 && <p className="sf-ok">No anomalies so far. The report will fill in as events arrive.</p>}
          <pre className="postmortem__preview" tabIndex={0} aria-label="Post-mortem Markdown preview">
            {markdown}
          </pre>
        </>
      )}
    </section>
  );
}
