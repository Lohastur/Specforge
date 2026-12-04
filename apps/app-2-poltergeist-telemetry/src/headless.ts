import type { HeadlessApp } from '@specforge/skeleton-ui';
import { createTelemetryFixture } from './fixtures/seededFixture';
import { parseTelemetryJsonl } from './parsers/jsonlParser';
import { discoverDomainRules } from './rules/registry';
import { windowAt } from './stream/replay';

/** Entry point for the SpecForge MCP server: the rules, parser, window and fixture the page uses (spec 05 §3.4). */
export const app: HeadlessApp = {
  slug: 'app-2-poltergeist-telemetry',
  rules: discoverDomainRules(),
  parse: ({ primary }) => parseTelemetryJsonl(primary),
  // Same window the replay evaluates after "Skip to end": the last WINDOW_LIMIT events in stream order.
  window: (records) => windowAt(records, records.length),
  fixture: () => ({ primary: createTelemetryFixture() }),
};
