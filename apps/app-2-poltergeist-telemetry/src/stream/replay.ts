import { compareStrings, createCounterClock, type AnomalyRule, type AuditEntry, type EvaluationResult, type LogicalClock, type NormalizedRecord } from '@specforge/skeleton-core';
import { timedEvaluate } from '@specforge/skeleton-ui';

/** The sliding window: the replay evaluates at most this many of the most recent events. */
export const WINDOW_LIMIT = 500;

export interface ScorePoint {
  /** Number of events received when this score was computed. */
  readonly cursor: number;
  readonly hauntScore: number;
  readonly findingCount: number;
  /** Timestamp of the newest event in the window. */
  readonly at: number;
  /** Findings per rule id at this point, for the ECG's rule markers (spec 06 REQ-APP2-05). */
  readonly ruleCounts?: Readonly<Record<string, number>>;
}

/** Findings per rule id, with keys in sorted order so the object is canonical. */
export function countByRule(findings: readonly { readonly ruleId: string }[]): Readonly<Record<string, number>> {
  const counts = new Map<string, number>();
  for (const f of findings) counts.set(f.ruleId, (counts.get(f.ruleId) ?? 0) + 1);
  return Object.fromEntries([...counts].sort(([a], [b]) => compareStrings(a, b)));
}

export interface ReplayState {
  /** All events in stream (arrival) order. */
  readonly events: readonly NormalizedRecord[];
  /** How many events have been received so far. */
  readonly cursor: number;
  readonly result: EvaluationResult | null;
  readonly elapsedMs: number | null;
  readonly ledger: readonly AuditEntry[];
  readonly history: readonly ScorePoint[];
}

export const emptyReplay: ReplayState = { events: [], cursor: 0, result: null, elapsedMs: null, ledger: [], history: [] };

/** The events the engine sees at a given cursor: the last WINDOW_LIMIT received. */
export function windowAt(events: readonly NormalizedRecord[], cursor: number): readonly NormalizedRecord[] {
  const end = Math.max(0, Math.min(cursor, events.length));
  return events.slice(Math.max(0, end - WINDOW_LIMIT), end);
}

export interface Replay {
  readonly state: ReplayState;
  /** Replaces the stream and rewinds to 0 events. Keeps the ledger: loading is an auditable action. */
  load(events: readonly NormalizedRecord[]): ReplayState;
  /** Receives up to `n` more events and re-evaluates the window once. */
  step(n?: number): ReplayState;
  /** Receives every remaining event and evaluates once. */
  toEnd(): ReplayState;
  /** Rewinds to 0 events without evaluating. */
  rewind(): ReplayState;
}

/**
 * Pure replay state machine (REQ-APP2-01). Every step re-evaluates the whole
 * window through skeleton-core and appends one entry to the audit ledger, so
 * the ledger records exactly what the operator saw, step by step.
 */
export function createReplay(rules: readonly AnomalyRule[], clock: LogicalClock = createCounterClock(1)): Replay {
  let state: ReplayState = emptyReplay;

  const evaluateAt = (cursor: number): ReplayState => {
    const window = windowAt(state.events, cursor);
    const { result, elapsedMs } = timedEvaluate(window, rules, clock, state.ledger);
    const newest = window.reduce((max, r) => Math.max(max, r.timestamp), -Infinity);
    const point: ScorePoint = {
      cursor,
      hauntScore: result.hauntScore,
      findingCount: result.findings.length,
      at: Number.isFinite(newest) ? newest : 0,
      ruleCounts: countByRule(result.findings),
    };
    return { ...state, cursor, result, elapsedMs, ledger: result.ledger, history: [...state.history, point] };
  };

  return {
    get state() {
      return state;
    },
    load(events) {
      state = { ...emptyReplay, events: [...events], ledger: state.ledger };
      return state;
    },
    step(n = 1) {
      if (!Number.isInteger(n) || n < 1) throw new RangeError(`step(n) needs a positive integer, got ${String(n)}`);
      if (state.cursor >= state.events.length) return state;
      state = evaluateAt(Math.min(state.events.length, state.cursor + n));
      return state;
    },
    toEnd() {
      if (state.cursor >= state.events.length && state.result !== null) return state;
      state = evaluateAt(state.events.length);
      return state;
    },
    rewind() {
      state = { ...emptyReplay, events: state.events, ledger: state.ledger };
      return state;
    },
  };
}

export interface Scheduler {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

export interface Player {
  readonly playing: boolean;
  play(eventsPerSecond: number): void;
  pause(): void;
}

/**
 * Drives `replay.step()` on a timer. The scheduler is injected so tests can
 * run it with a fake clock. Stops by itself at the end of the stream.
 */
export function createPlayer(replay: Replay, scheduler: Scheduler, onChange: (state: ReplayState) => void): Player {
  let handle: unknown = null;
  const pause = () => {
    if (handle !== null) scheduler.clearInterval(handle);
    handle = null;
  };
  return {
    get playing() {
      return handle !== null;
    },
    play(eventsPerSecond) {
      pause();
      if (!(eventsPerSecond > 0) || replay.state.cursor >= replay.state.events.length) return;
      const ms = Math.max(16, Math.round(1000 / eventsPerSecond));
      handle = scheduler.setInterval(() => {
        const next = replay.step(1);
        onChange(next);
        if (next.cursor >= next.events.length) pause();
      }, ms);
    },
    pause,
  };
}
