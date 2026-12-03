import { LatencyBadge, LedgerDrawer, PrivacyBanner, RuleRegistryList, type ParseWarning } from '@specforge/skeleton-ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EctoplasmEcg } from './components/EctoplasmEcg';
import { PostMortemPanel } from './components/PostMortemPanel';
import { StreamConsole, type Speed } from './components/StreamConsole';
import { createTelemetryFixture } from './fixtures/seededFixture';
import { parseTelemetryJsonl } from './parsers/jsonlParser';
import { buildPostMortem } from './report/postMortem';
import { discoverDomainRules } from './rules/registry';
import { createPlayer, createReplay, type ReplayState } from './stream/replay';

const RULES = discoverDomainRules();

export function App() {
  const replay = useRef(createReplay(RULES));
  const [state, setState] = useState<ReplayState>(replay.current.state);
  const [text, setText] = useState('');
  const [warnings, setWarnings] = useState<readonly ParseWarning[]>([]);
  const [speed, setSpeed] = useState<Speed>(15);
  const [playing, setPlaying] = useState(false);

  const player = useMemo(
    () =>
      createPlayer(
        replay.current,
        { setInterval: (fn, ms) => window.setInterval(fn, ms), clearInterval: (h) => window.clearInterval(h as number) },
        (next) => {
          setState(next);
          if (next.cursor >= next.events.length) setPlaying(false);
        },
      ),
    [],
  );
  useEffect(() => () => player.pause(), [player]);

  const play = useCallback(
    (eventsPerSecond: number) => {
      player.play(eventsPerSecond);
      setPlaying(player.playing);
    },
    [player],
  );
  const pause = useCallback(() => {
    player.pause();
    setPlaying(false);
  }, [player]);

  const load = useCallback(
    (source: string, autoplay: boolean) => {
      pause();
      const parsed = parseTelemetryJsonl(source);
      setWarnings(parsed.warnings);
      setState(replay.current.load(parsed.records));
      if (autoplay && parsed.records.length > 0) play(speed);
    },
    [pause, play, speed],
  );

  const loadFixture = useCallback(() => {
    const fixture = createTelemetryFixture();
    setText(fixture);
    load(fixture, true);
  }, [load]);

  const changeSpeed = (next: Speed) => {
    setSpeed(next);
    if (player.playing) play(next);
  };

  const result = state.result;
  const markdown = useMemo(
    () => (result ? buildPostMortem({ result, ledger: state.ledger, eventsReceived: state.cursor, eventsTotal: state.events.length }) : null),
    [result, state.ledger, state.cursor, state.events.length],
  );

  return (
    <>
      <a className="sf-skip-link" href="#main">
        Skip to results
      </a>
      <div className="sf-shell">
        <header className="sf-header">
          <div>
            <h1>
              <span aria-hidden="true">👻 </span>Poltergeist Telemetry
            </h1>
            <p>Explainable, LLM-free detection of retry storms, heartbeat flatlines and schema drift in webhook and event streams.</p>
          </div>
          <LatencyBadge elapsedMs={state.elapsedMs} recordCount={result?.recordCount} />
        </header>

        <PrivacyBanner detail="Event logs are replayed and scored on this device. Nothing is uploaded." />

        <main id="main" tabIndex={-1} className="app-main">
          <div className="sf-grid">
            <StreamConsole
              text={text}
              onTextChange={setText}
              warnings={warnings}
              cursor={state.cursor}
              total={state.events.length}
              playing={playing}
              speed={speed}
              onSpeedChange={changeSpeed}
              onLoadFixture={loadFixture}
              onLoadText={() => load(text, false)}
              onPlay={() => play(speed)}
              onPause={pause}
              onStep={() => setState(replay.current.step(1))}
              onToEnd={() => {
                pause();
                setState(replay.current.toEnd());
              }}
              onRewind={() => {
                pause();
                setState(replay.current.rewind());
              }}
            />
            <div className="app-side">
              <EctoplasmEcg history={state.history} score={result?.hauntScore ?? null} findingCount={result?.findings.length ?? 0} playing={playing} />
              <RuleRegistryList rules={RULES} findings={result?.findings} />
            </div>
          </div>

          <PostMortemPanel markdown={markdown} findingCount={result?.findings.length ?? 0} auditHash={result?.auditEntry.hash ?? null} />
          <LedgerDrawer ledger={state.ledger} />
        </main>

        <footer className="app-footer sf-muted">
          Powered by <code>@specforge/skeleton-core</code> · deterministic, zero-dependency, MIT licensed.
        </footer>
      </div>
    </>
  );
}
