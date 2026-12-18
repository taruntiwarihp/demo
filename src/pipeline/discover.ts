/**
 * Place discovery (roadmap Phase 4, wave 0): code, no model.
 *
 * For a target city, ask the Wikidata Query Service (CC0) for notable places
 * within the city radius, keep the classes a traveller visits (forts, palaces,
 * temples, mosques, museums, stepwells, ghats, gardens, lakes, markets,
 * beaches …), rank them by sitelink count and propose the top N as DRAFT
 * entries. This file is pure (no network, no database) so it is unit-tested
 * with fixture JSON; scripts/discover-places.ts does the fetching and writing.
 *
 * Nothing found here is published: entries start in state `research` and go
 * through the content pipeline and an editor like everything else.
 */
import { haversineKm, normalise } from './text.ts';

export interface ClassInfo { category: 'places' | 'culture'; typeKey: string; typeLabel: string }

/**
 * Wikidata classes we keep, most specific first: an item that is both a
 * "Hindu temple" and a "structure of worship" is labelled by the first match.
 * Ids checked against the Wikidata API on 2026-12-17. Places of worship and
 * museums are `culture`; everything else is `places`.
 */
export const CLASS_MAP: [string, ClassInfo][] = [
  ['Q1473950', { category: 'places', typeKey: 'stepwell', typeLabel: 'Stepwell' }],
  ['Q1010155', { category: 'places', typeKey: 'ghat', typeLabel: 'Ghat' }],
  ['Q57831', { category: 'places', typeKey: 'fort', typeLabel: 'Fort' }],
  ['Q1785071', { category: 'places', typeKey: 'fort', typeLabel: 'Fort' }],
  ['Q23413', { category: 'places', typeKey: 'fort', typeLabel: 'Fort' }],
  ['Q57821', { category: 'places', typeKey: 'fort', typeLabel: 'Fort' }],
  ['Q4156067', { category: 'places', typeKey: 'palace', typeLabel: 'Palace' }],
  ['Q16560', { category: 'places', typeKey: 'palace', typeLabel: 'Palace' }],
  ['Q7882520', { category: 'places', typeKey: 'palace', typeLabel: 'Haveli' }],
  ['Q162875', { category: 'places', typeKey: 'monument', typeLabel: 'Mausoleum' }],
  ['Q381885', { category: 'places', typeKey: 'monument', typeLabel: 'Tomb' }],
  ['Q82117', { category: 'places', typeKey: 'monument', typeLabel: 'Gate' }],
  ['Q575759', { category: 'places', typeKey: 'monument', typeLabel: 'Memorial' }],
  ['Q5003624', { category: 'places', typeKey: 'monument', typeLabel: 'Memorial' }],
  ['Q839954', { category: 'places', typeKey: 'monument', typeLabel: 'Archaeological site' }],
  ['Q109607', { category: 'places', typeKey: 'monument', typeLabel: 'Ruins' }],
  ['Q12518', { category: 'places', typeKey: 'monument', typeLabel: 'Tower' }],
  ['Q4989906', { category: 'places', typeKey: 'monument', typeLabel: 'Monument' }],
  ['Q167346', { category: 'places', typeKey: 'park', typeLabel: 'Botanical garden' }],
  ['Q46169', { category: 'places', typeKey: 'park', typeLabel: 'National park' }],
  ['Q43501', { category: 'places', typeKey: 'park', typeLabel: 'Zoo' }],
  ['Q1107656', { category: 'places', typeKey: 'park', typeLabel: 'Garden' }],
  ['Q22698', { category: 'places', typeKey: 'park', typeLabel: 'Park' }],
  ['Q23397', { category: 'places', typeKey: 'lake', typeLabel: 'Lake' }],
  ['Q131681', { category: 'places', typeKey: 'lake', typeLabel: 'Lake' }],
  ['Q34038', { category: 'places', typeKey: 'waterfall', typeLabel: 'Waterfall' }],
  ['Q40080', { category: 'places', typeKey: 'beach', typeLabel: 'Beach' }],
  ['Q219760', { category: 'places', typeKey: 'market', typeLabel: 'Bazaar' }],
  ['Q37654', { category: 'places', typeKey: 'market', typeLabel: 'Market' }],
  ['Q132510', { category: 'places', typeKey: 'market', typeLabel: 'Market' }],
  ['Q2319498', { category: 'places', typeKey: 'landmark', typeLabel: 'Landmark' }],
  ['Q570116', { category: 'places', typeKey: 'landmark', typeLabel: 'Landmark' }],
  ['Q842402', { category: 'culture', typeKey: 'temple', typeLabel: 'Temple' }],
  ['Q2613100', { category: 'culture', typeKey: 'temple', typeLabel: 'Jain temple' }],
  ['Q5393308', { category: 'culture', typeKey: 'temple', typeLabel: 'Buddhist temple' }],
  ['Q21550442', { category: 'culture', typeKey: 'temple', typeLabel: 'Cave temple' }],
  ['Q115278', { category: 'culture', typeKey: 'temple', typeLabel: 'Fire temple' }],
  ['Q32815', { category: 'culture', typeKey: 'mosque', typeLabel: 'Mosque' }],
  ['Q2639699', { category: 'culture', typeKey: 'shrine', typeLabel: 'Dargah' }],
  ['Q337986', { category: 'culture', typeKey: 'gurdwara', typeLabel: 'Gurdwara' }],
  ['Q2977', { category: 'culture', typeKey: 'church', typeLabel: 'Cathedral' }],
  ['Q163687', { category: 'culture', typeKey: 'church', typeLabel: 'Basilica' }],
  ['Q16970', { category: 'culture', typeKey: 'church', typeLabel: 'Church' }],
  ['Q34627', { category: 'culture', typeKey: 'synagogue', typeLabel: 'Synagogue' }],
  ['Q180987', { category: 'culture', typeKey: 'monument', typeLabel: 'Stupa' }],
  ['Q844619', { category: 'culture', typeKey: 'monastery', typeLabel: 'Monastery' }],
  ['Q44613', { category: 'culture', typeKey: 'monastery', typeLabel: 'Monastery' }],
  ['Q207694', { category: 'culture', typeKey: 'museum', typeLabel: 'Art museum' }],
  ['Q33506', { category: 'culture', typeKey: 'museum', typeLabel: 'Museum' }],
  // Generic "temple" is a superclass of church building and others: it comes after them.
  ['Q44539', { category: 'culture', typeKey: 'temple', typeLabel: 'Temple' }],
  ['Q697295', { category: 'culture', typeKey: 'shrine', typeLabel: 'Shrine' }],
  ['Q24398318', { category: 'culture', typeKey: 'shrine', typeLabel: 'Place of worship' }],
  ['Q1370598', { category: 'culture', typeKey: 'shrine', typeLabel: 'Place of worship' }],
];

