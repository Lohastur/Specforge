import type { HeadlessApp } from '@specforge/skeleton-ui';
import { createSpendFixture } from './fixtures/seededFixture';
import { parseSpendInput } from './parsers/parseSpendInput';
import { discoverDomainRules } from './rules/registry';

/** Entry point for the SpecForge MCP server: the rules, parser and fixture the page uses (spec 05 §3.4). */
export const app: HeadlessApp = {
  slug: 'app-1-vampire-spend-slayer',
  rules: discoverDomainRules(),
  parse({ primary, secondary }) {
    const parsed = parseSpendInput({ bankCsv: primary, usageText: secondary ?? '' });
    return { records: parsed.records, warnings: [...parsed.bankWarnings, ...parsed.usageWarnings] };
  },
  fixture() {
    const fixture = createSpendFixture();
    return { primary: fixture.bankCsv, secondary: fixture.usageCsv };
  },
};
