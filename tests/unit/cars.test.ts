import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CAR_FACT_TYPES, FACT_TYPES, TRAVEL_FACT_TYPES } from '@/lib/facts';
import {
  CAR_SPEC_TYPES, RANGE_CYCLES, carKeyFor, carSlug, checkCarSpec, cycleOf, ncapOf, rupeesIn, verifyCarCandidates,
} from '@/pipeline/cars-verify';
import { BLOCKED_CAR_HOSTS, specLinkIn, specPassages } from '@/pipeline/cars-stages';
import { validateSeed } from '@/pipeline/cars-seed';
import { carCallsLeft } from '@/pipeline/runner';
import { planRequests, LLM_STAGES, isCarStage } from '@/pipeline/jobs';
import { parseCarExtractReply } from '@/pipeline/schemas';
import { RESERVED_SLUGS, routes } from '@/lib/routes';
import {
  buildCarCompare, carCompareSlug, carsSectionIndexable, CARS_INDEX_MIN_MODELS, EMPTY_CARS, filterModels, liveCarFacts,
  parseCarFilters, parseCarPair, specTable, type CarCorpus, type CarFactC, type CarModelC,
} from '@/lib/cars';
import { carPublishGate } from '@/lib/cars-publish';
import { answerCarQuestion, isCarQuestion } from '@/lib/cars-ask';
import { handleRpc } from '@/lib/mcp';
import { loadCorpus } from './helpers/corpus';

const NOW = new Date('2026-12-18T12:00:00Z');
const LATER = new Date('2027-06-01T00:00:00Z');
const SPEC_DOC = `Nexon.ev Long Range. Battery capacity 45 kWh. Claimed range (MIDC P1+P2) 489 km.
DC fast charging 60 kW. Max power 106 kW. Max torque 215 Nm. Seating 5. Boot space 350 L.
Ex-showroom price ₹13.99 lakh to ₹17.49 lakh. Battery warranty 8 years or 1,60,000 km.
Bharat NCAP 2024: 5-star adult occupant protection.`;
const spec = (p: Partial<Parameters<typeof checkCarSpec>[0]>) => checkCarSpec({
  variantName: '', type: 'range_km', key: 'range_km', value: '489 km', qualifier: 'MIDC', quote: 'Claimed range (MIDC P1+P2) 489 km', docText: SPEC_DOC, ...p,
});

/* ── verification rules (code, never the model) ─────────────────────────── */

