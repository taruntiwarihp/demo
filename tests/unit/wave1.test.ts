import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CATEGORIES, entityPath, isCategory, routes, type Category } from '@/lib/routes';
import {
  buildSparql, classMapFor, CLASS_MAP, parseSparql, pickTop, WAVE1_EXCLUDE_CLASSES, WAVE1_EXTRA_CLASSES, WAVE1_MAX_PER_TYPE,
  type DiscoveredItem, type SparqlJson,
} from '@/pipeline/discover';
import { gateG1, isIndiaCountry, RUPEE_RE } from '@/pipeline/gates';
import { officialFetchAllowed } from '@/pipeline/stages';
import { countryGate, COUNTRY_MIN_CITIES, COUNTRY_MIN_FACTS } from '@/lib/country-publish';
import { cityPublishCheck } from '@/lib/city-publish';
import type { DraftCopy, GateContext } from '@/pipeline/types';
import wave1 from '../../data/wave1.json';
import wave0 from '../../data/india-wave0.json';

const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8');

/* ── routes outside India ──────────────────────────────────────────────── */

describe('wave 1 routes', () => {
  it('a published city and entry outside India get /{country}/{region}/{city}[/{category}/{slug}]', () => {
    expect(routes.city('bangkok', 'bangkok', 'thailand')).toBe('/thailand/bangkok/bangkok');
    expect(routes.state('dubai', 'united-arab-emirates')).toBe('/united-arab-emirates/dubai');
    expect(routes.category('da-nang-city', 'hoi-an', 'places', 'vietnam')).toBe('/vietnam/da-nang-city/hoi-an/places');
    expect(routes.entity('singapore', 'singapore', 'places', 'gardens-by-the-bay', 'singapore'))
      .toBe('/singapore/singapore/singapore/places/gardens-by-the-bay');
    expect(entityPath({ stateSlug: 'bangkok', citySlug: 'bangkok', category: 'culture', slug: 'wat-arun', countrySlug: 'thailand' }))
      .toBe('/thailand/bangkok/bangkok/culture/wat-arun');
    // The guide city and the Phase 2 place card share one URL: publishing a city never moves it.
    expect(routes.city('chiang-mai', 'chiang-mai', 'thailand')).toBe(routes.place('thailand', 'chiang-mai', 'chiang-mai'));
  });

  it('refuses a reserved slug (other than india) or a malformed one as a country', () => {
    for (const bad of ['admin', 'api', 'themes', 'search', 'world', '_next', 'Thai Land', '../x']) {
      expect(() => routes.city('r', 'c', bad), bad).toThrow(/cannot be a country/);
      expect(() => routes.entity('r', 'c', 'places', 's', bad), bad).toThrow(/cannot be a country/);
    }
  });

  it('defaults to India, so every existing call site builds the URL it built before', () => {
    expect(routes.state('rajasthan')).toBe('/india/rajasthan');
    expect(routes.city('rajasthan', 'jaipur')).toBe('/india/rajasthan/jaipur');
    expect(routes.category('rajasthan', 'jaipur', 'food')).toBe('/india/rajasthan/jaipur/food');
    expect(routes.entity('rajasthan', 'jaipur', 'places', 'amer-fort')).toBe('/india/rajasthan/jaipur/places/amer-fort');
    expect(routes.entity('rajasthan', 'jaipur', 'places', 'amer-fort', 'india')).toBe('/india/rajasthan/jaipur/places/amer-fort');
    expect(entityPath({ stateSlug: 'rajasthan', citySlug: 'jaipur', category: 'places', slug: 'amer-fort' })).toBe('/india/rajasthan/jaipur/places/amer-fort');
  });
});

/* ── India regression: the 80 live sitemap URLs of 2026-12-18 ───────────── */

