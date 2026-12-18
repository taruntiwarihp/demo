/**
 * Collector: code, no model. Fetches only what we are allowed to:
 *  - Wikidata (CC0) entity JSON → structured claims, turned into candidates here
 *  - Wikipedia / Wikivoyage plain text (CC BY-SA) → research input only
 *  - official URLs already attached to the entity in `sources`, if robots.txt allows
 * Never Google, Tripadvisor, Zomato or Booking (roadmap §3.6).
 */
import { haversineKm, hashOf } from './text.ts';

export const USER_AGENT = process.env.PIPELINE_USER_AGENT
  || 'FactTrailBot/0.1 (+https://facttrailfacts.com/about; research fetches, low rate)';
const BLOCKED_HOSTS = /(^|\.)(google\.[a-z.]+|tripadvisor\.[a-z.]+|zomato\.com|booking\.com)$/i;
const MAX_BYTES = 2_000_000;
const DOC_CHARS = 20_000;

export interface FetchedDoc {
  kind: 'wikidata' | 'wikipedia' | 'wikivoyage' | 'official';
  url: string;
  title: string;
  licence: string;
  researchOnly: boolean;
  text: string;
  contentHash: string;
  sourceId?: number;
  tier?: number;
}

export interface CodeCandidate { type: string; key: string; value: string; quote: string }

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export async function getText(url: string, f: Fetcher, accept = 'text/html,application/json'): Promise<string> {
  const host = new URL(url).hostname;
  if (BLOCKED_HOSTS.test(host)) throw new Error(`${host} is never fetched`);
  const res = await f(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: accept },
    signal: AbortSignal.timeout(15_000),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new Error(`${url} is over ${MAX_BYTES} bytes`);
  return new TextDecoder().decode(buf);
}

/* ── robots.txt (the subset that matters: User-agent * and ours, Disallow) ─ */

/** `path` is the URL's path plus its query string, as robots rules see it. */
export function robotsAllows(robots: string, path: string, agent = 'facttrailbot'): boolean {
  const groups: { agents: string[]; disallow: string[]; allow: string[] }[] = [];
  let cur: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const line of robots.split(/\r?\n/)) {
    const m = line.replace(/#.*/, '').trim().match(/^([\w-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const field = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (field === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], disallow: [], allow: [] }; groups.push(cur); }
      cur.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (field === 'disallow' && value) cur.disallow.push(value);
    if (field === 'allow' && value) cur.allow.push(value);
  }
  const mine = groups.find((g) => g.agents.some((a) => agent.startsWith(a) && a !== '*'))
    ?? groups.find((g) => g.agents.includes('*'));
  if (!mine) return true;
  // Google's rules: '*' matches any run of characters, a trailing '$' anchors the end.
  const match = (rule: string) => {
    const anchored = rule.endsWith('$');
    const body = (anchored ? rule.slice(0, -1) : rule).replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path);
  };
  const dis = Math.max(-1, ...mine.disallow.filter(match).map((r) => r.length));
  const al = Math.max(-1, ...mine.allow.filter(match).map((r) => r.length));
  return dis < 0 || al >= dis;
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

export async function fetchOfficial(
  src: { id: number; url: string; title: string; licence: string | null; tier: number },
  f: Fetcher = fetch,
): Promise<FetchedDoc> {
  const u = new URL(src.url);
  let robots = '';
  try { robots = await getText(`${u.origin}/robots.txt`, f, 'text/plain'); } catch { robots = ''; }
  if (!robotsAllows(robots, (u.pathname || '/') + u.search)) throw new Error(`robots.txt disallows ${u.pathname}${u.search}`);
  const text = htmlToText(await getText(src.url, f)).slice(0, DOC_CHARS);
  if (text.length < 200) throw new Error(`${src.url} has almost no text (${text.length} chars)`);
  return {
    kind: 'official', url: src.url, title: src.title, licence: src.licence ?? 'unknown',
    researchOnly: false, text, contentHash: hashOf(text), sourceId: src.id || undefined, tier: src.tier,
  };
}

/* ── Wikidata ─────────────────────────────────────────────────────────────── */

interface WdSnak { mainsnak?: { datavalue?: { value?: unknown } } }
interface WdEntity {
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  claims?: Record<string, WdSnak[]>;
  sitelinks?: Record<string, { title: string }>;
}

