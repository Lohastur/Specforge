import { readFileAsText, type ParseWarning } from '@specforge/skeleton-ui';
import { useId, type ChangeEvent } from 'react';

export const SPEEDS = [2, 5, 15, 60] as const;
export type Speed = (typeof SPEEDS)[number];

export interface StreamConsoleProps {
  readonly text: string;
  readonly onTextChange: (text: string) => void;
  readonly warnings: readonly ParseWarning[];
  readonly cursor: number;
  readonly total: number;
  readonly playing: boolean;
  readonly speed: Speed;
  readonly onSpeedChange: (speed: Speed) => void;
  readonly onLoadFixture: () => void;
  readonly onLoadText: () => void;
  readonly onPlay: () => void;
  readonly onPause: () => void;
  readonly onStep: () => void;
  readonly onToEnd: () => void;
  readonly onRewind: () => void;
}

const MAX_LISTED_WARNINGS = 20;

/** JSONL input plus replay transport controls. All native controls, fully keyboard-operable. */
export function StreamConsole(props: StreamConsoleProps) {
  const textId = useId();
  const helpId = useId();
  const speedId = useId();
  const loaded = props.total > 0;
  const atEnd = loaded && props.cursor >= props.total;

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) props.onTextChange(await readFileAsText(file));
    event.target.value = '';
  };

  return (
    <section className="sf-panel console" aria-labelledby="console-heading">
      <h2 id="console-heading" className="sf-panel__title">
        Event stream
      </h2>

      <div className="sf-field">
        <label htmlFor={textId}>JSONL events (one JSON object per line)</label>
        <p id={helpId} className="console__help sf-muted">
          Types: <code>webhook</code> (endpoint, statusCode/status), <code>heartbeat</code> (serviceId, expectedIntervalMs),{' '}
          <code>payload_event</code> (schema, status, data). Each needs <code>id</code> and <code>ts</code>.
        </p>
        <textarea
          id={textId}
          className="sf-textarea console__text"
          value={props.text}
          onChange={(e) => props.onTextChange(e.target.value)}
          aria-describedby={helpId}
          spellCheck={false}
          placeholder={'{"id":"e1","ts":"2026-10-31T23:00:00Z","type":"heartbeat","serviceId":"billing-worker"}'}
        />
        <input className="console__file" type="file" accept=".jsonl,.ndjson,.json,.txt,application/x-ndjson" aria-label="Choose a JSONL file" onChange={onFile} />
      </div>

      <div className="sf-actions">
        <button type="button" className="sf-button" onClick={props.onLoadFixture}>
          Load seeded stream
        </button>
        <button type="button" className="sf-button sf-button--ghost" onClick={props.onLoadText} disabled={props.text.trim() === ''}>
          Load pasted events
        </button>
      </div>

      <div className="console__transport" role="group" aria-label="Replay controls">
        {props.playing ? (
          <button type="button" className="sf-button" onClick={props.onPause}>
            ❚❚ Pause
          </button>
        ) : (
          <button type="button" className="sf-button" onClick={props.onPlay} disabled={!loaded || atEnd}>
            ▶ Play
          </button>
        )}
        <button type="button" className="sf-button sf-button--ghost" onClick={props.onStep} disabled={!loaded || atEnd || props.playing}>
          Step +1
        </button>
        <button type="button" className="sf-button sf-button--ghost" onClick={props.onToEnd} disabled={!loaded || atEnd}>
          Skip to end
        </button>
        <button type="button" className="sf-button sf-button--ghost" onClick={props.onRewind} disabled={!loaded || props.cursor === 0}>
          ↺ Replay
        </button>
        <span className="console__speed">
          <label htmlFor={speedId}>Speed</label>
          <select id={speedId} className="sf-select" value={props.speed} onChange={(e) => props.onSpeedChange(Number(e.target.value) as Speed)}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s} events/s
              </option>
            ))}
          </select>
        </span>
      </div>

      <div className="console__progress">
        <progress max={Math.max(1, props.total)} value={props.cursor} aria-label="Events received" />
        <span className="sf-mono">
          {props.cursor} / {props.total} events
        </span>
      </div>

      <p className="console__status" role="status">
        {props.warnings.length === 0 ? '' : `${props.warnings.length} ${props.warnings.length === 1 ? 'line was' : 'lines were'} skipped while parsing.`}
      </p>
      {props.warnings.length > 0 && (
        <details className="console__warnings">
          <summary>Show skipped lines</summary>
          <ul>
            {props.warnings.slice(0, MAX_LISTED_WARNINGS).map((w, i) => (
              <li key={i}>
                {w.line > 0 ? `Line ${w.line}: ` : ''}
                {w.message}
              </li>
            ))}
            {props.warnings.length > MAX_LISTED_WARNINGS && <li>…and {props.warnings.length - MAX_LISTED_WARNINGS} more</li>}
          </ul>
        </details>
      )}
    </section>
  );
}
