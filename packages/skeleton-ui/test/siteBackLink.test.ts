import { describe, expect, it } from 'vitest';
import { SITE_ROOT_META, siteRootHref } from '../src/SiteBackLink';

const docWith = (content: string | null) => ({
  querySelector: (selector: string) =>
    selector === `meta[name="${SITE_ROOT_META}"]` && content !== null ? ({ getAttribute: () => content } as unknown as Element) : null,
});

describe('siteRootHref (spec 06 REQ-LAND-06)', () => {
  it('returns the landing URL only for the exact value build-site writes', () => {
    expect(siteRootHref(docWith('../'))).toBe('../');
    expect(siteRootHref(docWith(null))).toBeNull();
    expect(siteRootHref(docWith('https://example.com/'))).toBeNull();
    expect(siteRootHref(docWith('javascript:alert(1)'))).toBeNull();
    expect(siteRootHref(undefined)).toBeNull();
  });
});