function claimValues(e: WdEntity, prop: string): unknown[] {
  return (e.claims?.[prop] ?? []).map((c) => c.mainsnak?.datavalue?.value).filter((v) => v != null);
}

async function wdLabels(ids: string[], f: Fetcher): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.slice(0, 40).join('|')}&props=labels&languages=en&format=json`;
  const data = JSON.parse(await getText(url, f, 'application/json')) as { entities?: Record<string, WdEntity> };
  const out: Record<string, string> = {};
  for (const [id, ent] of Object.entries(data.entities ?? {})) {
    const l = ent.labels?.en?.value;
    if (l) out[id] = l;
  }
  return out;
}

export interface WikidataResult {
  qid: string;
  label: string;
  coord: { lat: number; lon: number } | null;
  doc: FetchedDoc;
  candidates: CodeCandidate[];
  enwiki: string | null;
  enwikivoyage: string | null;
}

/** Turns a Wikidata item into a short text document and code-made candidates,
 *  each quoting the line of that document it came from. */
export async function fetchWikidata(qid: string, f: Fetcher = fetch): Promise<WikidataResult> {
  if (!/^Q\d+$/.test(qid)) throw new Error(`bad Wikidata id ${qid}`);
  const url = `https://www.wikidata.org/wiki/Special:EntityData/${qid}.json`;
  const data = JSON.parse(await getText(url, f, 'application/json')) as { entities?: Record<string, WdEntity> };
  const e = data.entities?.[qid] ?? Object.values(data.entities ?? {})[0];
  if (!e) throw new Error(`Wikidata returned no entity for ${qid}`);
  const label = e.labels?.en?.value ?? qid;

  const lines: string[] = [`Wikidata ${qid}: ${label}.`];
  const candidates: CodeCandidate[] = [];
  const desc = e.descriptions?.en?.value;
  if (desc) lines.push(`Description: ${desc}.`);

  const coord = claimValues(e, 'P625')[0] as { latitude?: number; longitude?: number } | undefined;
  if (coord?.latitude != null && coord.longitude != null) {
    const v = `${coord.latitude.toFixed(5)},${coord.longitude.toFixed(5)}`;
    const line = `Coordinates: ${v}.`;
    lines.push(line);
    candidates.push({ type: 'coordinates', key: 'coordinates', value: v, quote: line });
  }
  const inception = claimValues(e, 'P571')[0] as { time?: string; precision?: number } | undefined;
  const year = inception?.time?.match(/^([+-])0*(\d{1,4})-/);
  if (year && year[1] === '+') {
    const line = `Inception: ${year[2]}.`;
    lines.push(line);
    candidates.push({ type: 'history', key: 'inception_year', value: `Dates from ${year[2]}`, quote: line });
  }
  const refIds = [...claimValues(e, 'P1435'), ...claimValues(e, 'P31')]
    .map((v) => (v as { id?: string }).id).filter((x): x is string => !!x);
  const labels = await wdLabels([...new Set(refIds)], f);
  const heritage = claimValues(e, 'P1435').map((v) => labels[(v as { id: string }).id]).filter(Boolean) as string[];
  if (heritage.length) {
    const line = `Heritage designation: ${heritage.join('; ')}.`;
    lines.push(line);
    heritage.forEach((h, i) => candidates.push({
      type: 'designation', key: i === 0 ? 'heritage_designation' : `heritage_designation_${i + 1}`, value: h, quote: line,
    }));
  }
  const kinds = claimValues(e, 'P31').map((v) => labels[(v as { id: string }).id]).filter(Boolean) as string[];
  if (kinds.length) lines.push(`Instance of: ${kinds.join('; ')}.`);
  const site = claimValues(e, 'P856')[0];
  if (typeof site === 'string') {
    const line = `Official website: ${site}`;
    lines.push(line);
    candidates.push({ type: 'website', key: 'official_website', value: site, quote: line });
  }

  const text = lines.join('\n');
  return {
    doc: {
      kind: 'wikidata', url: `https://www.wikidata.org/wiki/${qid}`, title: `Wikidata ${qid}`,
      licence: 'CC0', researchOnly: false, text, contentHash: hashOf(text), tier: 4,
    },
    qid,
    label,
    coord: coord?.latitude != null && coord.longitude != null ? { lat: coord.latitude, lon: coord.longitude } : null,
    candidates,
    enwiki: e.sitelinks?.enwiki?.title ?? null,
    enwikivoyage: e.sitelinks?.enwikivoyage?.title ?? null,
  };
}

