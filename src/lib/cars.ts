import { FACT_TYPES, type CarFactTypeKey } from '@/lib/facts';
import { routes } from '@/lib/routes';

/* ===========================================================================
   Cars (roadmap §7 and §11.10, Phase 6: India EVs).

   Pure functions over the published car corpus that lib/queries.ts
   getPublishedCars() loads: published models only, live facts only (not
   expired, not low), each with its sources. Model pages, the hub, compare,
   Ask and the MCP tool all read this one shape, so the rules live once.

   The section stays noindex, out of the sitemap and out of the nav until
   CARS_INDEX_MIN_MODELS models are published.
   =========================================================================== */

export const CARS_INDEX_MIN_MODELS = 10;
export const COMPARE_MAX = 4;
export const NOT_LISTED = 'Not listed yet';

export interface CarSourceC { title: string; url: string | null; publisher: string | null }

export interface CarFactC {
  id: number;
  modelId: number;
  variantId: number | null;
  /** The manufacturer's variant name; null = the whole model. */
  variantName: string | null;
  type: CarFactTypeKey;
  key: string;
  /** Exactly as stored: "489 km". Never reworded. */
  value: string;
  numericValue: number | null;
  unit: string | null;
  /** Range test cycle (MIDC, ARAI, WLTP), "Bharat NCAP 2024", "ex-showroom". */
  qualifier: string | null;
  verifiedAt: Date;
  expiresAt: Date;
  sources: CarSourceC[];
}

export interface CarAvailabilityC {
  countrySlug: string;
  countryName: string;
  priceMin: number | null;
  priceMax: number | null;
  currency: string;
  factId: number;
}

export interface CarModelC {
  id: number;
  slug: string;
  name: string;
  aliases: string[];
  brandSlug: string;
  brandName: string;
  bodyType: string | null;
  wikidataId: string | null;
  officialUrl: string;
  path: string;
  /** "tata-nexon-ev": the model's slug in compare URLs and the MCP tool. */
  key: string;
  facts: CarFactC[];
  availability: CarAvailabilityC[];
}

export interface CarCorpus {
  models: CarModelC[];
  builtAt: number;
}

export const EMPTY_CARS: CarCorpus = { models: [], builtAt: 0 };

export function carKey(brandSlug: string, modelSlug: string): string {
  return `${brandSlug}-${modelSlug}`;
}

/** Rule 2 again: the corpus is cached for minutes, an expired fact never shows. */
export function liveCarFacts(m: CarModelC, now: Date): CarFactC[] {
  return m.facts.filter((f) => f.expiresAt.getTime() > now.getTime());
}

export function carsSectionIndexable(c: CarCorpus): boolean {
  return c.models.length >= CARS_INDEX_MIN_MODELS;
}