describe('India URLs are byte-identical (sitemap of 2026-12-18, before wave 1)', () => {
  const urls = fixture('india-sitemap-2026-12-18.txt').trim().split('\n');
  const canon = fixture('india-canonicals-2026-12-18.tsv').trim().split('\n').map((l) => l.split('\t') as [string, string]);

  it('holds the 80 URLs, each its own canonical', () => {
    expect(urls).toHaveLength(80);
    expect(canon).toHaveLength(80);
    for (const [u, c] of canon) expect(c.replace(/\/$/, ''), u).toBe(u.replace(/\/$/, ''));
  });

  it('every India guide URL is rebuilt exactly by routes.*, with the default and with "india"', () => {
    let rebuilt = 0;
    for (const u of urls) {
      const path = new URL(u).pathname;
      const seg = path.split('/').filter(Boolean);
      if (seg[0] !== 'india') continue;
      const [, state, city, category, slug] = seg;
      let a: string;
      let b: string;
      if (!state) { a = routes.india(); b = routes.country('india'); }
      else if (!city) { a = routes.state(state); b = routes.state(state, 'india'); }
      else if (!category) { a = routes.city(state, city); b = routes.city(state, city, 'india'); }
      else {
        expect(isCategory(category), path).toBe(true);
        if (!slug) { a = routes.category(state, city, category as Category); b = routes.category(state, city, category as Category, 'india'); }
        else { a = routes.entity(state, city, category as Category, slug); b = routes.entity(state, city, category as Category, slug, 'india'); }
      }
      expect(a, path).toBe(path);
      expect(b, path).toBe(path);
      rebuilt++;
    }
    expect(rebuilt).toBe(65);
  });
});

/* ── target list ───────────────────────────────────────────────────────── */

describe('wave 1 city list', () => {
  it('holds the four countries in the owner order, each city once, none from wave 0', () => {
    const cs = wave1.cities;
    expect(wave1.wave).toBe(1);
    const order = [...new Set(cs.map((c) => c.country))];
    expect(order).toEqual(['united-arab-emirates', 'thailand', 'singapore', 'vietnam']);
    expect(new Set(cs.map((c) => c.geonamesId)).size).toBe(cs.length);
    const india = new Set(wave0.cities.map((c) => c.geonamesId));
    expect(cs.some((c) => india.has(c.geonamesId))).toBe(false);
    expect(cs.map((c) => c.name)).toEqual(expect.arrayContaining(['Dubai', 'Abu Dhabi', 'Sharjah', 'Bangkok', 'Phuket',
      'Chiang Mai', 'Pattaya', 'Krabi', 'Singapore', 'Hanoi', 'Ho Chi Minh City', 'Da Nang', 'Hoi An', 'Ha Long']));
    expect(wave1.perCity).toBeGreaterThanOrEqual(10);
    expect(wave1.perCity).toBeLessThanOrEqual(15);
  });
});

/* ── discovery: wave 1 classes and filters, India unchanged ─────────────── */

const DUBAI = { lat: 25.07725, lon: 55.30927 };
const uri = (q: string) => ({ type: 'uri', value: `http://www.wikidata.org/entity/${q}` });
const lit = (v: string | number) => ({ type: 'literal', value: String(v) });
const row = (q: string, label: string, lat: number, lon: number, links: number, cls: string) => ({
  item: uri(q), itemLabel: lit(label), coord: lit(`Point(${lon} ${lat})`), links: lit(links), class: uri(cls),
  article: { type: 'uri', value: `https://en.wikipedia.org/wiki/${label.replace(/ /g, '_')}` },
});

