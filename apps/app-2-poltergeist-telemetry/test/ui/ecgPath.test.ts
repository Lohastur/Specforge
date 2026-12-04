import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ScorePoint } from '../../src/stream/replay';
import { createTelemetryFixture } from '../../src/fixtures/seededFixture';
import { parseTelemetryJsonl } from '../../src/parsers/jsonlParser';
import { discoverDomainRules } from '../../src/rules/registry';
import { countByRule, createReplay } from '../../src/stream/replay';
import { ECG_VIEWBOX, ecgMarkers, ecgPath, scoreToY, sweepX } from '../../src/ui/ecgPath';
import { FC_PARAMS } from '../arbitraries';

const ruleCountsArb = fc.dictionary(fc.constantFrom('rule-retry-storm', 'rule-heartbeat-flatline', 'rule-schema-drift', 'rule-x'), fc.nat({ max: 4 }));
const pointArb: fc.Arbitrary<ScorePoint> = fc.record(
  {
    cursor: fc.nat(),
    hauntScore: fc.oneof(fc.integer({ min: 0, max: 100 }), fc.double(), fc.constantFrom(NaN, Infinity, -Infinity)),
    findingCount: fc.nat({ max: 50 }),
    at: fc.integer(),
    ruleCounts: ruleCountsArb,
  },
  { requiredKeys: ['cursor', 'hauntScore', 'findingCount', 'at'] },
);

function coords(d: string): [number, number][] {
  const nums = (d.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);
  const pairs: [number, number][] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pairs.push([nums[i]!, nums[i + 1]!]);
  return pairs;
}

describe('Ectoplasm ECG path', () => {
  it('stays inside the viewBox for any score history', () => {
    fc.assert(
      fc.property(fc.array(pointArb, { maxLength: 120 }), fc.integer({ min: -5, max: 200 }), (history, maxPoints) => {
        const d = ecgPath(history, maxPoints);
        expect(d.startsWith('M ')).toBe(true);
        for (const [x, y] of coords(d)) {
          expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
          expect(x >= 0 && x <= ECG_VIEWBOX.width + 1e-9).toBe(true);
          expect(y >= 0 && y <= ECG_VIEWBOX.height).toBe(true);
        }
        const sx = sweepX(history, maxPoints);
        expect(sx >= 0 && sx <= ECG_VIEWBOX.width + 1e-9).toBe(true);
      }),
      FC_PARAMS,
    );
  });

  it('puts higher scores higher on screen', () => {
    expect(scoreToY(100)).toBeLessThan(scoreToY(50));
    expect(scoreToY(50)).toBeLessThan(scoreToY(0));
    expect(scoreToY(NaN)).toBe(scoreToY(0));
  });

  it('draws a spike when new findings appear', () => {
    const flat = ecgPath([{ cursor: 1, hauntScore: 10, findingCount: 1, at: 0 }, { cursor: 2, hauntScore: 10, findingCount: 1, at: 1 }]);
    const blip = ecgPath([{ cursor: 1, hauntScore: 10, findingCount: 1, at: 0 }, { cursor: 2, hauntScore: 40, findingCount: 2, at: 1 }]);
    expect(coords(blip).length).toBeGreaterThan(coords(flat).length);
  });
});

describe('ECG rule markers (spec 06 REQ-APP2-05)', () => {
  it('marks exactly the rules whose count rose, inside the visible window, in a stable order', () => {
    fc.assert(
      fc.property(fc.array(pointArb, { maxLength: 120 }), fc.integer({ min: 1, max: 80 }), (history, maxPoints) => {
        const markers = ecgMarkers(history, maxPoints);
        expect(ecgMarkers(history, maxPoints)).toEqual(markers);
        const start = Math.max(0, history.length - maxPoints);
        let expected = 0;
        for (let i = start; i < history.length; i++) {
          const now = history[i]!.ruleCounts ?? {};
          const before = i > 0 ? (history[i - 1]!.ruleCounts ?? {}) : {};
          expected += Object.keys(now).filter((r) => (now[r] ?? 0) > (before[r] ?? 0)).length;
        }
        expect(markers).toHaveLength(expected);
        for (const m of markers) {
          expect(m.x >= 0 && m.x <= ECG_VIEWBOX.width).toBe(true);
          expect(m.added).toBeGreaterThan(0);
          expect(Number.isInteger(m.stack) && m.stack >= 0).toBe(true);
        }
      }),
      FC_PARAMS,
    );
  });

  it('marks every rule of the seeded stream once its finding first appears', () => {
    const replay = createReplay(discoverDomainRules());
    replay.load(parseTelemetryJsonl(createTelemetryFixture()).records);
    while (replay.state.cursor < replay.state.events.length) replay.step(1);
    const { history, result } = replay.state;
    const finalCounts = countByRule(result?.findings ?? []);
    const marked = new Map<string, number>();
    for (const m of ecgMarkers(history, history.length)) marked.set(m.ruleId, (marked.get(m.ruleId) ?? 0) + m.added);
    for (const [ruleId, count] of Object.entries(finalCounts)) expect(marked.get(ruleId)).toBeGreaterThanOrEqual(count);
    expect(Object.keys(finalCounts).sort()).toEqual(['rule-heartbeat-flatline', 'rule-retry-storm', 'rule-schema-drift']);
  });
});
