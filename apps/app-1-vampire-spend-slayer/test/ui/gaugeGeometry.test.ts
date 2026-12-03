import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { VIEWBOX, arcPath, clampScore, needleTip, severityBand, splatters } from '../../src/ui/gaugeGeometry';
import { FC_PARAMS } from '../arbitraries';

const anyScore = fc.oneof(fc.integer({ min: 0, max: 100 }), fc.double(), fc.constantFrom(NaN, Infinity, -Infinity, -1, 101));

function numbersIn(path: string): number[] {
  return (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
}

const inside = (x: number, y: number) => x >= 0 && x <= VIEWBOX.width && y >= 0 && y <= VIEWBOX.height;

describe('Blood-Splatter Gauge geometry', () => {
  it('keeps every coordinate finite and inside the viewBox for any score', () => {
    fc.assert(
      fc.property(anyScore, (score) => {
        const s = clampScore(score);
        expect(s >= 0 && s <= 100).toBe(true);
        const tip = needleTip(score);
        expect(inside(tip.x, tip.y)).toBe(true);
        for (const d of splatters(score)) expect(inside(d.x - d.r, d.y - d.r) && inside(d.x + d.r, d.y + d.r)).toBe(true);
        const nums = numbersIn(arcPath(score));
        expect(nums.every(Number.isFinite)).toBe(true);
        // M x y A r r 0 0 1 x y: check both endpoints.
        if (nums.length === 9) {
          expect(inside(nums[0]!, nums[1]!)).toBe(true);
          expect(inside(nums[7]!, nums[8]!)).toBe(true);
        }
      }),
      FC_PARAMS,
    );
  });

  it('is monotonic: a higher score never moves the needle back or removes drops', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), fc.integer({ min: 0, max: 100 }), (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(needleTip(hi).x).toBeGreaterThanOrEqual(needleTip(lo).x - 1e-9);
        expect(splatters(hi).length).toBeGreaterThanOrEqual(splatters(lo).length);
      }),
      FC_PARAMS,
    );
  });

  it('maps bands at the documented boundaries', () => {
    expect([0, 24, 25, 49, 50, 74, 75, 100].map(severityBand)).toEqual([
      'calm',
      'calm',
      'uneasy',
      'uneasy',
      'haunted',
      'haunted',
      'possessed',
      'possessed',
    ]);
    expect(arcPath(0)).toBe('');
  });
});
