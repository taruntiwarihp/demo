import { distanceMetres } from '@/lib/format';
import { FACT_TYPES, type FactTypeKey } from '@/lib/facts';
import { CATEGORY_META, CATEGORIES } from '@/lib/routes';
import { checkGrounded, makeCiter, sentence, type Citer, type Footnote, type Seg, type Sentence } from '@/lib/ask/cite';
import { liveFacts, type CCity, type CEntity, type CFact, type Corpus } from '@/lib/ask/types';
import { closedDays, hoursSpan } from '@/lib/ask/time';

/* ===========================================================================
   Compare (Phase 5): /compare/{a}-vs-{b}, city vs city or entity vs entity.

   A table of the fact types both sides can have, each cell footnoted, gaps
   shown as "Not verified yet". The summary is a template that states
   differences and never names a winner. A page is indexable only when ten or
   more rows hold checked facts on BOTH sides (and both sides are published,
   which the corpus guarantees); otherwise it is noindex and not in the sitemap.
   =========================================================================== */

export const COMPARE_INDEX_MIN_ROWS = 10;
export const NOT_VERIFIED = 'Not verified yet';

export interface CompareSide {
  kind: 'city' | 'entity';
  id: number;
  slug: string;
  name: string;
  path: string;
  /** "Rajasthan, India" or "Fort in Jaipur". */
  sub: string;
  lat: number | null;
  lon: number | null;
}

export interface CompareCell {
  segs: Seg[];
  factIds: number[];
  empty: boolean;
}

export interface CompareRow {
  group: string;
  label: string;
  a: CompareCell;
  b: CompareCell;
  /** Both cells rest on checked facts: these rows count toward indexing. */
  bothFacts: boolean;
  differs: boolean;
}

export interface CompareResult {
  kind: 'city' | 'entity';
  a: CompareSide;
  b: CompareSide;
  /** The one URL slug for this pair: alphabetical, so a-vs-b and b-vs-a are one page. */
  slug: string;
  rows: CompareRow[];
  summary: Sentence[];
  footnotes: Footnote[];
  factRows: number;
  indexable: boolean;
  distanceKm: number | null;
  factIds: number[];
  grounded: boolean;
}

export type CompareError = { error: 'not_found'; missing: string[] } | { error: 'mismatch' } | { error: 'same' } | { error: 'bad_slug' };

/* ── resolving the URL ───────────────────────────────────────────────────── */

export function pairSlug(a: string, b: string): string {
  return [a, b].sort().join('-vs-');
}

type Resolved = { kind: 'city'; city: CCity } | { kind: 'entity'; entity: CEntity };

function resolveSlug(corpus: Corpus, slug: string, prefer?: 'city' | 'entity'): Resolved | null {
  const city = corpus.cities
    .filter((c) => c.slug === slug)
    .sort((x, y) => Number(y.countrySlug === 'india') - Number(x.countrySlug === 'india'))[0];
  const entity = corpus.entities.filter((e) => e.slug === slug).sort((x, y) => y.popularity - x.popularity)[0];
  if (prefer === 'entity' && entity) return { kind: 'entity', entity };
  if (city) return { kind: 'city', city };
  if (entity) return { kind: 'entity', entity };
  return null;
}

/** "jaipur-vs-udaipur" -> the two sides, or why not. */
export function resolvePair(corpus: Corpus, pair: string): { a: Resolved; b: Resolved } | CompareError {
  const m = pair.toLowerCase().match(/^([a-z0-9-]+?)-vs-([a-z0-9-]+)$/);
  if (!m) return { error: 'bad_slug' };
  const [, sa, sb] = m as unknown as [string, string, string];
  if (sa === sb) return { error: 'same' };
  let a = resolveSlug(corpus, sa);
  let b = resolveSlug(corpus, sb);
  const missing = [!a && sa, !b && sb].filter((x): x is string => !!x);
  if (missing.length) return { error: 'not_found', missing };
  // A slug that is both a city and an entity follows the other side's kind.
  if (a!.kind !== b!.kind) {
    a = resolveSlug(corpus, sa, b!.kind) ?? a;
    b = resolveSlug(corpus, sb, a!.kind) ?? b;
  }
  if (a!.kind !== b!.kind) return { error: 'mismatch' };
  return { a: a!, b: b! };
}

