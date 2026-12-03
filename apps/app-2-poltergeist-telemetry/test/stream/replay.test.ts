import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createCounterClock, evaluate, verifyLedgerChain } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { createTelemetryFixture } from '../../src/fixtures/seededFixture';
import { parseTelemetryJsonl } from '../../src/parsers/jsonlParser';
import { discoverDomainRules } from '../../src/rules/registry';
import { WINDOW_LIMIT, createPlayer, createReplay, windowAt, type Scheduler } from '../../src/stream/replay';
import { FC_PARAMS, telemetryRecordsArb } from '../arbitraries';

const rules = discoverDomainRules();
const fixture = () => parseTelemetryJsonl(createTelemetryFixture()).records;

describe('replay state machine (REQ-APP2-01)', () => {
  it('stepping through the stream in any chunk sizes ends with the same findings as one full evaluation', () => {
    fc.assert(
      fc.property(telemetryRecordsArb, fc.array(fc.integer({ min: 1, max: 7 }), { minLength: 1, maxLength: 20 }), (events, chunks) => {
        const replay = createReplay(rules);
        replay.load(events);
        let i = 0;
        while (replay.state.cursor < events.length) replay.step(chunks[i++ % chunks.length]!);
        const final = replay.toEnd();
        const full = evaluate(events, rules, { clock: createCounterClock(1) });
        assert.deepStrictEqual(final.result?.findings, full.findings);
        assert.equal(final.result?.hauntScore, full.hauntScore);
        assert.ok(verifyLedgerChain(final.ledger));
        assert.equal(final.history.length, final.ledger.length);
      }),
      FC_PARAMS,
    );
  });

  it('appends one ledger entry per step and keeps the ledger across load and rewind', () => {
    const replay = createReplay(rules);
    replay.load(fixture());
    replay.step(10);
    replay.step(10);
    expect(replay.state.ledger.map((e) => e.recordCount)).toEqual([10, 20]);
    replay.rewind();
    expect(replay.state.cursor).toBe(0);
    replay.load(fixture());
    replay.toEnd();
    expect(replay.state.ledger.map((e) => e.index)).toEqual([0, 1, 2]);
    expect(verifyLedgerChain(replay.state.ledger)).toBe(true);
    expect(replay.state.result?.hauntScore).toBe(85);
  });

  it('the score rises as the fixture streams in (monotone for this fixture)', () => {
    const replay = createReplay(rules);
    replay.load(fixture());
    while (replay.state.cursor < 60) replay.step(1);
    const scores = replay.state.history.map((p) => p.hauntScore);
    expect(scores.every((s, i) => i === 0 || s >= scores[i - 1]!)).toBe(true);
    expect(scores[0]).toBe(0);
    expect(scores.at(-1)).toBe(85);
    expect(replay.step(1)).toBe(replay.state); // stepping past the end is a no-op
  });

  it('evaluates only the most recent WINDOW_LIMIT events', () => {
    const events = Array.from({ length: WINDOW_LIMIT + 25 }, (_, i) => ({ id: `e${i}`, timestamp: i, source: 'heartbeat', payload: { serviceId: 's' } }));
    expect(windowAt(events, events.length).map((e) => e.id)[0]).toBe('e25');
    expect(windowAt(events, 3)).toHaveLength(3);
    const replay = createReplay(rules);
    replay.load(events);
    expect(replay.toEnd().result?.recordCount).toBe(WINDOW_LIMIT);
  });

  it('rejects invalid step sizes', () => {
    const replay = createReplay(rules);
    expect(() => replay.step(0)).toThrow(RangeError);
    expect(() => replay.step(1.5)).toThrow(RangeError);
  });
});

describe('player', () => {
  function fakeScheduler() {
    let fn: (() => void) | null = null;
    let intervalMs = 0;
    const scheduler: Scheduler = {
      setInterval: (f, ms) => {
        fn = f;
        intervalMs = ms;
        return 1;
      },
      clearInterval: () => {
        fn = null;
      },
    };
    return { scheduler, tick: () => fn?.(), get active() { return fn !== null; }, get intervalMs() { return intervalMs; } };
  }

  it('plays one event per tick, pauses, and stops by itself at the end', () => {
    const replay = createReplay(rules);
    replay.load(fixture().slice(0, 3));
    const fake = fakeScheduler();
    const seen: number[] = [];
    const player = createPlayer(replay, fake.scheduler, (s) => seen.push(s.cursor));
    player.play(4);
    expect(fake.intervalMs).toBe(250);
    fake.tick();
    player.pause();
    expect(player.playing).toBe(false);
    fake.tick();
    player.play(1000);
    expect(fake.intervalMs).toBe(16);
    fake.tick();
    fake.tick();
    expect(seen).toEqual([1, 2, 3]);
    expect(player.playing).toBe(false);
    player.play(4);
    expect(player.playing).toBe(false); // nothing left to play
  });
});
