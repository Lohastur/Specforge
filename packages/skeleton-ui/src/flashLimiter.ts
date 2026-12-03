export interface FlashLimiter {
  /** Returns true (and records the flash) only if it keeps every 1 s window at or under the limit. */
  tryFlash(): boolean;
}

export interface FlashLimiterOptions {
  /** WCAG 2.3.1 general flash threshold. Defaults to 3. */
  readonly maxPerSecond?: number;
  /** Millisecond clock, e.g. `() => performance.now()`. */
  readonly now: () => number;
}

const WINDOW_MS = 1000;

/**
 * REQ-A11Y-01 photosensitivity guard. A flash at time t is allowed only when
 * fewer than `maxPerSecond` flashes were allowed in (t - 1000, t], so no
 * 1-second window can ever contain more than `maxPerSecond` flashes.
 */
export function createFlashLimiter({ maxPerSecond = 3, now }: FlashLimiterOptions): FlashLimiter {
  if (!Number.isInteger(maxPerSecond) || maxPerSecond < 0) {
    throw new RangeError(`maxPerSecond must be a non-negative integer, got ${String(maxPerSecond)}`);
  }
  const allowed: number[] = [];
  let last = -Infinity;
  return {
    tryFlash() {
      // A clock that steps backwards must not reopen the window.
      const t = Math.max(now(), last);
      last = t;
      while (allowed.length > 0 && (allowed[0] as number) <= t - WINDOW_MS) allowed.shift();
      if (allowed.length >= maxPerSecond) return false;
      allowed.push(t);
      return true;
    },
  };
}
