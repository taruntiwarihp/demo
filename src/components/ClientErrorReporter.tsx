'use client';

import { useEffect } from 'react';

/**
 * Reports uncaught browser errors to /api/client-error (2.0 roadmap §17).
 *
 * Client component: it must never import lib/env (CLAUDE.md hard rule 1).
 * At most 3 distinct reports per page load, sent with sendBeacon so it never
 * delays navigation. Errors from browser extensions are ignored.
 */
const MAX_PER_PAGE = 3;

export function ClientErrorReporter() {
  useEffect(() => {
    const seen = new Set<string>();

    const send = (payload: Record<string, unknown>) => {
      const key = String(payload.message);
      if (seen.size >= MAX_PER_PAGE || seen.has(key)) return;
      seen.add(key);
      const body = JSON.stringify({ ...payload, path: location.pathname.slice(0, 300) });
      if (!navigator.sendBeacon?.('/api/client-error', new Blob([body], { type: 'application/json' }))) {
        fetch('/api/client-error', { method: 'POST', body, keepalive: true }).catch(() => {});
      }
    };

    const onError = (e: ErrorEvent) => {
      const source = e.filename ?? '';
      if (/^(chrome|moz|safari)-extension:/.test(source)) return;
      send({
        kind: 'error',
        message: String(e.message).slice(0, 500),
        source: source.slice(0, 300) || undefined,
        line: e.lineno || undefined,
        col: e.colno || undefined,
        stack: e.error instanceof Error ? e.error.stack?.slice(0, 2000) : undefined,
      });
    };

    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason;
      send({
        kind: 'rejection',
        message: (r instanceof Error ? r.message : String(r)).slice(0, 500),
        stack: r instanceof Error ? r.stack?.slice(0, 2000) : undefined,
      });
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  return null;
}
