import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ScorePoint } from '../../src/stream/replay';
import { ECG_VIEWBOX, ecgPath, scoreToY, sweepX } from '../../src/ui/ecgPath';
import { FC_PARAMS } from '../arbitraries';

const pointArb: fc.Arbitrary<ScorePoint> = fc.record({
  cursor: fc.nat(),
  hauntScore: fc.oneof(fc.integer({ min: 0, max: 100 }), fc.double(), fc.constantFrom(NaN, Infinity, -Infinity)),
  findingCount: fc.nat({ max: 50 }),
  at: fc.integer(),
});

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