export function brandsOf(c: CarCorpus): { slug: string; name: string; models: number }[] {
  const m = new Map<string, { slug: string; name: string; models: number }>();
  for (const x of c.models) {
    const b = m.get(x.brandSlug) ?? { slug: x.brandSlug, name: x.brandName, models: 0 };
    b.models++;
    m.set(x.brandSlug, b);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/* ── the spec table (§11.10) ─────────────────────────────────────────────── */

export const SPEC_GROUPS: { group: string; types: CarFactTypeKey[] }[] = [
  { group: 'Battery & range', types: ['range_km', 'battery_kwh'] },
  { group: 'Charging', types: ['charge_dc_kw', 'charge_ac_kw'] },
  { group: 'Performance', types: ['power_kw', 'torque_nm'] },
  { group: 'Safety', types: ['safety_rating'] },
  { group: 'Dimensions', types: ['seats', 'boot_l'] },
  { group: 'Warranty', types: ['warranty'] },
  { group: 'Price', types: ['price_range'] },
];

export interface SpecRow {
  label: string;
  value: string;
  variant: string | null;
  qualifier: string | null;
  factId: number;
  verifiedAt: Date;
  sources: CarSourceC[];
}

/** "Claimed range (MIDC)", "Safety rating (Bharat NCAP 2024)". */
export function specLabel(f: Pick<CarFactC, 'type' | 'key' | 'qualifier'>): string {
  const base = FACT_TYPES[f.type]?.label ?? f.type;
  const extra = f.key !== f.type ? f.key.replace(`${f.type}_`, '').replace(/^(safety|warranty)_/, '').replace(/_/g, ' ') : '';
  const q = f.type === 'price_range' ? null : f.qualifier;
  return `${base}${extra ? `, ${extra}` : ''}${q ? ` (${q})` : ''}`;
}

export function specTable(m: CarModelC, now: Date): { group: string; rows: SpecRow[] }[] {
  const live = liveCarFacts(m, now);
  return SPEC_GROUPS.map(({ group, types }) => ({
    group,
    rows: live
      .filter((f) => types.includes(f.type))
      .sort((a, b) => types.indexOf(a.type) - types.indexOf(b.type) || a.key.localeCompare(b.key)
        || (a.variantName ?? '').localeCompare(b.variantName ?? ''))
      .map((f) => ({
        label: specLabel(f), value: f.value, variant: f.variantName, qualifier: f.qualifier,
        factId: f.id, verifiedAt: f.verifiedAt, sources: f.sources,
      })),
  })).filter((g) => g.rows.length > 0);
}

/** Card chips: range, battery, DC charging, price; the values of every variant, as stored. */
export function cardChips(m: CarModelC, now: Date): { type: CarFactTypeKey; label: string; text: string }[] {
  const live = liveCarFacts(m, now);
  const out: { type: CarFactTypeKey; label: string; text: string }[] = [];
  for (const t of ['range_km', 'battery_kwh', 'charge_dc_kw', 'price_range'] as CarFactTypeKey[]) {
    const fs = live.filter((f) => f.type === t && f.key === t);
    if (!fs.length) continue;
    const values = [...new Set(fs.map((f) => f.value))];
    const q = t === 'range_km' ? [...new Set(fs.map((f) => f.qualifier).filter(Boolean))].join(', ') : '';
    out.push({ type: t, label: FACT_TYPES[t].label, text: `${values.slice(0, 2).join(' / ')}${values.length > 2 ? ' …' : ''}${q ? ` (${q})` : ''}` });
  }
  return out;
}

/* ── hub filters ─────────────────────────────────────────────────────────── */

export interface CarFilters { brand?: string; body?: string; priceMaxLakh?: number; rangeMinKm?: number }

export function parseCarFilters(sp: Record<string, string | string[] | undefined>): CarFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) as string | undefined;
  const num = (k: string) => {
    const v = Number(one(k));
    return Number.isFinite(v) && v > 0 ? v : undefined;
  };
  const slug = (k: string) => (/^[a-z0-9-]{1,64}$/.test(one(k) ?? '') ? one(k) : undefined);
  return { brand: slug('brand'), body: slug('body'), priceMaxLakh: num('price'), rangeMinKm: num('range') };
}

/** Lowest ex-showroom price in rupees from live price facts, else null. */
export function lowestPrice(m: CarModelC, now: Date): number | null {
  const p = liveCarFacts(m, now).filter((f) => f.type === 'price_range' && f.numericValue != null).map((f) => f.numericValue!);
  return p.length ? Math.min(...p) : null;
}

export function highestRange(m: CarModelC, now: Date): number | null {
  const r = liveCarFacts(m, now).filter((f) => f.type === 'range_km' && f.numericValue != null).map((f) => f.numericValue!);
  return r.length ? Math.max(...r) : null;
}

/**
 * A filter on price or range keeps only models WITH that fact: a model whose
 * price is not checked yet is never shown as "under ₹15 lakh".
 */
export function filterModels(c: CarCorpus, f: CarFilters, now: Date): CarModelC[] {
  return c.models.filter((m) => {
    if (f.brand && m.brandSlug !== f.brand) return false;
    if (f.body && m.bodyType !== f.body) return false;
    if (f.priceMaxLakh != null) {
      const p = lowestPrice(m, now);
      if (p == null || p > f.priceMaxLakh * 1e5) return false;
    }
    if (f.rangeMinKm != null) {
      const r = highestRange(m, now);
      if (r == null || r < f.rangeMinKm) return false;
    }
    return true;
  });
}

export function lakh(rupees: number): string {
  if (rupees >= 1e7) return `₹${(rupees / 1e7).toFixed(2).replace(/\.?0+$/, '')} crore`;
  return `₹${(rupees / 1e5).toFixed(2).replace(/\.?0+$/, '')} lakh`;
}