describe('car spec checks', () => {
  it('every pipeline spec type is a fact type with a TTL, and travel types are untouched', () => {
    expect([...CAR_SPEC_TYPES].sort()).toEqual([...CAR_FACT_TYPES].sort());
    for (const t of CAR_FACT_TYPES) expect(FACT_TYPES[t].ttlDays).toBeGreaterThan(0);
    expect(FACT_TYPES.price_range.ttlDays).toBe(30);
    expect(TRAVEL_FACT_TYPES.some((t) => (CAR_FACT_TYPES as readonly string[]).includes(t))).toBe(false);
  });

  it('accepts a range with its test cycle, quoted from the page', () => {
    const r = spec({});
    expect(r.ok, r.reasons.join()).toBe(true);
    expect(r.numericValue).toBe(489);
    expect(r.unit).toBe('km');
    expect(r.qualifier).toBe('MIDC');
  });

  it('rejects a range with no test cycle, or a cycle the quote does not show', () => {
    expect(spec({ qualifier: null }).ok).toBe(false);
    expect(spec({ qualifier: 'WLTP' }).ok).toBe(false);
  });

  it('rejects a quote that is not on the page, and a value not in the quote', () => {
    expect(spec({ quote: 'Claimed range (MIDC) 520 km' }).ok).toBe(false);
    expect(spec({ value: '520 km' }).ok).toBe(false);
  });

  it('rejects wrong units and out-of-range numbers', () => {
    expect(spec({ type: 'battery_kwh', key: 'battery_kwh', value: '45 km', qualifier: null, quote: 'Battery capacity 45 kWh' }).ok).toBe(false);
    expect(spec({ type: 'battery_kwh', key: 'battery_kwh', value: '45 kWh', qualifier: null, quote: 'Battery capacity 45 kWh' }).ok).toBe(true);
    const doc = `${SPEC_DOC} Seating 15.`;
    expect(spec({ type: 'seats', key: 'seats', value: '15 seats', qualifier: null, quote: 'Seating 15', docText: doc }).ok).toBe(false);
    expect(spec({ type: 'seats', key: 'seats', value: '5 seats', qualifier: null, quote: 'Seating 5' }).ok).toBe(true);
    expect(spec({ type: 'seats', key: 'seats', value: '5', qualifier: null, quote: 'Seating 5' }).ok).toBe(false); // no unit
  });

  it('a safety rating needs the programme and the year', () => {
    expect(spec({ type: 'safety_rating', key: 'safety_rating', value: '5 stars', qualifier: 'Bharat NCAP 2024', quote: 'Bharat NCAP 2024: 5-star adult occupant protection' }).ok).toBe(true);
    const noYear = `${SPEC_DOC} Global NCAP: 5-star rating.`;
    expect(spec({ type: 'safety_rating', key: 'safety_rating', value: '5 stars', qualifier: 'Global NCAP', quote: 'Global NCAP: 5-star rating', docText: noYear }).ok).toBe(false);
    expect(spec({ type: 'safety_rating', key: 'safety_rating', value: '5 stars', qualifier: 'Global NCAP 2024', quote: 'Bharat NCAP 2024: 5-star adult occupant protection' }).ok).toBe(false);
    expect(spec({ type: 'safety_rating', key: 'safety_rating', value: '5 stars', qualifier: 'Bharat NCAP 2025', quote: 'Bharat NCAP 2024: 5-star adult occupant protection' }).ok).toBe(false);
    expect(ncapOf('Bharat NCAP 2024')).toEqual({ programme: 'Bharat NCAP', year: 2024 });
    expect(ncapOf('Euro NCAP 2024')).toBeNull();
  });

  it('a price must be ex-showroom, in rupees, and the amounts must be in the quote', () => {
    const q = 'Ex-showroom price ₹13.99 lakh to ₹17.49 lakh';
    const ok = spec({ type: 'price_range', key: 'price_range', value: '₹13.99 lakh – ₹17.49 lakh', qualifier: 'ex-showroom', quote: q });
    expect(ok.ok, ok.reasons.join()).toBe(true);
    expect(spec({ type: 'price_range', key: 'price_range', value: '₹13.99 lakh – ₹17.49 lakh', qualifier: 'on-road', quote: q }).ok).toBe(false);
    expect(spec({ type: 'price_range', key: 'price_range', value: '₹12.99 lakh – ₹17.49 lakh', qualifier: 'ex-showroom', quote: q }).ok).toBe(false);
    expect(rupeesIn('₹13.29 lakh')).toEqual([1_329_000]);
    expect(rupeesIn('₹13,29,000')).toEqual([1_329_000]);
    expect(rupeesIn('₹1.2 crore')).toEqual([12_000_000]);
  });

  it('a warranty states years or km', () => {
    expect(spec({ type: 'warranty', key: 'warranty_battery', value: '8 years or 1,60,000 km', qualifier: null, quote: 'Battery warranty 8 years or 1,60,000 km' }).ok).toBe(true);
  });

  it('two different values for the same spec are both held for the editor', () => {
    const doc = `${SPEC_DOC} Range up to 465 km (MIDC).`;
    const { candidates, conflicts } = verifyCarCandidates([
      { id: 1, variantName: '', type: 'range_km', key: 'range_km', value: '489 km', qualifier: 'MIDC', quote: 'Claimed range (MIDC P1+P2) 489 km', docText: doc },
      { id: 2, variantName: '', type: 'range_km', key: 'range_km', value: '465 km', qualifier: 'MIDC', quote: 'Range up to 465 km (MIDC)', docText: doc },
      { id: 3, variantName: '', type: 'battery_kwh', key: 'battery_kwh', value: '45 kWh', qualifier: null, quote: 'Battery capacity 45 kWh', docText: doc },
    ]);
    expect(candidates.find((c) => c.id === 1)!.status).toBe('held');
    expect(candidates.find((c) => c.id === 2)!.status).toBe('held');
    expect(candidates.find((c) => c.id === 3)!.status).toBe('verified');
    expect(conflicts).toHaveLength(1);
  });

  it('cycles, keys and slugs', () => {
    expect(RANGE_CYCLES).toEqual(['MIDC', 'ARAI', 'WLTP']);
    expect(cycleOf('MIDC P1+P2')).toBe('MIDC');
    expect(cycleOf('claimed')).toBeNull();
    expect(carKeyFor('range_km', undefined)).toBe('range_km');
    expect(carSlug('Nexon EV')).toBe('nexon-ev');
    expect(carSlug('Nexon vs EV')).not.toContain('-vs-');
  });

  it('the reply parser keeps good specs and drops malformed ones', () => {
    const r = parseCarExtractReply(JSON.stringify({ models: [{ model_id: 4, specs: [
      { doc_id: 1, variant: '', type: 'range_km', key: 'range_km', value: '489 km', qualifier: 'MIDC', quote: 'Claimed range (MIDC) 489 km' },
      { doc_id: 1, type: 'not_a_type', value: '1' },
    ] }] }));
    expect(r.reply.models[0]!.specs).toHaveLength(1);
    expect(r.dropped).toBe(1);
  });
});

