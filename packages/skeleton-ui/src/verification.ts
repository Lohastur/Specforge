/**
 * Pure helpers behind the in-browser verification controls (spec 06 REQ-VER-01..03).
 * No React here, so every claim the UI makes is property-tested directly.
 */
import {
  DEFAULT_K,
  DEFAULT_SEED,
  computeHauntScore,
  createFixedClock,
  createSeededRng,
  evaluate,
  inspectLedgerChain,
  type AnomalyRule,
  type AuditEntry,
  type EvaluationResult,
  type LedgerInspection,
  type NormalizedRecord,
} from '@specforge/skeleton-core';

/** Fisher–Yates shuffle driven by the seeded PRNG: the same seed always gives the same order. */
export function permuteRecords<T>(items: readonly T[], seed: number): T[] {
  const rng = createSeededRng(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

export interface EvaluationFingerprint {
  readonly hauntScore: number;
  readonly findingsDigest: string;
  readonly hash: string;
}

export interface InvarianceCheck {
  readonly identical: boolean;
  readonly permutationSeed: number;
  readonly recordCount: number;
  readonly displayed: EvaluationFingerprint;
  readonly shuffled: EvaluationFingerprint;
  /** First ids in the order the records were given, and after the permutation. */
  readonly orderBefore: readonly string[];
  readonly orderAfter: readonly string[];
}

const fingerprint = (result: EvaluationResult): EvaluationFingerprint => ({
  hauntScore: result.hauntScore,
  findingsDigest: result.auditEntry.findingsDigest,
  hash: result.auditEntry.hash,
});

const PREVIEW_IDS = 3;

/**
 * Re-evaluates a seeded permutation of `records` exactly as `displayed` was
 * evaluated (same logical time, same ledger before it) and compares the
 * Haunt Score, findings digest and audit hash. Nothing is appended to the
 * caller's ledger: the comparison runs on a private copy.
 */
export function checkOrderInvariance(
  records: readonly NormalizedRecord[],
  rules: readonly AnomalyRule[],
  displayed: EvaluationResult,
  attempt: number,
  k: number = DEFAULT_K,
): InvarianceCheck {
  const permutationSeed = DEFAULT_SEED + attempt;
  const permuted = permuteRecords(records, permutationSeed);
  const shuffledResult = evaluate(permuted, rules, {
    clock: createFixedClock(displayed.auditEntry.logicalTime),
    ledger: displayed.ledger.slice(0, displayed.auditEntry.index),
    k,
  });
  const a = fingerprint(displayed);
  const b = fingerprint(shuffledResult);
  return {
    identical: a.hauntScore === b.hauntScore && a.findingsDigest === b.findingsDigest && a.hash === b.hash,
    permutationSeed,
    recordCount: records.length,
    displayed: a,
    shuffled: b,
    orderBefore: records.slice(0, PREVIEW_IDS).map((r) => r.id),
    orderAfter: permuted.slice(0, PREVIEW_IDS).map((r) => r.id),
  };
}

export interface TamperedLedger {
  readonly ledger: readonly AuditEntry[];
  readonly index: number;
  readonly before: number;
  readonly after: number;
  readonly inspection: LedgerInspection;
}

/**
 * Copy of `ledger` with the Haunt Score of entry `index` moved by one point
 * (down from 100, up otherwise) and no hash recomputed: what a careless
 * forger would do. The input is never modified.
 */
export function tamperedCopy(ledger: readonly AuditEntry[], index: number): TamperedLedger {
  const original = ledger[index];
  if (!Number.isInteger(index) || original === undefined) {
    throw new RangeError(`tamperedCopy needs an entry index in [0, ${ledger.length - 1}], got ${String(index)}`);
  }
  const before = original.hauntScore;
  const after = before >= 100 ? before - 1 : before + 1;
  const copy = ledger.map((entry, i) => (i === index ? { ...entry, hauntScore: after } : entry));
  return { ledger: copy, index, before, after, inspection: inspectLedgerChain(copy) };
}

export interface ScoreExplanation {
  readonly totalWeight: number;
  readonly k: number;
  readonly score: number;
  readonly text: string;
}

/** `Total weight W → 100 × (1 − e^(−W/k)) = S`, with S computed by the engine's own formula. */
export function explainHauntScore(totalWeight: number, k: number = DEFAULT_K): ScoreExplanation {
  const score = computeHauntScore(totalWeight, k);
  return { totalWeight, k, score, text: `Total weight ${totalWeight} → 100 × (1 − e^(−${totalWeight}/${k})) = ${score}` };
}

/** Where the displayed data came from, for the seed badge (REQ-UX-02). */
export type DataSource = 'seeded' | 'sample' | 'user';

export function dataSourceLabel(source: DataSource): string {
  switch (source) {
    case 'seeded':
      return `Seed ${DEFAULT_SEED}`;
    case 'sample':
      return 'Bundled sample';
    case 'user':
      return 'Your data';
  }
}

export function shortHash(hash: string): string {
  return hash.length <= 16 ? hash : `${hash.slice(0, 10)}…${hash.slice(-6)}`;
}
