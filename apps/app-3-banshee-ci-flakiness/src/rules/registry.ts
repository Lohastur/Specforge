import { compareStrings, type AnomalyRule } from '@specforge/skeleton-core';

interface RuleModule {
  readonly default?: AnomalyRule;
  readonly rule?: AnomalyRule;
}

// REQ-AUTO-01: dropping a new rule-*.ts file here is all it takes to register it.
const modules = import.meta.glob<RuleModule>('./rule-*.ts', { eager: true });

export function discoverDomainRules(): readonly AnomalyRule[] {
  return Object.entries(modules)
    .sort(([pathA], [pathB]) => compareStrings(pathA, pathB))
    .map(([, mod]) => mod.rule ?? mod.default)
    .filter((r): r is AnomalyRule => r !== undefined);
}