/**
 * Wave 1 (UAE, Thailand, Singapore, Vietnam): classes a visitor goes to there
 * that the India list leaves out (Burj Khalifa is a skyscraper, Ha Long Bay a
 * bay, Hoi An an old town). Appended AFTER the India list, so they never relabel
 * an item the India list already matches; India discovery does not use them, so
 * a re-run for India finds exactly what it found before. Ids checked against the
 * Wikidata API on 2026-12-18.
 */
export const WAVE1_EXTRA_CLASSES: [string, ClassInfo][] = [
  ['Q199451', { category: 'culture', typeKey: 'temple', typeLabel: 'Pagoda' }],
  ['Q676050', { category: 'places', typeKey: 'landmark', typeLabel: 'Old town' }],
  ['Q15243209', { category: 'places', typeKey: 'landmark', typeLabel: 'Historic district' }],
  ['Q1440300', { category: 'places', typeKey: 'landmark', typeLabel: 'Observation tower' }],
  ['Q12280', { category: 'places', typeKey: 'landmark', typeLabel: 'Bridge' }],
  ['Q483453', { category: 'places', typeKey: 'landmark', typeLabel: 'Fountain' }],
  ['Q2281788', { category: 'places', typeKey: 'park', typeLabel: 'Aquarium' }],
  ['Q2416723', { category: 'places', typeKey: 'park', typeLabel: 'Theme park' }],
  ['Q194195', { category: 'places', typeKey: 'park', typeLabel: 'Amusement park' }],
  ['Q39594', { category: 'places', typeKey: 'beach', typeLabel: 'Bay' }],
  ['Q23442', { category: 'places', typeKey: 'beach', typeLabel: 'Island' }],
  ['Q35509', { category: 'places', typeKey: 'landmark', typeLabel: 'Cave' }],
  ['Q31374404', { category: 'places', typeKey: 'market', typeLabel: 'Shopping mall' }],
  ['Q11315', { category: 'places', typeKey: 'market', typeLabel: 'Shopping centre' }],
];

