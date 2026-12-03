import type { AnomalyFinding, AnomalyRule } from '@specforge/skeleton-core';

export interface RuleRegistryListProps {
  readonly rules: readonly AnomalyRule[];
  readonly findings?: readonly AnomalyFinding[] | undefined;
}

/** Lists the rule-*.ts plugins found by import.meta.glob, with how many findings each produced. */
export function RuleRegistryList({ rules, findings = [] }: RuleRegistryListProps) {
  const counts = new Map<string, number>();
  for (const f of findings) counts.set(f.ruleId, (counts.get(f.ruleId) ?? 0) + 1);

  return (
    <section className="sf-panel" aria-labelledby="sf-rules-heading">
      <h2 id="sf-rules-heading" className="sf-panel__title">
        Auto-discovered rules ({rules.length})
      </h2>
      {rules.length === 0 && (
        <p className="sf-muted">
          0 rules discovered. Add <code>src/rules/rule-*.ts</code> to start hunting.
        </p>
      )}
      <ul className="sf-rule-list">
        {rules.map((rule) => (
          <li key={rule.id}>
            <code>{rule.id}.ts</code>
            <span className="sf-muted"> · {rule.name}</span>
            <span className="sf-chip">{rule.monsterClass}</span>
            <span className="sf-rule-list__count">{counts.get(rule.id) ?? 0} hits</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