/* ── building the table ──────────────────────────────────────────────────── */

const emptyCell = (): CompareCell => ({ segs: [NOT_VERIFIED], factIds: [], empty: true });
const textCell = (t: string): CompareCell => ({ segs: [t], factIds: [], empty: false });

/** "Name: value[n]; Name: value[n]" for a list of (entity, fact). */
function factsCell(cite: Citer, items: { e: CEntity; f: CFact }[], withName = true, max = 3): CompareCell {
  if (items.length === 0) return emptyCell();
  const segs: Seg[] = [];
  items.slice(0, max).forEach(({ e, f }, i) => {
    if (i > 0) segs.push('; ');
    segs.push(withName ? `${e.name}: ${f.value}` : f.value, cite.fact(e, f));
  });
  if (items.length > max) segs.push(`; and ${items.length - max} more`);
  return { segs, factIds: items.slice(0, max).map((x) => x.f.id), empty: false };
}

const plain = (c: CompareCell) => c.segs.map((s) => (typeof s === 'string' ? s : '')).join('');

function row(group: string, label: string, a: CompareCell, b: CompareCell, factRow: boolean): CompareRow {
  return {
    group, label, a, b,
    bothFacts: factRow && a.factIds.length > 0 && b.factIds.length > 0,
    differs: plain(a) !== plain(b),
  };
}

function cityEntities(corpus: Corpus, city: CCity) {
  return corpus.entities.filter((e) => e.cityId === city.id);
}

/** Every (entity, live fact) of a type in a city, in popularity order. */
function factsOfType(list: CEntity[], type: FactTypeKey, now: Date, where: (e: CEntity, f: CFact) => boolean = () => true) {
  const out: { e: CEntity; f: CFact }[] = [];
  for (const e of list) for (const f of liveFacts(e, now)) if (f.type === type && where(e, f)) out.push({ e, f });
  return out;
}

function extreme(items: { e: CEntity; f: CFact }[], key: (f: CFact) => number | null, dir: 1 | -1) {
  let best: { e: CEntity; f: CFact; k: number } | null = null;
  for (const it of items) {
    const k = key(it.f);
    if (k == null) continue;
    if (!best || (dir === 1 ? k > best.k : k < best.k)) best = { ...it, k };
  }
  return best ? [best] : [];
}

