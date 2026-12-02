import type { LogicalClock } from './types';

/** A clock that always returns the same instant. */
export function createFixedClock(time: number): LogicalClock {
  assertFinite(time, 'time');
  return { now: () => time };
}

/** A clock that returns `start`, `start + step`, `start + 2 * step`, ... on successive calls. */
export function createCounterClock(start = 0, step = 1): LogicalClock {
  assertFinite(start, 'start');
  assertFinite(step, 'step');
  let tick = 0;
  return {
    now: () => start + step * tick++,
  };
}

function assertFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`LogicalClock ${name} must be a finite number, got ${String(value)}`);
  }
}
