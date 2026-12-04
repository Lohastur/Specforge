export interface LogicalClock {
  now(): number;
}

export interface NormalizedRecord {
  readonly id: string;
  /** Epoch milliseconds. Must be a finite number. */
  readonly timestamp: number;
  readonly source: string;
  readonly payload: Readonly<Record<string, unknown>>;
}

export type MonsterClass = 'vampire' | 'zombie' | 'poltergeist' | 'banshee' | (string & {});

export interface AnomalyFinding {
  readonly ruleId: string;
  readonly monsterClass: MonsterClass;
  /** Strictly a non-negative safe integer. */
  readonly severityWeight: number;
  readonly recordIds: readonly string[];
  readonly explanation: string;
  readonly evidence: Readonly<Record<string, unknown>>;
}

export interface AnomalyRule {
  readonly id: string;
  readonly name: string;
  readonly monsterClass: MonsterClass;
  evaluate(sortedRecords: readonly NormalizedRecord[]): readonly AnomalyFinding[];
}

export interface AuditEntry {
  readonly index: number;
  readonly logicalTime: number;
  readonly prevHash: string;
  readonly hash: string;
  readonly recordCount: number;
  readonly hauntScore: number;
  readonly findingCount: number;
  /** SHA-256 of the canonical serialization of the sorted findings. */
  readonly findingsDigest: string;
}

/** Which check failed first: wrong position, broken link to the previous entry, or a body that no longer matches its hash. */
export type LedgerBreakReason = 'index' | 'prevHash' | 'hash';

export interface LedgerInspection {
  readonly valid: boolean;
  readonly length: number;
  /** Index of the first entry that fails a check, or null when the chain is intact. */
  readonly firstInvalidIndex: number | null;
  readonly reason: LedgerBreakReason | null;
}

export interface EvaluateOptions {
  readonly clock: LogicalClock;
  /** Saturation constant for the Haunt Score. Defaults to 50. */
  readonly k?: number;
  /** Existing ledger to extend. Defaults to an empty ledger. */
  readonly ledger?: readonly AuditEntry[];
}

export interface EvaluationResult {
  readonly findings: readonly AnomalyFinding[];
  readonly totalWeight: number;
  readonly hauntScore: number;
  readonly recordCount: number;
  readonly auditEntry: AuditEntry;
  readonly ledger: readonly AuditEntry[];
}