function cityRows(corpus: Corpus, a: CCity, b: CCity, cite: Citer, now: Date): CompareRow[] {
  const ea = cityEntities(corpus, a);
  const eb = cityEntities(corpus, b);
  const both = <T,>(fn: (list: CEntity[], c: CCity) => T): [T, T] => [fn(ea, a), fn(eb, b)];
  const rows: CompareRow[] = [];
  const push = (group: string, label: string, cells: [CompareCell, CompareCell], factRow = true) => {
    if (cells[0].empty && cells[1].empty) return;
    rows.push(row(group, label, cells[0], cells[1], factRow));
  };

  push('Basics', 'Region', both((_, c) => textCell(`${c.regionName}, ${c.countryName}`)), false);
  push('Basics', 'Entries on FactTrail', both((list) => {
    const parts = CATEGORIES.map((k) => [k, list.filter((e) => e.category === k).length] as const)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${n} ${n === 1 ? CATEGORY_META[k].plural.replace(/s$/, '') : CATEGORY_META[k].plural}`);
    return textCell(`${list.length}${parts.length ? `: ${parts.join(', ')}` : ''}`);
  }), false);

  push('When to go', 'Best season (region note)', both((_, c) => {
    const r = corpus.regions.find((x) => x.slug === c.regionSlug && x.countrySlug === c.countrySlug);
    if (!r?.bestSeason) return emptyCell();
    return { segs: [r.bestSeason, cite.region(r)], factIds: [], empty: false };
  }), false);
  push('When to go', 'Festivals and seasons', both((list) => factsCell(cite, factsOfType(list, 'season', now))));

  push('Sights', 'Top places', both((list) => {
    const p = list.filter((e) => e.category === 'places').slice(0, 3).map((e) => e.name);
    return p.length ? textCell(p.join(', ')) : emptyCell();
  }), false);
  push('Sights', 'Longest listed visit', both((list) => factsCell(cite, extreme(factsOfType(list, 'duration', now), (f) => f.numericValue, 1))));
  push('Sights', 'Shortest listed visit', both((list) => factsCell(cite, extreme(factsOfType(list, 'duration', now), (f) => f.numericValue, -1))));
  push('Sights', 'Earliest opening', both((list) => factsCell(cite, extreme(factsOfType(list, 'opening_hours', now), (f) => hoursSpan(f.value).opens, -1))));
  push('Sights', 'Open latest', both((list) => factsCell(cite, extreme(factsOfType(list, 'opening_hours', now), (f) => hoursSpan(f.value).closes, 1))));
  push('Sights', 'Closed one day a week', both((list) => factsCell(cite, factsOfType(list, 'opening_hours', now, (_, f) => closedDays(f.value).length > 0))));
  push('Sights', 'Signature details', both((list) => factsCell(cite, factsOfType(list, 'signature', now, (e) => e.category !== 'food'))));

  push('Getting around', 'Metro access', both((list) => factsCell(cite, factsOfType(list, 'transit', now, (_, f) => /metro/i.test(f.value)))));
  push('Getting around', 'Other transit notes', both((list) => factsCell(cite, factsOfType(list, 'transit', now, (_, f) => !/metro/i.test(f.value)))));

  push('Food', 'Signature dishes', both((list) => factsCell(cite, factsOfType(list, 'signature', now, (e) => e.category === 'food'))));
  push('Food', 'Diet noted', both((list) => factsCell(cite, factsOfType(list, 'veg_status', now))));
  push('Food', 'Food open after 22:00', both((list) =>
    factsCell(cite, factsOfType(list, 'opening_hours', now, (e, f) => e.category === 'food' && (hoursSpan(f.value).closes ?? 0) > 22 * 60))));

  push('Crowds', 'Busy times noted', both((list) => factsCell(cite, factsOfType(list, 'crowd', now), true, 2)));

  push('Trust', 'Live checked facts', both((list) => textCell(String(list.reduce((n, e) => n + liveFacts(e, now).length, 0)))), false);
  return rows;
}

const ENTITY_FACT_ORDER: FactTypeKey[] = [
  'opening_hours', 'duration', 'crowd', 'transit', 'veg_status', 'signature', 'season', 'price', 'accessibility', 'contact',
];

function entityRows(corpus: Corpus, a: CEntity, b: CEntity, cite: Citer, now: Date): CompareRow[] {
  const ca = corpus.cities.find((c) => c.id === a.cityId)!;
  const cb = corpus.cities.find((c) => c.id === b.cityId)!;
  const rows: CompareRow[] = [
    row('Basics', 'Type', textCell(a.typeLabel), textCell(b.typeLabel), false),
    row('Basics', 'City', textCell(ca.name), textCell(cb.name), false),
  ];
  for (const t of ENTITY_FACT_ORDER) {
    const fa = liveFacts(a, now).filter((f) => f.type === t);
    const fb = liveFacts(b, now).filter((f) => f.type === t);
    if (!fa.length && !fb.length) continue;
    rows.push(row(
      'Checked facts', FACT_TYPES[t].label,
      factsCell(cite, fa.map((f) => ({ e: a, f })), false, 2),
      factsCell(cite, fb.map((f) => ({ e: b, f })), false, 2),
      true,
    ));
  }
  rows.push(row('Trust', 'Sources on file', textCell(String(a.sourceIds.length)), textCell(String(b.sourceIds.length)), false));
  return rows;
}

function side(corpus: Corpus, r: Resolved): CompareSide {
  if (r.kind === 'city') {
    const c = r.city;
    return { kind: 'city', id: c.id, slug: c.slug, name: c.name, path: c.path, sub: `${c.regionName}, ${c.countryName}`, lat: c.lat, lon: c.lon };
  }
  const e = r.entity;
  const c = corpus.cities.find((x) => x.id === e.cityId);
  return { kind: 'entity', id: e.id, slug: e.slug, name: e.name, path: e.path, sub: `${e.typeLabel} in ${c?.name ?? ''}`.trim(), lat: e.lat, lon: e.lon };
}

/** "~245 km" straight-line, or null without coordinates. */
export function kmApart(a: { lat: number | null; lon: number | null }, b: { lat: number | null; lon: number | null }): number | null {
  if (a.lat == null || a.lon == null || b.lat == null || b.lon == null) return null;
  const km = distanceMetres({ lat: a.lat, lon: a.lon }, { lat: b.lat, lon: b.lon }) / 1000;
  return km < 10 ? Math.round(km * 10) / 10 : Math.round(km);
}

function listWords(xs: string[]): string {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

function summaryFor(corpus: Corpus, kind: 'city' | 'entity', ra: Resolved, rb: Resolved, sa: CompareSide, sb: CompareSide, rows: CompareRow[], cite: Citer, now: Date, km: number | null): Sentence[] {
  const out: Sentence[] = [];
  const factRows = rows.filter((r) => r.bothFacts).length;
  if (kind === 'city' && ra.kind === 'city' && rb.kind === 'city') {
    const na = cityEntities(corpus, ra.city).length;
    const nb = cityEntities(corpus, rb.city).length;
    out.push(sentence(`${sa.name} has ${na} ${na === 1 ? 'entry' : 'entries'} on FactTrail, and ${sb.name} has ${nb}.`));
    const r1 = corpus.regions.find((x) => x.slug === ra.city.regionSlug && x.countrySlug === ra.city.countrySlug);
    const r2 = corpus.regions.find((x) => x.slug === rb.city.regionSlug && x.countrySlug === rb.city.countrySlug);
    if (r1?.bestSeason && r2?.bestSeason) {
      if (r1.slug === r2.slug) out.push(sentence(`Both are in ${r1.name}, whose listed best season is ${r1.bestSeason}.`, cite.region(r1)));
      else if (r1.bestSeason === r2.bestSeason) {
        out.push(sentence(`${r1.name} lists ${r1.bestSeason} as its best season.`, cite.region(r1)));
        out.push(sentence(`${r2.name} lists ${r2.bestSeason} as well.`, cite.region(r2)));
      } else {
        out.push(sentence(`${r1.name} lists ${r1.bestSeason} as its best season.`, cite.region(r1)));
        out.push(sentence(`${r2.name} lists ${r2.bestSeason}.`, cite.region(r2)));
      }
    }
    if (km !== null) out.push(sentence(`The two cities are ~${km} km apart in a straight line.`));
  } else if (ra.kind === 'entity' && rb.kind === 'entity') {
    out.push(sentence(`${sa.name} is a ${ra.entity.typeLabel.toLowerCase()} in ${sa.sub.split(' in ').pop()}, and ${sb.name} is a ${rb.entity.typeLabel.toLowerCase()} in ${sb.sub.split(' in ').pop()}.`));
    if (km !== null) out.push(sentence(`They are ~${km} km apart in a straight line.`));
    const shared = rows.filter((r) => r.bothFacts).map((r) => r.label.toLowerCase());
    const onlyA = rows.filter((r) => r.group === 'Checked facts' && !r.a.empty && r.b.empty).map((r) => r.label.toLowerCase());
    const onlyB = rows.filter((r) => r.group === 'Checked facts' && r.a.empty && !r.b.empty).map((r) => r.label.toLowerCase());
    if (shared.length) out.push(sentence(`You can compare checked ${listWords(shared)} for both.`));
    if (onlyA.length) out.push(sentence(`Only ${sa.name} has checked ${listWords(onlyA)} so far.`));
    if (onlyB.length) out.push(sentence(`Only ${sb.name} has checked ${listWords(onlyB)} so far.`));
  }
  out.push(sentence(
    factRows === 1 ? 'One row below has checked facts on both sides.' : `${factRows} rows below have checked facts on both sides.`,
    ' Grey cells are not verified yet.',
  ));
  return out;
}

/** The whole comparison, or why it cannot be built. Pure. */
export function buildCompare(corpus: Corpus, pair: string, now = new Date()): CompareResult | CompareError {
  const res = resolvePair(corpus, pair);
  if ('error' in res) return res;
  const { a: ra, b: rb } = res;
  const cite = makeCiter(corpus);
  const sa = side(corpus, ra);
  const sb = side(corpus, rb);
  if (sa.id === sb.id) return { error: 'same' };
  const rows =
    ra.kind === 'city' && rb.kind === 'city'
      ? cityRows(corpus, ra.city, rb.city, cite, now)
      : entityRows(corpus, (ra as { entity: CEntity }).entity, (rb as { entity: CEntity }).entity, cite, now);
  const km = kmApart(sa, sb);
  const summary = summaryFor(corpus, sa.kind, ra, rb, sa, sb, rows, cite, now, km);
  const factRows = rows.filter((r) => r.bothFacts).length;
  const cells: Sentence[] = rows.flatMap((r) => [{ segs: r.a.segs }, { segs: r.b.segs }]);
  const grounded = checkGrounded([...summary, ...cells], cite.notes, corpus, now).ok;
  return {
    kind: sa.kind, a: sa, b: sb, slug: pairSlug(sa.slug, sb.slug), rows, summary, footnotes: cite.notes,
    factRows, indexable: factRows >= COMPARE_INDEX_MIN_ROWS && grounded, distanceKm: km,
    factIds: cite.factIds(), grounded,
  };
}

/** City pairs in the same country whose page passes the index rule: the sitemap lists only these. */
export function indexableComparePairs(corpus: Corpus, now = new Date(), cap = 200): string[] {
  const out: string[] = [];
  const cs = corpus.cities;
  for (let i = 0; i < cs.length && out.length < cap; i++) {
    for (let j = i + 1; j < cs.length && out.length < cap; j++) {
      if (cs[i]!.countrySlug !== cs[j]!.countrySlug) continue;
      const r = buildCompare(corpus, pairSlug(cs[i]!.slug, cs[j]!.slug), now);
      if (!('error' in r) && r.indexable) out.push(r.slug);
    }
  }
  return out;
}

/** Suggested pairs for /compare: the city pairs and same-type entity pairs with the most shared facts. */
export function suggestedPairs(corpus: Corpus, now = new Date()): { slug: string; label: string; factRows: number; kind: 'city' | 'entity' }[] {
  const out: { slug: string; label: string; factRows: number; kind: 'city' | 'entity' }[] = [];
  const cs = corpus.cities;
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const r = buildCompare(corpus, pairSlug(cs[i]!.slug, cs[j]!.slug), now);
    if (!('error' in r)) out.push({ slug: r.slug, label: `${r.a.name} vs ${r.b.name}`, factRows: r.factRows, kind: 'city' });
  }
  const es = corpus.entities.filter((e) => e.lat != null);
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    if (es[i]!.typeKey !== es[j]!.typeKey) continue;
    const r = buildCompare(corpus, pairSlug(es[i]!.slug, es[j]!.slug), now);
    if (!('error' in r) && r.kind === 'entity') out.push({ slug: r.slug, label: `${r.a.name} vs ${r.b.name}`, factRows: r.factRows, kind: 'entity' });
  }
  return out.sort((x, y) => y.factRows - x.factRows);
}
