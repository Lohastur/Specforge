import { compareStrings, verifyLedgerChain, type AnomalyFinding, type AuditEntry, type EvaluationResult } from '@specforge/skeleton-core';
import { isoUtc } from '../domain/telemetry';

export type SeverityBand = 'SEV-1' | 'SEV-2' | 'SEV-3' | 'SEV-4' | 'NONE';

export function severityFor(hauntScore: number, findingCount: number): SeverityBand {
  if (findingCount === 0) return 'NONE';
  if (hauntScore >= 75) return 'SEV-1';
  if (hauntScore >= 50) return 'SEV-2';
  if (hauntScore >= 25) return 'SEV-3';
  return 'SEV-4';
}

const RULE_TITLES: Readonly<Record<string, string>> = {
  'rule-retry-storm': 'Webhook retry storm',
  'rule-heartbeat-flatline': 'Heartbeat flatline',
  'rule-schema-drift': 'Schema drift',
};

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** When the anomaly started, from rule evidence; findings without a time sort last. */
function startedAt(f: AnomalyFinding): number | undefined {
  return num(f.evidence.firstAt) ?? num(f.evidence.silentFrom) ?? num(f.evidence.firstDriftAt);
}

function affected(f: AnomalyFinding): string {
  return typeof f.evidence.service === 'string' ? f.evidence.service : 'unknown';
}

/** Markdown-safe inline text: no table breaks, no stray formatting from user data. */
function md(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ').replace(/([*_`[\]<>])/g, '\\$1');
}

/** Inline code span that is safe inside a GFM table cell (pipes split cells even inside backticks). */
function code(text: string): string {
  return `\`${text.replace(/`/g, "'").replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|')}\``;
}

export interface PostMortemInput {
  readonly result: EvaluationResult;
  readonly ledger: readonly AuditEntry[];
  /** Events received / total in the stream. */
  readonly eventsReceived: number;
  readonly eventsTotal: number;
}

/**
 * REQ-APP2-03: deterministic Markdown incident report. Depends only on the
 * evaluation result and ledger (no wall clock, no locale), so the same stream
 * always produces byte-identical reports.
 */
export function buildPostMortem({ result, ledger, eventsReceived, eventsTotal }: PostMortemInput): string {
  const findings = [...result.findings].sort(
    (a, b) => (startedAt(a) ?? Infinity) - (startedAt(b) ?? Infinity) || compareStrings(a.ruleId, b.ruleId) || compareStrings(a.explanation, b.explanation),
  );
  const severity = severityFor(result.hauntScore, findings.length);
  const services = [...new Set(findings.map(affected))].sort(compareStrings);
  const chainOk = verifyLedgerChain(ledger);
  const times = findings.map(startedAt).filter((t): t is number => t !== undefined);

  const lines: string[] = [];
  lines.push(`# Incident Post-Mortem — ${severity}`, '');
  lines.push('_Generated locally by Poltergeist Telemetry (@specforge/skeleton-core). Deterministic: the same event stream always yields this exact report._', '');
  lines.push('## Summary', '');
  lines.push(`| Field | Value |`, `| :--- | :--- |`);
  lines.push(`| Severity | ${severity} |`);
  lines.push(`| Haunt Score | ${result.hauntScore} / 100 (total weight ${result.totalWeight}) |`);
  lines.push(`| Anomalies | ${findings.length} |`);
  lines.push(`| Events analysed | ${result.recordCount} in window (${eventsReceived} of ${eventsTotal} received) |`);
  lines.push(`| First anomaly | ${times.length > 0 ? isoUtc(Math.min(...times)) : '—'} |`);
  lines.push(`| Affected endpoints / services | ${services.length > 0 ? services.map(code).join(', ') : '—'} |`);
  lines.push(`| Audit entry | \`${result.auditEntry.hash}\` (#${result.auditEntry.index}) |`, '');

  lines.push('## Timeline (UTC)', '');
  if (findings.length === 0) {
    lines.push('No anomalies detected.', '');
  } else {
    lines.push('| Started | Anomaly | Affected | Weight | Events |', '| :--- | :--- | :--- | ---: | :--- |');
    for (const f of findings) {
      const t = startedAt(f);
      lines.push(
        `| ${t === undefined ? '—' : isoUtc(t)} | ${md(RULE_TITLES[f.ruleId] ?? f.ruleId)} | ${md(affected(f))} | ${f.severityWeight} | ${f.recordIds.map(md).join(', ')} |`,
      );
    }
    lines.push('');
  }

  lines.push('## Root-cause notes', '');
  if (findings.length === 0) lines.push('Nothing to explain.');
  findings.forEach((f, i) => lines.push(`${i + 1}. **${md(RULE_TITLES[f.ruleId] ?? f.ruleId)}** (\`${f.ruleId}\`): ${md(f.explanation)}`));
  lines.push('');

  lines.push('## Audit trail (SHA-256 hash chain)', '');
  lines.push(`Chain verification: **${chainOk ? 'VALID' : 'BROKEN'}** across ${ledger.length} ${ledger.length === 1 ? 'entry' : 'entries'}.`, '');
  lines.push('| # | Logical time | Events | Findings | Score | Prev hash | Hash |', '| ---: | ---: | ---: | ---: | ---: | :--- | :--- |');
  for (const e of ledger) {
    lines.push(`| ${e.index} | ${e.logicalTime} | ${e.recordCount} | ${e.findingCount} | ${e.hauntScore} | \`${e.prevHash}\` | \`${e.hash}\` |`);
  }
  lines.push('');
  return lines.join('\n');
}
