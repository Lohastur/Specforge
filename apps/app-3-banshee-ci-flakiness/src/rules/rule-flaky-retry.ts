import type { AnomalyFinding, AnomalyRule } from '@specforge/skeleton-core';

const RULE_ID = 'rule-flaky-retry';
const SEVERITY_WEIGHT = 15;

interface Run {
  readonly id: string;
  readonly timestamp: number;
  readonly jobId: string;
  readonly commitSha: string;
  readonly attempt: number;
  readonly status: 'pass' | 'fail';
}

const cmp = (a: string | number, b: string | number): number => (a < b ? -1 : a > b ? 1 : 0);

export const rule: AnomalyRule = {
  id: RULE_ID,
  name: 'Flaky retry',
  monsterClass: 'banshee',
  evaluate(sortedRecords) {
    const groups = new Map<string, Run[]>();
    for (const r of sortedRecords) {
      if (r.source !== 'ci_run') continue;
      const p = r.payload as Record<string, unknown> | null | undefined;
      if (!p || typeof p !== 'object') continue;
      const { jobId, commitSha, attempt, status } = p;
      if (typeof jobId !== 'string' || typeof commitSha !== 'string') continue;
      if (typeof attempt !== 'number' || !Number.isFinite(attempt)) continue;
      if (status !== 'pass' && status !== 'fail') continue;
      if (typeof r.timestamp !== 'number' || !Number.isFinite(r.timestamp)) continue;
      const key = JSON.stringify([jobId, commitSha]);
      const run: Run = { id: r.id, timestamp: r.timestamp, jobId, commitSha, attempt, status };
      const list = groups.get(key);
      if (list) list.push(run);
      else groups.set(key, [run]);
    }

    const findings: AnomalyFinding[] = [];
    for (const key of [...groups.keys()].sort(cmp)) {
      const runs = groups.get(key)!.slice().sort(
        (a, b) => a.attempt - b.attempt || a.timestamp - b.timestamp || cmp(a.id, b.id),
      );
      let failures = 0;
      let firstFail: Run | undefined;
      let pass: Run | undefined;
      for (const run of runs) {
        if (run.status === 'fail') {
          failures++;
          firstFail ??= run;
        } else if (firstFail) {
          pass = run;
          break;
        }
      }
      if (!firstFail || !pass) continue;
      const { jobId, commitSha } = firstFail;
      const firstFailAt = new Date(firstFail.timestamp).toISOString();
      const passedAt = new Date(pass.timestamp).toISOString();
      findings.push({
        ruleId: RULE_ID,
        monsterClass: 'banshee',
        severityWeight: SEVERITY_WEIGHT,
        recordIds: runs.map((r) => r.id),
        explanation: `${jobId} failed ${failures} time${failures === 1 ? '' : 's'} on commit ${commitSha} then passed on attempt ${pass.attempt} (${passedAt}): flaky.`,
        evidence: { jobId, commitSha, failures, attempts: runs.length, firstFailAt, passedAt },
      });
    }
    return findings;
  },
};
