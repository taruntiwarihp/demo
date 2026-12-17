/** Small, boring, shared. Anything that formats for the reader lives here so
 *  "12 Jul 2026" is the same string on a card, a chip and a sitemap. */

const DATE_FMT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

const DATE_SHORT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  return DATE_FMT.format(typeof d === 'string' ? new Date(d) : d);
}

export function formatDateShort(d: Date | string | null | undefined): string {
  if (!d) return '—';
  return DATE_SHORT.format(typeof d === 'string' ? new Date(d) : d);
}

/** Metres in, "700 m" / "2.1 km" out — matching the nearby-list convention. */
export function formatDistance(metres: number | null | undefined): string {
  if (metres == null) return '';
  if (metres < 1000) return `${Math.round(metres / 10) * 10} m`;
  return `${(metres / 1000).toFixed(1)} km`;
}

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Letters that NFKD does not decompose, so the accent strip would delete them
 *  outright: "Đà Nẵng" must become "da nang", not "a nang". Lower case only. */
const FOLD: Record<string, string> = {
  'ß': 'ss', 'đ': 'd', 'ð': 'd', 'ø': 'o', 'ł': 'l', 'æ': 'ae', 'œ': 'oe',
  'þ': 'th', 'ı': 'i', 'ħ': 'h', 'ŧ': 't', 'ŋ': 'ng',
};
const FOLD_RE = new RegExp(`[${Object.keys(FOLD).join('')}]`, 'g');

function foldLetters(s: string): string {
  return s.replace(FOLD_RE, (c) => FOLD[c] ?? c);
}

/**
 * Query normalisation. Used by the gazetteer, the query_route lookup and the
 * search log alike — if these ever diverge, a route stops matching its own
 * cached entry, so there is exactly one implementation.
 * The rupee sign survives because "under ₹200" is a meaningful token.
 */
export function normaliseQuery(input: string): string {
  return foldLetters(input.toLowerCase())
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9₹ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pluralise(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Compact counts for card pills: 1,428 rather than 1428. */
export const numberFmt = new Intl.NumberFormat('en-IN');

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > max * 0.6 ? lastSpace : max).trimEnd()}…`;
}

/** Haversine, metres. Used when seeding the nearby graph. */
export function distanceMetres(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
