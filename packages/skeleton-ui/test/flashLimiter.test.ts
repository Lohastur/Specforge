import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createFlashLimiter } from '../src/flashLimiter';

const FC_PARAMS = { numRuns: 1000, seed: 20261031 } as const;

describe('createFlashLimiter (REQ-A11Y-01)', () => {
  it('never allows more than 3 flashes in any 1000 ms window', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 400 }), { maxLength: 200 }), (gaps) => {
        let t = 0;
        const limiter = createFlashLimiter({ now: () => t });
        const flashes: number[] = [];
        for (const gap of gaps) {
          t += gap;
          if (limiter.tryFlash()) flashes.push(t);
        }
        // Any window of length 1000 ms containing 4 flashes implies flashes[i+3] - flashes[i] < 1000.
        for (let i = 0; i + 3 < flashes.length; i++) {
          expect(flashes[i + 3]! - flashes[i]!).toBeGreaterThanOrEqual(1000);
        }
      }),
      FC_PARAMS,
    );
  });

  it('allows flashes again once the window has passed', () => {
    let t = 0;
    const limiter = createFlashLimiter({ now: () => t });
    expect([limiter.tryFlash(), limiter.tryFlash(), limiter.tryFlash(), limiter.tryFlash()]).toEqual([true, true, true, false]);
    t = 999;
    expect(limiter.tryFlash()).toBe(false);
    t = 1000;
    expect(limiter.tryFlash()).toBe(true);
  });

  it('does not reopen the window when the clock steps backwards', () => {
    let t = 5000;
    const limiter = createFlashLimiter({ now: () => t });
    limiter.tryFlash();
    limiter.tryFlash();
    limiter.tryFlash();
    t = 0;
    expect(limiter.tryFlash()).toBe(false);
  });

  it('supports a limit of 0 (flashing disabled)', () => {
    const limiter = createFlashLimiter({ maxPerSecond: 0, now: () => 0 });
    expect(limiter.tryFlash()).toBe(false);
  });
});