describe('wave 1 discovery', () => {
  it('India keeps its class list and query; wave 1 appends its classes after it', () => {
    expect(classMapFor(undefined)).toBe(CLASS_MAP);
    expect(classMapFor(0)).toBe(CLASS_MAP);
    const w1 = classMapFor(1);
    expect(w1.slice(0, CLASS_MAP.length)).toEqual(CLASS_MAP);
    expect(w1.slice(CLASS_MAP.length)).toEqual(WAVE1_EXTRA_CLASSES);
    expect(buildSparql(DUBAI, 15)).toBe(buildSparql(DUBAI, 15, 300, CLASS_MAP, []));
    expect(buildSparql(DUBAI, 15)).not.toMatch(/Q199451|FILTER NOT EXISTS \{ \?item wdt:P31\/wdt:P279\?/);
    const q = buildSparql(DUBAI, 22, 300, w1, WAVE1_EXCLUDE_CLASSES);
    expect(q).toMatch(/wd:Q199451/);
    expect(q).toMatch(/VALUES \?no \{ wd:Q852190 wd:Q1021645 \}/);
  });

  it('a wave 1 class labels an item only when no India class matched it', () => {
    const json: SparqlJson = { results: { bindings: [
      row('Q12495', 'Burj Khalifa', 25.1972, 55.2744, 142, 'Q2319498'),
      row('Q12495', 'Burj Khalifa', 25.1972, 55.2744, 142, 'Q1440300'),
      row('Q1088', 'Dubai Fountain', 25.1955, 55.2754, 27, 'Q483453'),
    ] } };
    const india = parseSparql(json);
    expect(india.map((i) => i.qid)).toEqual(['Q12495']);
    const items = parseSparql(json, classMapFor(1));
    const by = new Map(items.map((i) => [i.qid, i.info.typeLabel]));
    expect(by.get('Q12495')).toBe('Landmark');
    expect(by.get('Q1088')).toBe('Fountain');
  });

  it('pickTop for wave 1: the city itself is not a place in it, and one type cannot fill the list', () => {
    const it = (qid: string, name: string, links: number, typeLabel = 'Bridge'): DiscoveredItem => ({
      qid, name, lat: 16.06 + Number(qid.slice(1)) / 100, lon: 108.22, sitelinks: links,
      info: { category: 'places', typeKey: 'landmark', typeLabel }, imageFile: null, enwiki: name,
    });
    const items = [
      it('Q1', 'Da Nang Island', 90, 'Island'), it('Q2', 'Da Nang', 80, 'Island'),
      it('Q3', 'Dragon Bridge', 19), it('Q4', 'Han Bridge', 12), it('Q5', 'Thuan Phuoc Bridge', 9),
      it('Q6', 'Tran Thi Ly Bridge', 8), it('Q7', 'Tien Son Bridge', 3), it('Q8', 'Museum of Cham Sculpture', 12, 'Museum'),
    ];
    const centre = { lat: 16.06, lon: 108.22 };
    const india = pickTop(items, centre, 14, 13);
    expect(india).toHaveLength(8);
    const w1 = pickTop(items, centre, 14, 13, { maxPerType: WAVE1_MAX_PER_TYPE, cityName: 'Da Nang' });
    expect(w1.map((i) => i.name)).not.toContain('Da Nang Island');
    expect(w1.map((i) => i.name)).not.toContain('Da Nang');
    expect(w1.filter((i) => i.info.typeLabel === 'Bridge')).toHaveLength(WAVE1_MAX_PER_TYPE);
    expect(w1.map((i) => i.name)).toContain('Museum of Cham Sculpture');
  });
});

/* ── facts: research only abroad, never rupees ─────────────────────────── */

describe('wave 1 facts', () => {
  it('official sites are fetched only for India (and for entries with no country)', () => {
    expect(officialFetchAllowed('india')).toBe(true);
    expect(officialFetchAllowed(null)).toBe(true);
    for (const c of ['thailand', 'united-arab-emirates', 'singapore', 'vietnam']) expect(officialFetchAllowed(c)).toBe(false);
  });

  it('G1 fails a rupee amount on a page outside India, even one a fact gives', () => {
    const facts = [{ ref: 'c1', type: 'price', key: 'entry_fee', value: '₹500', confidence: 'high' as const }];
    const copy: DraftCopy = {
      answer: 'Wat Arun costs ₹500 to enter.',
      blocks: [{ heading: 'Entry', bodyMd: 'You pay ₹500 at the gate.', citedFactIds: ['c1'] }],
      faqs: [],
    };
    const ctx = (countryName: string): GateContext => ({
      entity: { id: 1, name: 'Wat Arun', category: 'culture', typeLabel: 'Temple', aliases: [], cityName: 'Bangkok',
        stateName: 'Bangkok', countryName, neighbourhoods: [], lat: 13.74, lon: 100.49, hasHeroImage: true },
      city: { lat: 13.75, lon: 100.5, radiusKm: 40 },
      facts, sources: [], images: [], research: [], openConflicts: [], sameTypeTexts: [],
    });
    const abroad = gateG1(copy, ctx('Thailand'));
    expect(abroad.passed).toBe(false);
    expect(abroad.reasons.join(' ')).toMatch(/rupee amount/);
    expect(gateG1(copy, ctx('India')).reasons.join(' ')).not.toMatch(/rupee/);
    expect(isIndiaCountry(null)).toBe(true);
    for (const s of ['₹200', 'Rs. 50', 'Rs 50', 'INR 300', '300 rupees']) expect(RUPEE_RE.test(s), s).toBe(true);
    for (const s of ['100 baht', 'AED 169', 'SGD 32', '50,000 dong', 'Rsvp', 'Prince']) expect(RUPEE_RE.test(s), s).toBe(false);
  });
});

/* ── publish rules ─────────────────────────────────────────────────────── */

describe('country page gate (roadmap §6)', () => {
  const geo = { capital: 'Bangkok', currencyCode: 'THB', languages: 'th,en', timezone: 'Asia/Bangkok' };

  it('stays noindex with the gazetteer facts alone, whatever the city count', () => {
    const g = countryGate({ ...geo, publishedCities: 5 });
    expect(g.indexable).toBe(false);
    expect(g.sourcedFacts).toEqual(['capital', 'currency', 'languages', 'time_zone']);
    expect(g.reasons[0]).toMatch(/4 sourced facts; the minimum is 8/);
  });

  it(`needs ${COUNTRY_MIN_FACTS} sourced facts and ${COUNTRY_MIN_CITIES} published cities`, () => {
    const all = ['plug_voltage', 'driving_side', 'best_seasons', 'visa_link'] as const;
    expect(countryGate({ ...geo, extraSourced: [...all], publishedCities: 3 }).indexable).toBe(true);
    expect(countryGate({ ...geo, extraSourced: [...all], publishedCities: 2 }).indexable).toBe(false);
    expect(countryGate({ ...geo, extraSourced: all.slice(0, 3), publishedCities: 9 }).indexable).toBe(false);
    expect(countryGate({ capital: null, currencyCode: null, languages: null, timezone: null, publishedCities: 0 }).sourcedFacts).toEqual([]);
  });

  it('the city publish rule is the same for a city outside India', () => {
    const intro = 'Bangkok sits on the Chao Phraya river. You reach the old town by boat.\n\nThe Grand Palace and Wat Arun face each other across the water. Most temples open in the morning, so plan to start early and keep the afternoon for the markets.';
    const ready = Array.from({ length: 8 }, (_, i) => ({ category: i < 4 ? 'places' : 'culture', state: 'approved', hasHero: true }));
    expect(cityPublishCheck({ intro, bestMonths: [], bestMonthsSourced: false, entities: ready, hasHeroImage: true }).ok).toBe(true);
    const drafts = ready.map((e) => ({ ...e, state: 'research' }));
    expect(cityPublishCheck({ intro, bestMonths: [], bestMonthsSourced: false, entities: drafts, hasHeroImage: true }).ok).toBe(false);
  });

  it('category list is unchanged', () => {
    expect([...CATEGORIES]).toEqual(['places', 'food', 'culture', 'experiences']);
  });
});
