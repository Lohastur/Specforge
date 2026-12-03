import { createSeededRng, DEFAULT_SEED } from '@specforge/skeleton-core';

/** SVG coordinate system of the gauge. */
export const VIEWBOX = { width: 240, height: 150 } as const;
export const CENTER = { x: 120, y: 125 } as const;
export const RADIUS = 95;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type SeverityBand = 'calm' | 'uneasy' | 'haunted' | 'possessed';

export const BAND_LABELS: Readonly<Record<SeverityBand, string>> = {
  calm: 'Calm',
  uneasy: 'Uneasy',
  haunted: 'Haunted',
  possessed: 'Possessed',
};

/** Clamps any number (including NaN and ±Infinity) into [0, 100]. */
export function clampScore(score: number): number {
  if (Number.isNaN(score)) return 0;
  return Math.min(100, Math.max(0, score));
}

export function severityBand(score: number): SeverityBand {
  const s = clampScore(score);
  if (s < 25) return 'calm';
  if (s < 50) return 'uneasy';
  if (s < 75) return 'haunted';
  return 'possessed';
}

/** 0 maps to the left end of the dial (180°), 100 to the right end (0°). */
export function scoreToAngle(score: number): number {
  return 180 - (clampScore(score) / 100) * 180;
}

export function polar(radius: number, angleDeg: number): Point {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: CENTER.x + radius * Math.cos(rad), y: CENTER.y - radius * Math.sin(rad) };
}

const fmt = (n: number) => Number(n.toFixed(2));

/** Arc from 0 to `score` along the top half-circle. Empty string for a zero score. */
export function arcPath(score: number, radius: number = RADIUS): string {
  const s = clampScore(score);
  if (s === 0) return '';
  const start = polar(radius, 180);
  const end = polar(radius, scoreToAngle(s));
  return `M ${fmt(start.x)} ${fmt(start.y)} A ${radius} ${radius} 0 0 1 ${fmt(end.x)} ${fmt(end.y)}`;
}

export function trackPath(radius: number = RADIUS): string {
  const start = polar(radius, 180);
  const end = polar(radius, 0);
  return `M ${fmt(start.x)} ${fmt(start.y)} A ${radius} ${radius} 0 0 1 ${fmt(end.x)} ${fmt(end.y)}`;
}

export function needleTip(score: number, length: number = RADIUS - 18): Point {
  const tip = polar(length, scoreToAngle(score));
  return { x: fmt(tip.x), y: fmt(tip.y) };
}

export interface Splatter {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

const SPLATTER_POOL: readonly Splatter[] = (() => {
  const rng = createSeededRng(DEFAULT_SEED);
  return Array.from({ length: 10 }, (_, i) => {
    // Spread drops along the dial, just outside the arc.
    const angle = 180 - (i + 0.5) * 18 + rng.int(-6, 6);
    const p = polar(RADIUS + rng.int(10, 16), angle);
    return { x: fmt(p.x), y: fmt(Math.min(p.y, VIEWBOX.height - 4)), r: rng.int(2, 5) };
  });
})();

/** One blood drop per 10 points of score; positions are seeded so they never jump between renders. */
export function splatters(score: number): readonly Splatter[] {
  return SPLATTER_POOL.slice(0, Math.round(clampScore(score) / 10));
}
