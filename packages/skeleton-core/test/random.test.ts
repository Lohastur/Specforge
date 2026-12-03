import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SEED, createSeededRng } from '../src/random';

const FC_PARAMS = { numRuns: 1000, seed: DEFAULT_SEED } as const;

describe('createSeededRng (Mulberry32)', () => {
  it('produces the same sequence for the same seed', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const a = createSeededRng(seed);
        const b = createSeededRng(seed);
        for (let i = 0; i < 20; i++) expect(a.next()).toBe(b.next());
      }),
      FC_PARAMS,
    );
  });

  it('keeps next() in [0, 1) and int() within inclusive bounds', () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer({ min: -1000, max: 1000 }), fc.nat(1000), (seed, min, span) => {
        const rng = createSeededRng(seed);
        for (let i = 0; i < 20; i++) {
          const x = rng.next();
          expect(x >= 0 && x < 1).toBe(true);
          const n = rng.int(min, min + span);
          expect(Number.isInteger(n) && n >= min && n <= min + span).toBe(true);
        }
      }),
      FC_PARAMS,
    );
  });

  it('is pinned for the project seed so fixtures never drift silently', () => {
    const rng = createSeededRng(DEFAULT_SEED);
    const firstFive = Array.from({ length: 5 }, () => rng.int(0, 999));
    expect(firstFive).toMatchInlineSnapshot(`
      [
        448,
        407,
        195,
        861,
        668,
      ]
    `);
  });
});
