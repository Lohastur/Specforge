import { canonicalize, compareStrings } from './canonical';
import { sha256Hex } from './hash';
import type {
  AnomalyFinding,
  AnomalyRule,
  AuditEntry,
  EvaluateOptions,
  EvaluationResult,
  LedgerBreakReason,
  LedgerInspection,
  NormalizedRecord,
} from './types';

export const DEFAULT_K = 50;
export const GENESIS_HASH = '0'.repeat(64);

// ---------------------------------------------------------------------------
// Deterministic ordering
// ---------------------------------------------------------------------------

/**
 * Returns a new array sorted by (timestamp, id). Ties are broken by source and
 * then by canonical payload, so the result is a total order and any
 * permutation of the input produces the same output.
 */
export function sortRecords(records: readonly NormalizedRecord[]): NormalizedRecord[] {
  const keyed = records.map((record) => {
    assertRecord(record);
    return { record, payloadKey: canonicalize(record.payload) };
  });
  keyed.sort(
    (a, b) =>
      a.record.timestamp - b.record.timestamp ||
      compareStrings(a.record.id, b.record.id) ||
      compareStrings(a.record.source, b.record.source) ||
      compareStrings(a.payloadKey, b.payloadKey),
  );
  return keyed.map((entry) => entry.record);
}

function sortFindings(findings: readonly AnomalyFinding[]): AnomalyFinding[] {
  const keyed = findings.map((finding) => ({ finding, key: canonicalize(finding) }));
  keyed.sort((a, b) => compareStrings(a.finding.ruleId, b.finding.ruleId) || compareStrings(a.key, b.key));
  return keyed.map((entry) => entry.finding);
}

function assertRecord(record: NormalizedRecord): void {
  if (typeof record.id !== 'string') throw new TypeError('NormalizedRecord.id must be a string');
  if (typeof record.source !== 'string') throw new TypeError(`Record ${record.id}: source must be a string`);
  if (!Number.isFinite(record.timestamp)) {
    throw new TypeError(`Record ${record.id}: timestamp must be a finite number`);
  }
}

// ---------------------------------------------------------------------------
// Haunt Score
// ---------------------------------------------------------------------------

/**
 * Bounded exponential saturation: round(100 * (1 - e^(-w / k))).
 * Always an integer in [0, 100] and non-decreasing in `totalWeight`.
 */
export function computeHauntScore(totalWeight: number, k: number = DEFAULT_K): number {
  if (!(totalWeight >= 0)) throw new RangeError(`totalWeight must be >= 0, got ${String(totalWeight)}`);
  if (!(k > 0) || !Number.isFinite(k)) throw new RangeError(`k must be a positive finite number, got ${String(k)}`);
  return Math.round(100 * (1 - Math.exp(-totalWeight / k)));
}

// ---------------------------------------------------------------------------
// Audit ledger
// ---------------------------------------------------------------------------

export type AuditEntryBody = Omit<AuditEntry, 'hash'>;

export function computeEntryHash(body: AuditEntryBody): string {
  // Explicit field list so extra properties on the input never affect the hash.
  return sha256Hex(
    canonicalize({
      index: body.index,
      logicalTime: body.logicalTime,
      prevHash: body.prevHash,
      recordCount: body.recordCount,
      hauntScore: body.hauntScore,
      findingCount: body.findingCount,
      findingsDigest: body.findingsDigest,
    }),
  );
}

export function appendAuditEntry(
  ledger: readonly AuditEntry[],
  data: Omit<AuditEntryBody, 'index' | 'prevHash'>,
): readonly AuditEntry[] {
  if (!Number.isFinite(data.logicalTime)) {
    throw new RangeError(`logicalTime must be a finite number, got ${String(data.logicalTime)}`);
  }
  const previous = ledger[ledger.length - 1];
  const body: AuditEntryBody = {
    index: ledger.length,
    logicalTime: data.logicalTime,
    prevHash: previous ? previous.hash : GENESIS_HASH,
    recordCount: data.recordCount,
    hauntScore: data.hauntScore,
    findingCount: data.findingCount,
    findingsDigest: data.findingsDigest,
  };
  const entry: AuditEntry = Object.freeze({ ...body, hash: computeEntryHash(body) });
  return Object.freeze([...ledger, entry]);
}

/**
 * Walks the chain and reports the first entry that is out of position, not
 * linked to its predecessor, or no longer matching its own hash.
 */
export function inspectLedgerChain(entries: readonly AuditEntry[]): LedgerInspection {
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i] as AuditEntry;
    const reason: LedgerBreakReason | null =
      entry.index !== i
        ? 'index'
        : entry.prevHash !== expectedPrev
          ? 'prevHash'
          : entry.hash !== computeEntryHash(entry)
            ? 'hash'
            : null;
    if (reason !== null) return { valid: false, length: entries.length, firstInvalidIndex: i, reason };
    expectedPrev = entry.hash;
  }
  return { valid: true, length: entries.length, firstInvalidIndex: null, reason: null };
}

/** True when every entry is correctly indexed, linked to its predecessor and self-hashed. */
export function verifyLedgerChain(entries: readonly AuditEntry[]): boolean {
  return inspectLedgerChain(entries).valid;
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

/**
 * Evaluates `rules` against `records` and appends one entry to the audit ledger.
 * Records are sorted by (timestamp, id) and rules by id before evaluation, so
 * the result depends only on the multiset of records, the set of rules and the
 * value returned by `options.clock.now()`.
 */
export function evaluate(
  records: readonly NormalizedRecord[],
  rules: readonly AnomalyRule[],
  options: EvaluateOptions,
): EvaluationResult {
  const k = options.k ?? DEFAULT_K;
  const sortedRecords = Object.freeze(sortRecords(records));
  const sortedRules = [...rules].sort((a, b) => compareStrings(a.id, b.id));

  for (let i = 1; i < sortedRules.length; i++) {
    if ((sortedRules[i] as AnomalyRule).id === (sortedRules[i - 1] as AnomalyRule).id) {
      throw new Error(`Duplicate rule id: ${(sortedRules[i] as AnomalyRule).id}`);
    }
  }

  const collected: AnomalyFinding[] = [];
  for (const rule of sortedRules) {
    for (const finding of rule.evaluate(sortedRecords)) {
      if (!Number.isSafeInteger(finding.severityWeight) || finding.severityWeight < 0) {
        throw new RangeError(
          `Rule ${rule.id} produced severityWeight ${String(finding.severityWeight)}; expected a non-negative integer`,
        );
      }
      collected.push(finding);
    }
  }

  const findings = Object.freeze(sortFindings(collected));
  const totalWeight = findings.reduce((sum, finding) => sum + finding.severityWeight, 0);
  const hauntScore = computeHauntScore(totalWeight, k);

  const ledger = appendAuditEntry(options.ledger ?? [], {
    logicalTime: options.clock.now(),
    recordCount: sortedRecords.length,
    hauntScore,
    findingCount: findings.length,
    findingsDigest: sha256Hex(canonicalize(findings)),
  });

  return {
    findings,
    totalWeight,
    hauntScore,
    recordCount: sortedRecords.length,
    auditEntry: ledger[ledger.length - 1] as AuditEntry,
    ledger,
  };
}
