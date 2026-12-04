import type { AnomalyFinding, AnomalyRule } from '@specforge/skeleton-core';

const RULE_ID = 'rule-flaky-retry';
const SEVERITY_WEIGHT = 15;

interface CiRun {
  readonly id: string;
  readonly timestamp: number;
  readonly jobId: string;
  readonly commitSha: string;
  readonly attempt: number;
  readonly status: 'pass' | 'fail';
  readonly durationMs: number;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Banshee: a CI job that fails and then passes on the same commit. The code did
 * not change between attempts, so the test is flaky. One finding per
 * (jobId, commitSha) group. All-fail groups, pass-then-fail groups and
 * cross-commit differences are not flaky.
 */
export const rule: AnomalyRule = {
  id: RULE_ID,
  name: 'Flaky retry',
  monsterClass: 'banshee',
  evaluate(sortedRecords) {
    const groups = new Map<string, CiRun[]>();
    for (const r of sortedRecords) {
      if (r.source !== 'ci_run') continue;
      const p = (r.payload ?? {}) as Record<string, unknown>;
      const { jobId, commitSha, attempt, status, durationMs } = p;
      if (typeof jobId !== 'string' || typeof commitSha !== 'string') continue;
      if (typeof attempt !== 'number' || !Number.isFinite(attempt)) continue;
      if (status !== 'pass' && status !== 'fail') continue;
      if (typeof r.timestamp !== 'number' || !Number.isFinite(r.timestamp)) continue;
      const run: CiRun = {
        id: r.id,
        timestamp: r.timestamp,
        jobId,
        commitSha,
        attempt,
        status,
        durationMs: typeof durationMs === 'number' && Number.isFinite(durationMs) ? durationMs : 0,
      };
      const key = JSON.stringify([jobId, commitSha]);
      const list = groups.get(key);
      if (list) list.push(run);
      else groups.set(key, [run]);
    }

    const findings: AnomalyFinding[] = [];
    for (const key of [...groups.keys()].sort(cmp)) {
      const runs = groups.get(key)!;
      runs.sort((a, b) => a.attempt - b.attempt || a.timestamp - b.timestamp || cmp(a.id, b.id));

      const firstFailIdx = runs.findIndex((r) => r.status === 'fail');
      if (firstFailIdx < 0) continue;
      let passIdx = -1;
      for (let i = firstFailIdx + 1; i < runs.length; i++) {
        if (runs[i]!.status === 'pass') {
          passIdx = i;
          break;
        }
      }
      if (passIdx < 0) continue;

      const firstFail = runs[firstFailIdx]!;
      const pass = runs[passIdx]!;
      const failures = runs.slice(0, passIdx).filter((r) => r.status === 'fail').length;
      const { jobId, commitSha } = firstFail;
      findings.push({
        ruleId: RULE_ID,
        monsterClass: 'banshee',
        severityWeight: SEVERITY_WEIGHT,
        recordIds: runs.map((r) => r.id),
        explanation: `${jobId} failed ${failures} time${failures === 1 ? '' : 's'} on commit ${commitSha} then passed on attempt ${pass.attempt} (${new Date(pass.timestamp).toISOString()}): flaky.`,
        evidence: {
          jobId,
          commitSha,
          failures,
          attempts: runs.length,
          firstFailAt: new Date(firstFail.timestamp).toISOString(),
          passedAt: new Date(pass.timestamp).toISOString(),
        },
      });
    }
    return findings;
  },
};