/**
 * Wave 1 leaves these out: a shipwreck (HMS Stoic off Phuket) or an office
 * tower is not somewhere a visitor goes. Skyscrapers are not in the wave 1
 * list at all for the same reason; the ones people visit (Burj Khalifa) are
 * also landmarks or observation towers in Wikidata.
 */
export const WAVE1_EXCLUDE_CLASSES = ['Q852190', 'Q1021645'];

/** At most this many entries of one type per city in wave 1 (Da Nang has a dozen bridges). */
export const WAVE1_MAX_PER_TYPE = 4;

/** The class list a wave uses: India's for wave 0, India's plus the wave 1 additions after it. */
export function classMapFor(wave: number | undefined): [string, ClassInfo][] {
  return wave && wave >= 1 ? [...CLASS_MAP, ...WAVE1_EXTRA_CLASSES] : CLASS_MAP;
}

const CLASS_RANK = new Map(CLASS_MAP.map(([q], i) => [q, i]));
const CLASS_INFO = new Map(CLASS_MAP);

/** Discovery radius by population when the city list gives none. */
export function radiusFor(population: number | null | undefined, override?: number): number {
  if (override && override > 0) return override;
  const p = population ?? 0;
  if (p >= 3_000_000) return 15;
  if (p >= 1_000_000) return 12;
  if (p >= 300_000) return 9;
  if (p >= 100_000) return 7;
  return 6;
}

/**
 * One query per city. `wdt:P279?` also matches an instance of a direct
 * subclass ("Shiva temple" → Hindu temple). An English Wikipedia article is
 * required: it is the research text the pipeline later reads, and a fair
 * notability floor. Demolished or dissolved items (P576) are left out.
 */
export function buildSparql(
  center: { lat: number; lon: number }, radiusKm: number, limit = 300,
  classMap: [string, ClassInfo][] = CLASS_MAP, exclude: string[] = [],
): string {
  const classes = classMap.map(([q]) => `wd:${q}`).join(' ');
  const excluded = exclude.length
    ? `\n  FILTER NOT EXISTS { ?item wdt:P31/wdt:P279? ?no . VALUES ?no { ${exclude.map((q) => `wd:${q}`).join(' ')} } }`
    : '';
  return `SELECT ?item ?itemLabel ?coord ?links ?class ?image ?article WHERE {
  SERVICE wikibase:around {
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:center "Point(${center.lon} ${center.lat})"^^geo:wktLiteral .
    bd:serviceParam wikibase:radius "${radiusKm}" .
  }
  ?item wdt:P31 ?inst .
  ?inst wdt:P279? ?class .
  VALUES ?class { ${classes} }
  FILTER NOT EXISTS { ?item wdt:P576 ?ended . }${excluded}
  ?item wikibase:sitelinks ?links .
  ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> .
  OPTIONAL { ?item wdt:P18 ?image . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
ORDER BY DESC(?links)
LIMIT ${limit}`;
}

