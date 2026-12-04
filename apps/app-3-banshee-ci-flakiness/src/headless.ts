import { parseEventJsonl, type HeadlessApp } from '@specforge/skeleton-ui';
import sample from './fixtures/sample.jsonl?raw';
import { discoverDomainRules } from './rules/registry';

/** Entry point for the SpecForge MCP server: the rules, parser and sample the page uses (spec 05 §3.4). */
export const app: HeadlessApp = {
  slug: 'app-3-banshee-ci-flakiness',
  rules: discoverDomainRules(),
  parse: ({ primary }) => parseEventJsonl(primary),
  fixture: () => ({ primary: sample }),
};