/* ── collection: never aggregators, only the model's own spec page ──────── */

describe('car collection', () => {
  it('aggregators and search engines are never read', () => {
    for (const h of ['www.cardekho.com', 'carwale.com', 'www.zigwheels.com', 'en.wikipedia.org', 'www.google.co.in']) expect(BLOCKED_CAR_HOSTS.test(h), h).toBe(true);
    for (const h of ['ev.tata.cars', 'www.hyundai.com', 'www.kia.com']) expect(BLOCKED_CAR_HOSTS.test(h), h).toBe(false);
  });

  it('finds the spec page on the same site under the model', () => {
    const html = '<a href="/nexon-ev/specifications">Specs</a><a href="https://other.example/spec">x</a>';
    expect(specLinkIn(html, 'https://ev.tata.cars/nexon-ev')).toBe('https://ev.tata.cars/nexon-ev/specifications');
    expect(specLinkIn('<a href="https://other.example/nexon-ev/spec">x</a>', 'https://ev.tata.cars/nexon-ev')).toBeNull();
  });

  it('keeps the passages with figures, not the menus', () => {
    const junk = 'Home About Careers Dealers Contact Book a test drive '.repeat(400);
    const out = specPassages(`${junk} ${SPEC_DOC} ${junk}`, 2_000);
    expect(out.length).toBeLessThanOrEqual(2_000);
    expect(out).toContain('489 km');
    expect(out).toContain('45 kWh');
  });

  it('the seed file lists identity only, from official sites', () => {
    const path = fileURLToPath(new URL('../../data/cars-india-ev.json', import.meta.url));
    const seed = JSON.parse(readFileSync(path, 'utf8'));
    expect(validateSeed(seed)).toEqual([]);
    expect(seed.models.length).toBeGreaterThanOrEqual(25);
    for (const m of seed.models) expect(Object.keys(m).sort()).toEqual(['brand', 'model', 'url', 'wikidata']);
    expect(validateSeed({ ...seed, models: [...seed.models, { brand: 'Tata', model: 'Bad', url: 'https://www.cardekho.com/x', wikidata: null }] }).length).toBeGreaterThan(0);
  });
});

/* ── caps: travel first, cars at most 3 calls ───────────────────────────── */

describe('car pipeline caps', () => {
  it('cars use at most their own cap and never more than the night has left', () => {
    expect(carCallsLeft({ maxCalls: 12, callsUsed: 0, pending: 0, carCallsUsed: 0, carPending: 0, carsMax: 3 })).toBe(3);
    expect(carCallsLeft({ maxCalls: 12, callsUsed: 11, pending: 0, carCallsUsed: 0, carPending: 0, carsMax: 3 })).toBe(1);
    expect(carCallsLeft({ maxCalls: 12, callsUsed: 5, pending: 0, carCallsUsed: 2, carPending: 1, carsMax: 3 })).toBe(0);
    expect(carCallsLeft({ maxCalls: 12, callsUsed: 12, pending: 1, carCallsUsed: 0, carPending: 0, carsMax: 3 })).toBe(0);
  });

  it('car_extract is a model stage that batches on its own', () => {
    expect(LLM_STAGES).toContain('car_extract');
    expect(isCarStage('car_collect') && isCarStage('car_queue')).toBe(true);
    expect(isCarStage('extract')).toBe(false);
    const jobs = [1, 2, 3, 4].map((id) => ({ id, stage: 'car_extract' as const }));
    const p = planRequests(jobs, { maxCalls: 1, callsUsed: 0, pending: 0 }, { car_extract: 3 });
    expect(p.requests).toHaveLength(1);
    expect(p.requests[0]!.jobs).toHaveLength(3);
    expect(p.capped).toBe(true);
  });
});

/* ── routes ─────────────────────────────────────────────────────────────── */