/* ── compare: /cars/compare/{a}-vs-{b}[-vs-{c}[-vs-{d}]] ─────────────────── */

export type CarCompareError = { error: 'bad_slug' | 'too_few' | 'too_many' | 'same' } | { error: 'not_found'; missing: string[] };

/** The one URL for a set of models: keys sorted, so every order is one page. */
export function carCompareSlug(keys: string[]): string {
  return [...keys].sort().join('-vs-');
}

export function parseCarPair(pair: string): string[] | CarCompareError {
  const p = pair.toLowerCase();
  if (!/^[a-z0-9-]+$/.test(p)) return { error: 'bad_slug' };
  const keys = p.split('-vs-');
  if (keys.some((k) => !k)) return { error: 'bad_slug' };
  if (keys.length < 2) return { error: 'too_few' };
  if (keys.length > COMPARE_MAX) return { error: 'too_many' };
  if (new Set(keys).size !== keys.length) return { error: 'same' };
  return keys;
}

export interface CarCompareRow {
  group: string;
  label: string;
  /** One cell per model, in the models' order: each a list of "value (variant)". */
  cells: { values: { text: string; factId: number }[]; empty: boolean }[];
  differs: boolean;
}

export interface CarCompareResult {
  slug: string;
  models: CarModelC[];
  rows: CarCompareRow[];
  /** Rows where at least two models have a value and they are not all the same. */
  differing: number;
  /** Rows where every model has a value. */
  complete: number;
  summary: string[];
}

function cellText(f: CarFactC): string {
  return f.variantName ? `${f.value} (${f.variantName})` : f.value;
}

export function buildCarCompare(c: CarCorpus, pair: string, now: Date, opts: { diffOnly?: boolean } = {}): CarCompareResult | CarCompareError {
  const keys = parseCarPair(pair);
  if (!Array.isArray(keys)) return keys;
  const models = keys.map((k) => c.models.find((m) => m.key === k));
  const missing = keys.filter((_, i) => !models[i]);
  if (missing.length) return { error: 'not_found', missing };
  const ms = (models as CarModelC[]).slice().sort((a, b) => a.key.localeCompare(b.key));
  const rows: CarCompareRow[] = [];
  for (const { group, types } of SPEC_GROUPS) {
    // One row per (type, key, qualifier) any model has; cells list every variant's value.
    const rowKeys = new Map<string, CarFactC>();
    for (const m of ms) for (const f of liveCarFacts(m, now)) if (types.includes(f.type)) rowKeys.set(`${f.type}|${f.key}|${f.type === 'price_range' ? '' : f.qualifier ?? ''}`, f);
    const ordered = [...rowKeys.entries()].sort(([, a], [, b]) => types.indexOf(a.type) - types.indexOf(b.type) || a.key.localeCompare(b.key));
    for (const [rk, sample] of ordered) {
      const cells = ms.map((m) => {
        const fs = liveCarFacts(m, now).filter((f) => `${f.type}|${f.key}|${f.type === 'price_range' ? '' : f.qualifier ?? ''}` === rk);
        return { values: fs.map((f) => ({ text: cellText(f), factId: f.id })), empty: fs.length === 0 };
      });
      const filled = cells.filter((x) => !x.empty).map((x) => x.values.map((v) => v.text).sort().join('|'));
      rows.push({ group, label: specLabel(sample), cells, differs: filled.length >= 2 && new Set(filled).size > 1 });
    }
  }
  const differing = rows.filter((r) => r.differs).length;
  const complete = rows.filter((r) => r.cells.every((x) => !x.empty)).length;
  const names = ms.map((m) => `${m.brandName} ${m.name}`);
  const list = names.length === 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const summary = [
    `${list}, side by side from the manufacturers' own published specifications.`,
    rows.length
      ? `${complete} of ${rows.length} rows have a checked value for every model; ${differing} of those with two or more values differ.`
      : 'No checked specs are published for these models yet.',
    'Each value keeps its source and check date. FactTrail does not pick a winner.',
  ];
  return { slug: carCompareSlug(keys), models: ms, rows: opts.diffOnly ? rows.filter((r) => r.differs) : rows, differing, complete, summary };
}

/* ── paths (all through lib/routes) ─────────────────────────────────────── */

export function modelPath(brandSlug: string, modelSlug: string): string {
  return routes.carModel(brandSlug, modelSlug);
}
