import { distanceMetres, normaliseQuery } from '@/lib/format';
import { FACT_TYPES } from '@/lib/facts';
import { CATEGORIES, type Category } from '@/lib/routes';
import { buildCompare, pairSlug } from '@/lib/compare';
import { parseAsk } from '@/lib/ask/intent';
import { liveFacts, type CCity, type CEntity, type Corpus, type CRegion } from '@/lib/ask/types';
import { monthFromWord, monthName, monthsInText } from '@/lib/ask/time';
import { EMPTY_CARS, filterModels, highestRange, liveCarFacts, lowestPrice, specLabel, type CarCorpus } from '@/lib/cars';
import { carsMatched } from '@/lib/cars-ask';

/* ===========================================================================
   FactTrail MCP server (Phase 5): read-only tools over the published corpus.

   Streamable HTTP at /mcp (src/app/mcp/route.ts) with a minimal JSON-RPC 2.0
   handler: initialize, ping, tools/list, tools/call. No SDK dependency, no
   session, no auth (read-only, public data, rate-limited per IP). Every result
   carries the FactTrail page URL to cite, and only published rows with live
   facts are ever returned.
   =========================================================================== */

export const SERVER_INFO = { name: 'facttrail', title: 'FactTrail', version: '1.0.0' };
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const INSTRUCTIONS =
  'FactTrail is a sourced India travel database. Every fact has a source, a check date and an expiry; only live, published facts are returned. ' +
  'Cite the `url` of each result. Coverage is limited (see find_place with an empty result for the list of covered cities). ' +
  'Distances are straight lines, never travel times. FactTrail has no hotel, booking, weather or price-comparison data.';

const ro = (title: string) => ({ title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });

export const TOOLS = [
  {
    name: 'find_place',
    title: 'Find a place',
    description: 'Find FactTrail cities and entries (places, food, culture, experiences) by name or a short description such as "forts near Jaipur". Returns page URLs to cite.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'A place name or short description, e.g. "Amer Fort" or "vegetarian food in Jaipur".' },
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 5 },
      },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: ro('Find a place'),
  },
  {
    name: 'place_facts',
    title: 'Facts about a place',
    description: 'Checked facts for one FactTrail entry (hours, visit time, crowds, transit, diet, signature, season) with the source and check date of each, or a summary of a city. Accepts a name, slug or FactTrail URL.',
    inputSchema: {
      type: 'object',
      properties: { place: { type: 'string', description: 'Name, slug or FactTrail URL of an entry or city.' } },
      required: ['place'],
      additionalProperties: false,
    },
    annotations: ro('Facts about a place'),
  },
  {
    name: 'best_time_to_visit',
    title: 'Best time to visit',
    description: 'The best season FactTrail lists for a city or region, festival seasons there, or which covered cities are in season in a given month.',
    inputSchema: {
      type: 'object',
      properties: {
        place: { type: 'string', description: 'A covered city, region or entry. Optional when month is given.' },
        month: { type: 'string', description: 'A month name or number 1-12. Optional.' },
      },
      additionalProperties: false,
    },
    annotations: ro('Best time to visit'),
  },
  {
    name: 'compare',
    title: 'Compare two places',
    description: 'Compare two covered cities, or two entries of the same kind, side by side. Gaps are "Not verified yet". Neutral: it never names a winner.',
    inputSchema: {
      type: 'object',
      properties: {
        a: { type: 'string', description: 'First city or entry (name, slug or URL).' },
        b: { type: 'string', description: 'Second city or entry.' },
      },
      required: ['a', 'b'],
      additionalProperties: false,
    },
    annotations: ro('Compare two places'),
  },
  {
    name: 'nearby',
    title: 'What is nearby',
    description: 'FactTrail entries within a straight-line radius of an entry or city centre, nearest first.',
    inputSchema: {
      type: 'object',
      properties: {
        place: { type: 'string', description: 'An entry or city (name, slug or URL).' },
        radius_km: { type: 'number', minimum: 0.1, maximum: 50, default: 5 },
        category: { type: 'string', enum: [...CATEGORIES] },
      },
      required: ['place'],
      additionalProperties: false,
    },
    annotations: ro('What is nearby'),
  },
  {
    name: 'car_specs',
    title: 'Electric car specs (India)',
    description: 'Published specs of electric cars sold in India (claimed range with its test cycle, battery, charging, power, safety rating, warranty, ex-showroom price), each from the manufacturer\'s own specification page with its source and check date. Give a model, or filter by price and range. Returns nothing until models are published.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'A model name such as "Tata Nexon EV", or a FactTrail car URL. Optional.' },
        max_price_lakh: { type: 'number', minimum: 1, maximum: 1000, description: 'Lowest ex-showroom price at most this many lakh rupees. Optional.' },
        min_range_km: { type: 'number', minimum: 1, maximum: 2000, description: 'Claimed range at least this many km. Optional.' },
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 5 },
      },
      additionalProperties: false,
    },
    annotations: ro('Electric car specs (India)'),
  },
] as const;