describe('car routes', () => {
  it('builds every car URL through routes.ts and reserves the words', () => {
    expect(RESERVED_SLUGS.has('cars')).toBe(true);
    expect(routes.cars()).toBe('/cars');
    expect(routes.carBrand('tata')).toBe('/cars/tata');
    expect(routes.carModel('tata', 'nexon-ev')).toBe('/cars/tata/nexon-ev');
    expect(routes.carCompare(['tata-nexon-ev', 'mg-windsor-ev'])).toBe('/cars/compare/mg-windsor-ev-vs-tata-nexon-ev');
    expect(() => routes.carBrand('compare')).toThrow();
    expect(() => routes.carModel('tata', 'Nexon EV')).toThrow();
    expect(routes.admin.cars()).toBe('/admin/cars');
  });
});

/* ── a fixture corpus: what the pages, Compare, Ask and MCP read ────────── */

let fid = 1;
function fact(modelId: number, type: CarFactC['type'], value: string, numericValue: number | null, qualifier: string | null = null, variantName: string | null = null, expiresAt = LATER): CarFactC {
  return {
    id: fid++, modelId, variantId: null, variantName, type, key: type, value, numericValue, unit: null, qualifier,
    verifiedAt: new Date('2026-12-01T00:00:00Z'), expiresAt, sources: [{ title: 'Official specifications', url: `https://maker.example/${modelId}`, publisher: 'Maker' }],
  };
}
function model(id: number, brandSlug: string, brandName: string, slug: string, name: string, facts: CarFactC[], priceMin?: number): CarModelC {
  const price = facts.find((f) => f.type === 'price_range');
  return {
    id, slug, name, aliases: [], brandSlug, brandName, bodyType: 'suv', wikidataId: null, officialUrl: `https://maker.example/${id}`,
    path: routes.carModel(brandSlug, slug), key: `${brandSlug}-${slug}`, facts,
    availability: price && priceMin ? [{ countrySlug: 'india', countryName: 'India', priceMin, priceMax: priceMin * 1.3, currency: 'INR', factId: price.id }] : [],
  };
}
const nexon = model(1, 'tata', 'Tata', 'nexon-ev', 'Nexon EV', [
  fact(1, 'range_km', '489 km', 489, 'MIDC'), fact(1, 'battery_kwh', '45 kWh', 45), fact(1, 'charge_dc_kw', '60 kW', 60),
  fact(1, 'price_range', '₹13.99 lakh – ₹17.49 lakh', 1_399_000, 'ex-showroom'), fact(1, 'seats', '5', 5),
], 1_399_000);
const windsor = model(2, 'mg', 'MG', 'windsor-ev', 'Windsor EV', [
  fact(2, 'range_km', '449 km', 449, 'MIDC'), fact(2, 'battery_kwh', '52.9 kWh', 52.9), fact(2, 'seats', '5', 5),
  fact(2, 'price_range', '₹14,84,800 – ₹19,14,800', 1_484_800, 'ex-showroom'),
  fact(2, 'charge_dc_kw', '60 kW', 60, null, null, new Date('2026-12-01T00:00:00Z')), // expired: never shown
], 1_484_800);
const cars: CarCorpus = { models: [nexon, windsor], builtAt: 0 };

