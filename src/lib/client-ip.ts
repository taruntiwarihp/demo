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
