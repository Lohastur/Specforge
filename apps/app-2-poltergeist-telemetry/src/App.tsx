import { LedgerDrawer, PrivacyBanner, RuleRegistryList, SiteBackLink, TrustBar, type DataSource, type ParseWarning } from '@specforge/skeleton-ui';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EctoplasmEcg } from './components/EctoplasmEcg';
import { PostMortemPanel } from './components/PostMortemPanel';
import { SchemaBaselinePanel } from './components/SchemaBaselinePanel';
import { StreamConsole, type Speed } from './components/StreamConsole';
import { createTelemetryFixture } from './fixtures/seededFixture';
import { parseTelemetryJsonl } from './parsers/jsonlParser';
import { buildPostMortem } from './report/postMortem';
import { discoverDomainRules } from './rules/registry';
import { createPlayer, createReplay, windowAt, type ReplayState } from './stream/replay';
import { schemaBaselines } from './ui/schemaBaselines';

const RULES = discoverDomainRules();

export function App() {
  const replay = useRef(createReplay(RULES));
  const [state, setState] = useState<ReplayState>(replay.current.state);
  const [text, setText] = useState('');
  const [warnings, setWarnings] = useState<readonly ParseWarning[]>([]);
  const [speed, setSpeed] = useState<Speed>(15);
  const [playing, setPlaying] = useState(false);
  const [source, setSource] = useState<DataSource | null>(null);
  const autoLoaded = useRef(false);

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
    (input: string, autoplay: boolean, from: DataSource) => {
      pause();
      const parsed = parseTelemetryJsonl(input);
      setWarnings(parsed.warnings);
      setSource(from);
      setState(replay.current.load(parsed.records));
      if (autoplay && parsed.records.length > 0) play(speed);
    },
    [pause, play, speed],
  );

  const loadFixture = useCallback(() => {
    const fixture = createTelemetryFixture();
    setText(fixture);
    load(fixture, true, 'seeded');
  }, [load]);

  // Results on first paint (spec 06 REQ-UX-01): load the seeded stream and evaluate it once, without
  // autoplay, so its audit entry is #0 in every fresh tab (the same hash the MCP server returns).
  useEffect(() => {
    if (autoLoaded.current) return;
    autoLoaded.current = true;
    const fixture = createTelemetryFixture();
    setText(fixture);
    load(fixture, false, 'seeded');
    setState(replay.current.toEnd());
  }, [load]);

  const changeSpeed = (next: Speed) => {
    setSpeed(next);
    if (player.playing) play(next);
  };

  const result = state.result;
  const evaluated = useMemo(() => windowAt(state.events, state.cursor), [state.events, state.cursor]);
  const baselines = useMemo(() => schemaBaselines(evaluated, result?.findings ?? []), [evaluated, result]);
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
            <SiteBackLink />
            <h1>
              <span aria-hidden="true">👻 </span>Poltergeist Telemetry
            </h1>
            <p>Explainable, LLM-free detection of retry storms, heartbeat flatlines and schema drift in webhook and event streams.</p>
          </div>
        </header>

        <TrustBar elapsedMs={state.elapsedMs} result={result} records={evaluated} rules={RULES} source={result ? source : null} />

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
              onLoadText={() => load(text, false, 'user')}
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
              <EctoplasmEcg
                history={state.history}
                score={result?.hauntScore ?? null}
                findingCount={result?.findings.length ?? 0}
                totalWeight={result?.totalWeight ?? null}
                playing={playing}
              />
              <RuleRegistryList rules={RULES} findings={result?.findings} />
            </div>
          </div>

          <SchemaBaselinePanel views={baselines} />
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