export type ToolName = (typeof TOOLS)[number]['name'];

/* ── place resolution ────────────────────────────────────────────────────── */

type Place = { kind: 'entity'; e: CEntity } | { kind: 'city'; c: CCity } | { kind: 'region'; r: CRegion };

export function resolvePlace(corpus: Corpus, text: string): Place | null {
  const t = text.trim();
  if (!t) return null;
  let path = t;
  try {
    if (/^https?:\/\//i.test(t)) path = new URL(t).pathname;
  } catch {
    /* not a URL */
  }
  path = path.replace(/\/+$/, '');
  if (path.startsWith('/')) {
    const e = corpus.entities.find((x) => x.path === path);
    if (e) return { kind: 'entity', e };
    const c = corpus.cities.find((x) => x.path === path);
    if (c) return { kind: 'city', c };
    const r = corpus.regions.find((x) => x.path === path);
    if (r) return { kind: 'region', r };
  }
  const slug = t.toLowerCase();
  const n = normaliseQuery(t);
  const eSlug = corpus.entities.find((x) => x.slug === slug);
  if (eSlug) return { kind: 'entity', e: eSlug };
  const cSlug = corpus.cities.find((x) => x.slug === slug);
  if (cSlug) return { kind: 'city', c: cSlug };
  const cName = corpus.cities.find((x) => [x.name, ...x.aliases].some((a) => normaliseQuery(a) === n));
  if (cName) return { kind: 'city', c: cName };
  const eName = corpus.entities.find((x) => [x.name, ...x.aliases].some((a) => normaliseQuery(a) === n));
  if (eName) return { kind: 'entity', e: eName };
  const intent = parseAsk(t, corpus);
  if (intent.entityIds[0]) return { kind: 'entity', e: corpus.entities.find((x) => x.id === intent.entityIds[0])! };
  if (intent.cityIds[0]) return { kind: 'city', c: corpus.cities.find((x) => x.id === intent.cityIds[0])! };
  const r = corpus.regions.find((x) => normaliseQuery(x.name) === n || x.slug === slug);
  if (r) return { kind: 'region', r };
  if (n.length >= 4) {
    const sub = corpus.entities.find((x) => normaliseQuery(x.name).includes(n));
    if (sub) return { kind: 'entity', e: sub };
  }
  return null;
}

/* ── tool bodies ─────────────────────────────────────────────────────────── */

export class ToolError extends Error {}

interface Ctx { corpus: Corpus; base: string; now: Date; cars?: CarCorpus }

const abs = (ctx: Ctx, path: string) => new URL(path, ctx.base).toString();
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function cityOf(ctx: Ctx, e: CEntity) {
  return ctx.corpus.cities.find((c) => c.id === e.cityId)!;
}

function entityBrief(ctx: Ctx, e: CEntity) {
  const c = cityOf(ctx, e);
  return {
    kind: 'entry' as const, name: e.name, type: e.typeLabel, category: e.category, city: c.name, region: c.regionName,
    country: c.countryName, url: abs(ctx, e.path), checked_facts: liveFacts(e, ctx.now).length, summary: e.blurb,
  };
}

function cityBrief(ctx: Ctx, c: CCity) {
  return {
    kind: 'city' as const, name: c.name, region: c.regionName, country: c.countryName, url: abs(ctx, c.path),
    entries: ctx.corpus.entities.filter((e) => e.cityId === c.id).length, summary: c.blurb,
  };
}

function coveredList(ctx: Ctx) {
  return ctx.corpus.cities.map((c) => ({ name: c.name, url: abs(ctx, c.path) }));
}

function factsOf(ctx: Ctx, e: CEntity) {
  return liveFacts(e, ctx.now).map((f) => ({
    type: f.type, label: FACT_TYPES[f.type]?.label ?? f.type, value: f.value,
    checked_on: day(f.verifiedAt), expires_on: day(f.expiresAt),
    sources: f.sourceIds.map((id) => ctx.corpus.sources[id]).filter(Boolean).slice(0, 3)
      .map((s) => ({ title: s!.title, url: s!.url, publisher: s!.publisher })),
  }));
}

function regionOf(ctx: Ctx, c: CCity) {
  return ctx.corpus.regions.find((r) => r.slug === c.regionSlug && r.countrySlug === c.countrySlug) ?? null;
}

function findPlace(ctx: Ctx, args: Record<string, unknown>) {
  const query = String(args.query ?? '').slice(0, 200);
  if (!query.trim()) throw new ToolError('query is required');
  const limit = Math.max(1, Math.min(20, Number(args.limit ?? 5) || 5));
  const intent = parseAsk(query, ctx.corpus, { now: ctx.now });
  const out: ReturnType<typeof entityBrief | typeof cityBrief>[] = [];
  const seen = new Set<string>();
  const add = (x: ReturnType<typeof entityBrief | typeof cityBrief>) => {
    if (!seen.has(x.url)) { seen.add(x.url); out.push(x); }
  };
  intent.entityIds.forEach((id) => add(entityBrief(ctx, ctx.corpus.entities.find((e) => e.id === id)!)));
  intent.cityIds.forEach((id) => add(cityBrief(ctx, ctx.corpus.cities.find((c) => c.id === id)!)));
  // A description ("forts near Jaipur"): the entries that fit it.
  if (intent.typeKeys.length || intent.category) {
    const scope = intent.cityIds.length ? intent.cityIds : intent.regionSlugs.length
      ? ctx.corpus.cities.filter((c) => intent.regionSlugs.includes(c.regionSlug)).map((c) => c.id) : null;
    ctx.corpus.entities
      .filter((e) => (!scope || scope.includes(e.cityId)) &&
        (intent.typeKeys.length ? intent.typeKeys.includes(e.typeKey) : e.category === intent.category))
      .forEach((e) => add(entityBrief(ctx, e)));
  }
  const n = normaliseQuery(query);
  if (n.length >= 3) {
    ctx.corpus.cities.filter((c) => normaliseQuery(c.name).includes(n)).forEach((c) => add(cityBrief(ctx, c)));
    ctx.corpus.entities.filter((e) => normaliseQuery(e.name).includes(n)).forEach((e) => add(entityBrief(ctx, e)));
  }
  const results = out.slice(0, limit);
  return results.length
    ? { results }
    : { results: [], note: 'No covered place matched. FactTrail covers these cities so far.', covered_cities: coveredList(ctx) };
}

function placeFacts(ctx: Ctx, args: Record<string, unknown>) {
  const p = resolvePlace(ctx.corpus, String(args.place ?? ''));
  if (!p) return { found: false, note: 'Not a covered FactTrail place.', covered_cities: coveredList(ctx) };
  if (p.kind === 'entity') {
    const e = p.e;
    const c = cityOf(ctx, e);
    const url = abs(ctx, e.path);
    return {
      found: true, kind: 'entry', name: e.name, type: e.typeLabel, category: e.category, city: c.name, region: c.regionName,
      country: c.countryName, url, last_checked: day(e.lastVerifiedAt), facts: factsOf(ctx, e),
      cite: `FactTrail, "${e.name}", ${url}`,
    };
  }
  const c = p.kind === 'city' ? p.c : ctx.corpus.cities.find((x) => x.regionSlug === p.r.slug && x.countrySlug === p.r.countrySlug);
  if (p.kind === 'region') {
    const r = p.r;
    return {
      found: true, kind: 'region', name: r.name, url: abs(ctx, r.path), best_season: r.bestSeason,
      best_season_note: r.bestSeason ? 'Editor note on the region page; no outside source recorded.' : undefined,
      cities: ctx.corpus.cities.filter((x) => x.regionSlug === r.slug && x.countrySlug === r.countrySlug).map((x) => cityBrief(ctx, x)),
      cite: `FactTrail, "${r.name}", ${abs(ctx, r.path)}`,
    };
  }
  const city = c!;
  const r = regionOf(ctx, city);
  const list = ctx.corpus.entities.filter((e) => e.cityId === city.id);
  return {
    found: true, kind: 'city', name: city.name, region: city.regionName, country: city.countryName, url: abs(ctx, city.path),
    best_season: r?.bestSeason ?? null,
    best_season_note: r?.bestSeason ? 'Editor note on the region page; no outside source recorded.' : undefined,
    counts: Object.fromEntries(CATEGORIES.map((k) => [k, list.filter((e) => e.category === k).length])),
    entries: list.slice(0, 30).map((e) => ({ name: e.name, type: e.typeLabel, category: e.category, url: abs(ctx, e.path), checked_facts: liveFacts(e, ctx.now).length })),
    cite: `FactTrail, "${city.name}", ${abs(ctx, city.path)}`,
  };
}

function parseMonth(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  return monthFromWord(String(v).trim().toLowerCase());
}

function bestTime(ctx: Ctx, args: Record<string, unknown>) {
  const month = parseMonth(args.month);
  if (args.month != null && args.month !== '' && month === null) throw new ToolError('month must be a month name or 1-12');
  const placeText = String(args.place ?? '').trim();
  const seasonFacts = (cityIds: number[]) =>
    ctx.corpus.entities.filter((e) => cityIds.includes(e.cityId)).flatMap((e) =>
      liveFacts(e, ctx.now).filter((f) => f.type === 'season').map((f) => ({
        entry: e.name, value: f.value, url: abs(ctx, e.path), checked_on: day(f.verifiedAt),
        in_month: month ? monthsInText(f.value).includes(month) : undefined,
      })));
  if (placeText) {
    const p = resolvePlace(ctx.corpus, placeText);
    if (!p) return { found: false, note: 'Not a covered FactTrail place.', covered_cities: coveredList(ctx) };
    const cities = p.kind === 'city' ? [p.c]
      : p.kind === 'entity' ? [cityOf(ctx, p.e)]
      : ctx.corpus.cities.filter((x) => x.regionSlug === p.r.slug && x.countrySlug === p.r.countrySlug);
    const r = p.kind === 'region' ? p.r : regionOf(ctx, cities[0]!);
    return {
      found: true, place: p.kind === 'entity' ? p.e.name : p.kind === 'city' ? p.c.name : p.r.name,
      region: r?.name ?? null, best_season: r?.bestSeason ?? null,
      best_season_months: r?.bestSeason ? monthsInText(r.bestSeason).map(monthName) : [],
      best_season_note: 'Editor note on the region page; no outside source recorded.',
      month: month ? monthName(month) : undefined,
      in_season: month && r?.bestSeason ? monthsInText(r.bestSeason).includes(month) : undefined,
      season_facts: seasonFacts(cities.map((c) => c.id)),
      url: abs(ctx, p.kind === 'entity' ? p.e.path : p.kind === 'city' ? p.c.path : p.r.path),
    };
  }
  if (!month) throw new ToolError('give a place or a month');
  const inSeason = ctx.corpus.cities.filter((c) => {
    const r = regionOf(ctx, c);
    return c.bestMonths.includes(month) || (r?.bestSeason ? monthsInText(r.bestSeason).includes(month) : false);
  });
  return {
    month: monthName(month),
    cities_in_season: inSeason.map((c) => ({ ...cityBrief(ctx, c), best_season: regionOf(ctx, c)?.bestSeason ?? null })),
    season_facts: seasonFacts(ctx.corpus.cities.map((c) => c.id)).filter((f) => f.in_month),
    note: 'Best seasons are editor notes on region pages. FactTrail has no weather data.',
  };
}

function slugOf(p: Place): string | null {
  return p.kind === 'entity' ? p.e.slug : p.kind === 'city' ? p.c.slug : null;
}

function compareTool(ctx: Ctx, args: Record<string, unknown>) {
  const pa = resolvePlace(ctx.corpus, String(args.a ?? ''));
  const pb = resolvePlace(ctx.corpus, String(args.b ?? ''));
  const sa = pa && slugOf(pa);
  const sb = pb && slugOf(pb);
  if (!sa || !sb) return { found: false, note: 'Both sides must be covered FactTrail cities or entries.', covered_cities: coveredList(ctx) };
  const r = buildCompare(ctx.corpus, pairSlug(sa, sb), ctx.now);
  if ('error' in r) return { found: false, note: r.error === 'mismatch' ? 'Compare two cities, or two entries.' : 'These two cannot be compared.' };
  const txt = (segs: (string | { ref: number })[]) => segs.map((s) => (typeof s === 'string' ? s : '')).join('');
  return {
    found: true, kind: r.kind,
    a: { name: r.a.name, url: abs(ctx, r.a.path) }, b: { name: r.b.name, url: abs(ctx, r.b.path) },
    straight_line_km: r.distanceKm,
    summary: r.summary.map((s) => txt(s.segs)).join(' '),
    rows: r.rows.map((row) => ({ group: row.group, label: row.label, a: txt(row.a.segs), b: txt(row.b.segs), checked_on_both: row.bothFacts })),
    url: abs(ctx, `/compare/${r.slug}`),
  };
}

function nearbyTool(ctx: Ctx, args: Record<string, unknown>) {
  const p = resolvePlace(ctx.corpus, String(args.place ?? ''));
  if (!p || p.kind === 'region') return { found: false, note: 'Give a covered entry or city.', covered_cities: coveredList(ctx) };
  const centre = p.kind === 'entity' ? p.e : p.c;
  if (centre.lat == null || centre.lon == null) return { found: false, note: 'No stored location for this place.' };
  const radius = Math.max(0.1, Math.min(50, Number(args.radius_km ?? 5) || 5));
  const cat = typeof args.category === 'string' && (CATEGORIES as readonly string[]).includes(args.category) ? (args.category as Category) : null;
  const list = ctx.corpus.entities
    .filter((e) => (p.kind !== 'entity' || e.id !== p.e.id) && e.lat != null && e.lon != null && (!cat || e.category === cat))
    .map((e) => ({ e, km: distanceMetres({ lat: centre.lat!, lon: centre.lon! }, { lat: e.lat!, lon: e.lon! }) / 1000 }))
    .filter((x) => x.km <= radius)
    .sort((a, b) => a.km - b.km)
    .slice(0, 25);
  return {
    found: true, from: { name: centre.name, url: abs(ctx, centre.path) }, radius_km: radius,
    note: 'Straight-line distances, not travel times.',
    results: list.map(({ e, km }) => ({
      ...entityBrief(ctx, e), straight_line_km: Math.round(km * 10) / 10,
      facts: factsOf(ctx, e).slice(0, 2).map((f) => ({ label: f.label, value: f.value, checked_on: f.checked_on })),
    })),
  };
}

export function runTool(name: string, args: Record<string, unknown>, ctx: Ctx): Record<string, unknown> {
  switch (name as ToolName) {
    case 'find_place': return findPlace(ctx, args);
    case 'place_facts': return placeFacts(ctx, args);
    case 'best_time_to_visit': return bestTime(ctx, args);
    case 'compare': return compareTool(ctx, args);
    case 'nearby': return nearbyTool(ctx, args);
    case 'car_specs': return carSpecsTool(ctx, args);
    default: throw new ToolError(`unknown tool ${name}`);
  }
}

/** Phase 6. Published models and live facts only; nothing until a model is published. */
function carSpecsTool(ctx: Ctx, args: Record<string, unknown>) {
  const cars = ctx.cars ?? EMPTY_CARS;
  const limit = Math.min(20, Math.max(1, Number(args.limit ?? 5) || 5));
  if (!cars.models.length) return { models: [], note: 'No car specs are published on FactTrail yet.' };
  const text = typeof args.model === 'string' ? args.model.trim() : '';
  let list = cars.models;
  if (text) {
    let path = '';
    try { path = /^https?:\/\//i.test(text) ? new URL(text).pathname.replace(/\/+$/, '') : ''; } catch { path = ''; }
    const byPath = path ? cars.models.filter((m) => m.path === path) : [];
    list = byPath.length ? byPath : cars.models.filter((m) => m.key === text.toLowerCase());
    if (!list.length) list = carsMatched(cars, text);
  }
  const max = typeof args.max_price_lakh === 'number' ? args.max_price_lakh : undefined;
  const min = typeof args.min_range_km === 'number' ? args.min_range_km : undefined;
  if (max != null || min != null) {
    const ok = new Set(filterModels(cars, { priceMaxLakh: max, rangeMinKm: min }, ctx.now).map((m) => m.id));
    list = list.filter((m) => ok.has(m.id));
  }
  list = [...list].sort((a, b) => (lowestPrice(a, ctx.now) ?? Infinity) - (lowestPrice(b, ctx.now) ?? Infinity) || (highestRange(b, ctx.now) ?? 0) - (highestRange(a, ctx.now) ?? 0));
  return {
    models: list.slice(0, limit).map((m) => ({
      name: `${m.brandName} ${m.name}`,
      key: m.key,
      url: abs(ctx, m.path),
      specs: liveCarFacts(m, ctx.now).map((f) => ({
        spec: specLabel(f), value: f.value, variant: f.variantName, qualifier: f.qualifier,
        checked: day(f.verifiedAt), expires: day(f.expiresAt),
        sources: f.sources.slice(0, 2).map((s) => ({ title: s.title, url: s.url, publisher: s.publisher })),
      })),
    })),
    ...(list.length ? {} : { note: 'No published model matches.' }),
  };
}

/* ── JSON-RPC ────────────────────────────────────────────────────────────── */

type Json = Record<string, unknown>;
export interface RpcDeps {
  corpus: () => Promise<Corpus>;
  /** Published cars (Phase 6). Absent = none published. */
  cars?: () => Promise<CarCorpus>;
  base: string;
  now?: () => Date;
  onToolCall?: (name: string, args: Json, result: Json, ms: number) => void;
}

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/** Collect every `url` in a result, for logging which pages an answer cited. */
function urlsIn(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => urlsIn(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (k === 'url' && typeof x === 'string' ? out.push(x) : urlsIn(x, out));
  return out;
}

/** One JSON-RPC message in, its response out (null for a notification). */
export async function handleRpc(msg: unknown, deps: RpcDeps): Promise<Json | null> {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return rpcError(null, -32600, 'Invalid Request');
  const m = msg as Json;
  const id = m.id;
  const method = typeof m.method === 'string' ? m.method : null;
  if (m.jsonrpc !== '2.0' || !method) return id === undefined ? null : rpcError(id, -32600, 'Invalid Request');
  if (id === undefined || method.startsWith('notifications/')) return null;
  const params = (m.params && typeof m.params === 'object' ? m.params : {}) as Json;

  switch (method) {
    case 'initialize': {
      const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
      return {
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      };
    }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    case 'tools/call': {
      const name = typeof params.name === 'string' ? params.name : '';
      if (!TOOLS.some((t) => t.name === name)) return rpcError(id, -32602, `Unknown tool: ${name}`);
      const args = (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Json;
      const started = Date.now();
      try {
        const corpus = await deps.corpus();
        const cars = name === 'car_specs' && deps.cars ? await deps.cars() : undefined;
        const result = runTool(name, args, { corpus, base: deps.base, now: deps.now?.() ?? new Date(), cars });
        deps.onToolCall?.(name, args, { urls: urlsIn(result) }, Date.now() - started);
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(result, null, 1) }], structuredContent: result, isError: false } };
      } catch (err) {
        if (err instanceof ToolError) return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: err.message }], isError: true } };
        return rpcError(id, -32603, 'Internal error');
      }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}
