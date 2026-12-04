import { useMemo } from 'react';

/** Meta tag that `scripts/build-site.mjs` adds to each app copied into the static site. */
export const SITE_ROOT_META = 'specforge-site-root';

/**
 * The landing page's relative URL when the app is served from the assembled
 * site, or null when it runs on its own (local `vite preview`). Only the exact
 * value build-site writes is accepted.
 */
export function siteRootHref(doc: Pick<Document, 'querySelector'> | undefined = typeof document === 'undefined' ? undefined : document): string | null {
  const content = doc?.querySelector(`meta[name="${SITE_ROOT_META}"]`)?.getAttribute('content');
  return content === '../' ? content : null;
}

/** `← All apps` link back to the landing page (spec 06 REQ-LAND-06). Renders nothing outside the static site. */
export function SiteBackLink() {
  const href = useMemo(() => siteRootHref(), []);
  if (href === null) return null;
  return (
    <a className="sf-back" href={href}>
      <span aria-hidden="true">← </span>All apps
    </a>
  );
}
