import assert from 'node:assert/strict';
import { createCounterClock, evaluate, type NormalizedRecord } from '@specforge/skeleton-core';
import { describe, expect, it } from 'vitest';
import { createTelemetryFixture } from '../src/fixtures/seededFixture';
import { app } from '../src/headless';
import { parseTelemetryJsonl } from '../src/parsers/jsonlParser';
import { discoverDomainRules } from '../src/rules/registry';
import { WINDOW_LIMIT, createReplay } from '../src/stream/replay';

/** Spec 05 REQ-MCP-04: the MCP server evaluates exactly what the page evaluates after "Skip to end". */
describe('headless entry (MCP parity)', () => {
  it('exposes the discovered rules under the app slug', () => {
    expect(app.slug).toBe('app-2-poltergeist-telemetry');
    expect(app.rules.map((r) => r.id)).toEqual(discoverDomainRules().map((r) => r.id));
  });

  it('matches loading the seeded stream and skipping to the end in a fresh tab, hash included', () => {
    const replay = createReplay(discoverDomainRules());
    replay.load(parseTelemetryJsonl(createTelemetryFixture()).records);
    const page = replay.toEnd().result;

    const { records } = app.parse(app.fixture());
    const headless = evaluate(app.window ? app.window(records) : records, app.rules, { clock: createCounterClock(1) });
    assert.ok(page);
    assert.deepStrictEqual(headless, page);
    expect(headless.findings.length).toBeGreaterThan(0);
  });

  it('applies the replay window: only the last WINDOW_LIMIT events in stream order', () => {
    const events: NormalizedRecord[] = Array.from({ length: WINDOW_LIMIT + 7 }, (_, i) => ({
      id: `e${i}`,
      timestamp: 1_000 - i,
      source: 'heartbeat',
      payload: {},
    }));
    const windowed = app.window?.(events) ?? events;
    expect(windowed).toHaveLength(WINDOW_LIMIT);
    expect(windowed[0]?.id).toBe('e7');
  });
});