/**
 * Is this Wikidata item really our entity? The seed data carried ids that
 * point at a Russian village and at mainland South-East Asia, so an id is
 * trusted only when the item's coordinates sit within `maxKm` of ours, or —
 * when it has none — its label matches the name.
 */
export function wikidataMatches(
  wd: { label: string; coord: { lat: number; lon: number } | null },
  entity: { name: string; aliases: string[]; lat: number | null; lon: number | null },
  maxKm = 3,
): { ok: boolean; why: string } {
  if (wd.coord && entity.lat != null && entity.lon != null) {
    const km = haversineKm(wd.coord, { lat: entity.lat, lon: entity.lon });
    return km <= maxKm
      ? { ok: true, why: `${km.toFixed(1)} km from our point` }
      : { ok: false, why: `"${wd.label}" is ${Math.round(km)} km from our point` };
  }
  const n = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const names = [entity.name, ...entity.aliases].map(n);
  return names.includes(n(wd.label))
    ? { ok: true, why: 'label matches the name' }
    : { ok: false, why: `label "${wd.label}" does not match and there are no coordinates to compare` };
}

/** Look an entity up by name and keep the first hit that passes wikidataMatches. */
export async function searchWikidata(
  entity: { name: string; aliases: string[]; lat: number | null; lon: number | null },
  f: Fetcher = fetch,
): Promise<string | null> {
  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&language=en&type=item&limit=5&format=json&search=${encodeURIComponent(entity.name)}`;
  const data = JSON.parse(await getText(url, f, 'application/json')) as { search?: { id: string }[] };
  const ids = (data.search ?? []).map((s) => s.id).filter((id) => /^Q\d+$/.test(id));
  if (!ids.length) return null;
  const ents = JSON.parse(await getText(
    `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.join('|')}&props=labels|claims&languages=en&format=json`,
    f, 'application/json')) as { entities?: Record<string, WdEntity> };
  for (const id of ids) {
    const e = ents.entities?.[id];
    if (!e) continue;
    const c = claimValues(e, 'P625')[0] as { latitude?: number; longitude?: number } | undefined;
    const coord = c?.latitude != null && c.longitude != null ? { lat: c.latitude, lon: c.longitude } : null;
    if (!coord) continue; // a name match alone is not enough to adopt an id
    if (wikidataMatches({ label: e.labels?.en?.value ?? id, coord }, entity).ok) return id;
  }
  return null;
}

/* ── Wikipedia / Wikivoyage: research input only ─────────────────────────── */

export async function fetchWikiText(
  site: 'en.wikipedia.org' | 'en.wikivoyage.org',
  title: string,
  opts: { mustMention?: string[] } = {},
  f: Fetcher = fetch,
): Promise<FetchedDoc | null> {
  const api = `https://${site}/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(title)}`;
  const data = JSON.parse(await getText(api, f, 'application/json')) as {
    query?: { pages?: Record<string, { title?: string; extract?: string; missing?: string }> };
  };
  const page = Object.values(data.query?.pages ?? {})[0];
  if (!page || page.missing !== undefined || !page.extract) return null;
  let text = page.extract;
  if (opts.mustMention?.length) {
    // A city guide covers many places: keep only the paragraphs about this one.
    const needles = opts.mustMention.map((m) => m.toLowerCase()).filter((m) => m.length > 3);
    text = text.split(/\n+/).filter((p) => needles.some((n) => p.toLowerCase().includes(n))).join('\n');
    if (!text.trim()) return null;
  }
  text = text.slice(0, DOC_CHARS);
  const kind = site === 'en.wikipedia.org' ? 'wikipedia' : 'wikivoyage';
  return {
    kind,
    url: `https://${site}/wiki/${encodeURIComponent((page.title ?? title).replace(/ /g, '_'))}`,
    title: `${kind === 'wikipedia' ? 'Wikipedia' : 'Wikivoyage'} — ${page.title ?? title}`,
    licence: 'CC BY-SA 4.0',
    researchOnly: true,
    text,
    contentHash: hashOf(text),
    tier: 6,
  };
}
