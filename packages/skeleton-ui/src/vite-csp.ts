import type { Plugin } from 'vite';

/**
 * Production Content-Security-Policy for REQ-PRIV-01. `connect-src 'none'`
 * makes the browser itself refuse any fetch/XHR/WebSocket/beacon, so "zero
 * data uploaded" is enforced, not just promised. Applied only to `vite build`
 * because the dev server needs a WebSocket for HMR.
 */
export const STRICT_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "object-src 'none'",
].join('; ');

export function strictCspPlugin(): Plugin {
  return {
    name: 'specforge-strict-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: STRICT_CSP },
          injectTo: 'head-prepend',
        },
      ],
    },
  };
}