export interface DiscoveredItem {
  qid: string;
  name: string;
  lat: number;
  lon: number;
  sitelinks: number;
  info: ClassInfo;
  /** Commons file name of the item's P18 image, when it has one. */
  imageFile: string | null;
  enwiki: string | null;
}

interface Binding { type: string; value: string }
export interface SparqlJson { results?: { bindings?: Record<string, Binding | undefined>[] } }

/** "Point(78.0421 27.175)" → { lat, lon } */
export function parsePoint(wkt: string): { lat: number; lon: number } | null {
  const m = wkt.match(/Point\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)/i);
  if (!m) return null;
  const lon = Number(m[1]);
  const lat = Number(m[2]);
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
}

/** "http://commons.wikimedia.org/wiki/Special:FilePath/Taj%20Mahal.jpg" → "Taj Mahal.jpg" */
export function commonsFileName(url: string | undefined): string | null {
  if (!url) return null;
  const m = url.match(/Special:FilePath\/(.+)$/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]!).replace(/_/g, ' '); } catch { return null; }
}

/** Rows (one per item × class × image) → one item each, with its most specific class. */
export function parseSparql(json: SparqlJson, classMap?: [string, ClassInfo][]): DiscoveredItem[] {
  const rankOf = classMap ? new Map(classMap.map(([q], i) => [q, i])) : CLASS_RANK;
  const infoOf = classMap ? new Map(classMap) : CLASS_INFO;
  const byId = new Map<string, DiscoveredItem & { rank: number }>();
  for (const b of json.results?.bindings ?? []) {
    const qid = b.item?.value.match(/(Q\d+)$/)?.[1];
    const cls = b.class?.value.match(/(Q\d+)$/)?.[1];
    const pt = b.coord ? parsePoint(b.coord.value) : null;
    const name = b.itemLabel?.value?.trim();
    if (!qid || !cls || !pt || !name) continue;
    // No English label: the label service echoes the id back.
    if (/^Q\d+$/.test(name)) continue;
    const info = infoOf.get(cls);
    if (!info) continue;
    const rank = rankOf.get(cls)!;
    const links = Number(b.links?.value ?? 0) || 0;
    const enwiki = b.article?.value ? decodeURIComponent(b.article.value.replace(/^https?:\/\/en\.wikipedia\.org\/wiki\//, '')).replace(/_/g, ' ') : null;
    const cur = byId.get(qid);
    if (!cur) {
      byId.set(qid, { qid, name, lat: pt.lat, lon: pt.lon, sitelinks: links, info, imageFile: commonsFileName(b.image?.value), enwiki, rank });
      continue;
    }
    if (rank < cur.rank) { cur.rank = rank; cur.info = info; }
    if (!cur.imageFile) cur.imageFile = commonsFileName(b.image?.value);
    cur.sitelinks = Math.max(cur.sitelinks, links);
  }
  return [...byId.values()].map(({ rank: _r, ...item }) => item);
}

/** Comparable form of a place name: "Humayun’s Tomb" = "humayuns tomb". */
export function nameKey(s: string): string {
  return normalise(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Items linked from fewer wikis than this are too thin to research (one short article at most). */
export const MIN_SITELINKS = 2;

/**
 * Two records of one place: "Qutb Minar" and "Qutb Minar complex" a few metres
 * apart. Same spot (50 m), or close (400 m) with one name the start of the other.
 */
export function samePlace(a: { name: string; lat: number | null; lon: number | null }, b: { name: string; lat: number | null; lon: number | null }): boolean {
  if (a.lat == null || a.lon == null || b.lat == null || b.lon == null) return false;
  const km = haversineKm({ lat: a.lat, lon: a.lon }, { lat: b.lat, lon: b.lon });
  if (km <= 0.05) return true;
  if (km > 0.4) return false;
  const ka = nameKey(a.name);
  const kb = nameKey(b.name);
  return !!ka && !!kb && (`${ka} `.startsWith(`${kb} `) || `${kb} `.startsWith(`${ka} `));
}

/** Inside the radius, best-linked first, one item per name and per spot, top `n`. Ties break on the id so a re-run picks the same set. */
export function pickTop(
  items: DiscoveredItem[], center: { lat: number; lon: number }, radiusKm: number, n: number,
  opts: { maxPerType?: number; cityName?: string } = {},
): DiscoveredItem[] {
  const seen = new Set<string>();
  const perType = new Map<string, number>();
  // Wave 1: the city's own island ("Singapore Island", "Phuket") is the city, not a place in it.
  const cityKey = opts.cityName ? nameKey(opts.cityName) : null;
  const isTheCity = (k: string) => !!cityKey && (k === cityKey || k === `${cityKey} island`);
  const out: DiscoveredItem[] = [];
  const sorted = [...items].sort((a, b) => b.sitelinks - a.sitelinks || Number(a.qid.slice(1)) - Number(b.qid.slice(1)));
  for (const it of sorted) {
    if (out.length >= n) break;
    if (it.sitelinks < MIN_SITELINKS) continue;
    if (haversineKm(center, it) > radiusKm + 0.05) continue;
    const k = nameKey(it.name);
    if (!k || seen.has(k)) continue;
    if (isTheCity(k)) continue;
    if (out.some((o) => samePlace(o, it))) continue;
    if (opts.maxPerType && (perType.get(it.info.typeLabel) ?? 0) >= opts.maxPerType) continue;
    perType.set(it.info.typeLabel, (perType.get(it.info.typeLabel) ?? 0) + 1);
    seen.add(k);
    out.push(it);
  }
  return out;
}

export interface ExistingEntity {
  id: number; cityId: number | null; name: string; aliases: string[]; wikidataId: string | null; state: string;
  lat?: number | null; lon?: number | null;
}

export type PlanAction =
  | { kind: 'create'; item: DiscoveredItem }
  | { kind: 'skip'; item: DiscoveredItem; entityId: number; why: 'wikidata id' | 'name in city' | 'same place in city' }
  | { kind: 'link'; item: DiscoveredItem; entityId: number };

/**
 * Idempotency: an item already stored (same Wikidata id anywhere, or the same
 * name in the same city) is never created twice. An unpublished entry with
 * that name but no id gets the id (`link`); a published row is never touched.
 */
export function planDiscovery(items: DiscoveredItem[], cityId: number, existing: ExistingEntity[]): PlanAction[] {
  const byQid = new Map<string, ExistingEntity>();
  const byName = new Map<string, ExistingEntity>();
  for (const e of existing) {
    if (e.wikidataId) byQid.set(e.wikidataId, e);
    if (e.cityId === cityId) for (const n of [e.name, ...e.aliases]) byName.set(nameKey(n), e);
  }
  return items.map((item): PlanAction => {
    const q = byQid.get(item.qid);
    if (q) return { kind: 'skip', item, entityId: q.id, why: 'wikidata id' };
    const n = byName.get(nameKey(item.name));
    if (n) {
      return !n.wikidataId && n.state !== 'published'
        ? { kind: 'link', item, entityId: n.id }
        : { kind: 'skip', item, entityId: n.id, why: 'name in city' };
    }
    const near = existing.find((e) => e.cityId === cityId && [e.name, ...e.aliases]
      .some((nm) => samePlace({ name: nm, lat: e.lat ?? null, lon: e.lon ?? null }, item)));
    if (near) return { kind: 'skip', item, entityId: near.id, why: 'same place in city' };
    return { kind: 'create', item };
  });
}

/** A slug unique within (city, category): "jama-masjid", then "jama-masjid-2". */
export function uniqueSlug(base: string, taken: Set<string>): string {
  const root = base || 'place';
  if (!taken.has(root)) return root;
  for (let i = 2; ; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
}

export function slugify(input: string): string {
  return input.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}
