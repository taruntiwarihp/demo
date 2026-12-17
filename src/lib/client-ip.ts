/**
 * The visitor's address, for rate limits only (never stored raw).
 *
 * The site sits behind Cloudflare, and the host nginx vhost for FactTrail does
 * not restore the real address (EvenStocks' vhost does, FactTrail's does not),
 * so X-Real-IP is a Cloudflare edge. CF-Connecting-IP is the visitor.
 */
export function clientIp(h: Headers): string {
  return (
    h.get('cf-connecting-ip') ??
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    h.get('x-real-ip') ??
    'unknown'
  );
}

/**
 * Release smoke tests run against the live site with the cookie `ft_smoke=1`
 * (tests/playwright.config.ts). Such requests skip the writes that would
 * otherwise pollute live data: search_log / query_routes, error_reports.
 * Anyone can set it, but it can only turn a write off, never on.
 * A cookie, not a custom header: a header also goes to cross-origin requests
 * (map tiles) and forces a CORS preflight the tile server rejects.
 */
export function isSmoke(h: Headers): boolean {
  return /(?:^|;\s*)ft_smoke=1(?:;|$)/.test(h.get('cookie') ?? '');
}

/** isSmoke() for code with no request at hand; outside a request it is false. */
export async function isSmokeRequest(): Promise<boolean> {
  try {
    const { headers } = await import('next/headers');
    return isSmoke(await headers());
  } catch {
    return false;
  }
}