describe('car pages and compare', () => {
  it('the section is noindex until enough models are published', () => {
    expect(carsSectionIndexable(EMPTY_CARS)).toBe(false);
    expect(carsSectionIndexable(cars)).toBe(false);
    expect(CARS_INDEX_MIN_MODELS).toBe(10);
  });

  it('an expired fact never shows', () => {
    expect(liveCarFacts(windsor, NOW).some((f) => f.type === 'charge_dc_kw')).toBe(false);
    const rows = specTable(windsor, NOW).flatMap((g) => g.rows);
    expect(rows.length).toBe(4);
  });

  it('filters by price and range; a model without the figure is left out', () => {
    expect(parseCarFilters({ price: '15', range: '450' })).toMatchObject({ priceMaxLakh: 15, rangeMinKm: 450 });
    expect(filterModels(cars, { priceMaxLakh: 14.5 }, NOW).map((m) => m.key)).toEqual(['tata-nexon-ev']);
    expect(filterModels(cars, { rangeMinKm: 460 }, NOW).map((m) => m.key)).toEqual(['tata-nexon-ev']);
  });

  it('parses 2–4 models and refuses the rest', () => {
    expect(parseCarPair('a-vs-b')).toEqual(['a', 'b']);
    expect(parseCarPair('a')).toEqual({ error: 'too_few' });
    expect(parseCarPair('a-vs-b-vs-c-vs-d-vs-e')).toEqual({ error: 'too_many' });
    expect(parseCarPair('a-vs-a')).toEqual({ error: 'same' });
    expect(parseCarPair('A B')).toEqual({ error: 'bad_slug' });
    expect(carCompareSlug(['tata-nexon-ev', 'mg-windsor-ev'])).toBe('mg-windsor-ev-vs-tata-nexon-ev');
  });

  it('compares side by side, shows only differences on request, and never names a winner', () => {
    const r = buildCarCompare(cars, 'tata-nexon-ev-vs-mg-windsor-ev', NOW);
    if ('error' in r) throw new Error(r.error);
    expect(r.slug).toBe('mg-windsor-ev-vs-tata-nexon-ev');
    expect(r.models.map((m) => m.key)).toEqual(['mg-windsor-ev', 'tata-nexon-ev']);
    const seats = r.rows.find((x) => x.label.toLowerCase().includes('seat'))!;
    expect(seats.differs).toBe(false);
    const dc = r.rows.find((x) => x.cells.some((c) => c.values.some((v) => v.text === '60 kW')))!;
    expect(dc.cells[0]!.empty).toBe(true); // Windsor's DC figure expired
    const diff = buildCarCompare(cars, 'tata-nexon-ev-vs-mg-windsor-ev', NOW, { diffOnly: true });
    if ('error' in diff) throw new Error(diff.error);
    expect(diff.rows.every((x) => x.differs)).toBe(true);
    expect(diff.rows.length).toBeLessThan(r.rows.length);
    const text = r.summary.join(' ').toLowerCase();
    expect(text).toContain('does not pick a winner');
    expect(text).not.toMatch(/\b(better|best|winner is|recommend)\b/);
    expect(buildCarCompare(cars, 'tata-nexon-ev-vs-kia-ev6', NOW)).toEqual({ error: 'not_found', missing: ['kia-ev6'] });
  });

  it('a model is published only with a cycle-tagged range, a battery size and 4 specs', () => {
    const g = (fs: CarFactC[]) => carPublishGate(fs.map((f) => ({ type: f.type, qualifier: f.qualifier, expiresAt: f.expiresAt })), NOW);
    expect(g(nexon.facts).ok).toBe(true);
    expect(g(nexon.facts.filter((f) => f.type !== 'range_km')).ok).toBe(false);
    expect(g([fact(9, 'range_km', '400 km', 400, null), ...nexon.facts.filter((f) => f.type !== 'range_km')]).ok).toBe(false);
    expect(g(nexon.facts.slice(0, 2)).ok).toBe(false);
  });
});

describe('Ask and MCP about cars', () => {
  it('Ask says nothing about cars while none are published', () => {
    expect(isCarQuestion(EMPTY_CARS, 'What is the range of the Nexon EV?')).toBe(false);
    expect(answerCarQuestion(EMPTY_CARS, 'electric cars under 15 lakh', NOW)).toBeNull();
  });

  it('Ask answers from published car facts, every number footnoted', () => {
    const a = answerCarQuestion(cars, 'What is the range of the Tata Nexon EV?', NOW)!;
    expect(a.grounded).toBe(true);
    expect(a.intent.kind).toBe('cars');
    expect(a.footnotes.length).toBeGreaterThan(0);
    expect(a.items[0]!.lines.flatMap((l) => l.segs).filter((s) => typeof s === 'string').join(' ')).toContain('489 km');
    const list = answerCarQuestion(cars, 'electric cars under 14.5 lakh', NOW)!;
    expect(list.items.map((i) => i.title)).toEqual(['Tata Nexon EV']);
    expect(answerCarQuestion(cars, 'EVs with 1,000 km range', NOW)!.items).toEqual([]);
    expect(answerCarQuestion(cars, 'When is Amer Fort open?', NOW)).toBeNull();
  });

  const call = async (deps: Parameters<typeof handleRpc>[1], args: Record<string, unknown>) =>
    (await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'car_specs', arguments: args } }, deps))!.result as { structuredContent: { models: { key: string }[]; note?: string } };
  const base = { corpus: async () => loadCorpus(), base: 'https://facttrailfacts.com', now: () => NOW } as unknown as Parameters<typeof handleRpc>[1];

  it('MCP car_specs returns nothing until models are published', async () => {
    const r = await call(base, { model: 'Nexon EV' });
    expect(r.structuredContent.models).toEqual([]);
    expect(r.structuredContent.note).toMatch(/no car specs/i);
  });

  it('MCP car_specs returns published models with sources', async () => {
    const r = await call({ ...base, cars: async () => cars }, { max_price_lakh: 14.5 });
    expect(r.structuredContent.models.map((m) => m.key)).toEqual(['tata-nexon-ev']);
  });
});
