import { describe, expect, it } from 'vitest';
import {
  buildSparql, commonsFileName, nameKey, parsePoint, parseSparql, pickTop, planDiscovery, radiusFor, samePlace, uniqueSlug,
  MIN_SITELINKS, type DiscoveredItem, type ExistingEntity, type SparqlJson,
} from '@/pipeline/discover';
import { cityPublishCheck, stateAfterApproval, type CityPublishInput } from '@/lib/city-publish';
import { computeConfidence, researchPolicyFromEnv } from '@/pipeline/confidence';
import { verifyCandidates } from '@/pipeline/verify';
import { gateG6 } from '@/pipeline/gates';
import { batchFor, planRequests } from '@/pipeline/jobs';
import type { DraftCopy, GateContext } from '@/pipeline/types';
import wave from '../../data/india-wave0.json';

/* ── discovery: fixture SPARQL JSON, no network ───────────────────────────── */

const AGRA = { lat: 27.18333, lon: 78.01667 };
const uri = (q: string) => ({ type: 'uri', value: `http://www.wikidata.org/entity/${q}` });
const lit = (v: string | number) => ({ type: 'literal', value: String(v) });
const row = (o: { q: string; label: string; lon: number; lat: number; links: number; cls: string; image?: string; article?: string }) => ({
  item: uri(o.q),
  itemLabel: lit(o.label),
  coord: lit(`Point(${o.lon} ${o.lat})`),
  links: lit(o.links),
  class: uri(o.cls),
  ...(o.image ? { image: { type: 'uri', value: `http://commons.wikimedia.org/wiki/Special:FilePath/${o.image}` } } : {}),
  article: { type: 'uri', value: `https://en.wikipedia.org/wiki/${o.article ?? o.label.replace(/ /g, '_')}` },
});

const FIXTURE: SparqlJson = {
  results: {
    bindings: [
      // One item comes back once per matching class and image: it must become one entry.
      row({ q: 'Q9141', label: 'Taj Mahal', lon: 78.0421, lat: 27.175, links: 188, cls: 'Q162875', image: 'Taj%20Mahal%2C%20Agra%2C%20India.jpg' }),
      row({ q: 'Q9141', label: 'Taj Mahal', lon: 78.0421, lat: 27.175, links: 188, cls: 'Q4989906', image: 'Taj%20Mahal%2C%20Agra%2C%20India.jpg' }),
      row({ q: 'Q171857', label: 'Agra Fort', lon: 78.0211, lat: 27.1795, links: 78, cls: 'Q57821' }),
      row({ q: 'Q171857', label: 'Agra Fort', lon: 78.0211, lat: 27.1795, links: 78, cls: 'Q1785071' }),
      // A church is also a (generic) temple one class up: the specific label wins.
      row({ q: 'Q3585487', label: "Akbar's Church", lon: 78.02, lat: 27.19, links: 6, cls: 'Q44539' }),
      row({ q: 'Q3585487', label: "Akbar's Church", lon: 78.02, lat: 27.19, links: 6, cls: 'Q16970' }),
      row({ q: 'Q6127147', label: 'Jama Masjid', lon: 78.0156, lat: 27.1829, links: 18, cls: 'Q32815' }),
      // No English label: the label service echoes the id.
      row({ q: 'Q999001', label: 'Q999001', lon: 78.02, lat: 27.18, links: 9, cls: 'Q44539' }),
      // A class outside the map is ignored.
      row({ q: 'Q999002', label: 'Agra Cantt railway station', lon: 78.0, lat: 27.16, links: 12, cls: 'Q55488' }),
      // Far outside the radius.
      row({ q: 'Q999003', label: 'Fatehpur Sikri', lon: 77.6609, lat: 27.0945, links: 60, cls: 'Q57821' }),
      // Too thin (one wiki).
      row({ q: 'Q999004', label: 'Small Shrine', lon: 78.01, lat: 27.18, links: 1, cls: 'Q697295' }),
      // A second record of the Taj Mahal 20 m away, named as its complex.
      row({ q: 'Q999005', label: 'Taj Mahal complex', lon: 78.0422, lat: 27.1751, links: 20, cls: 'Q839954' }),
    ],
  },
};

describe('discovery parsing', () => {
  const items = parseSparql(FIXTURE);
  const byId = new Map(items.map((i) => [i.qid, i]));

  it('one entry per item, the most specific class, image file and article kept', () => {
    expect(items.filter((i) => i.qid === 'Q9141')).toHaveLength(1);
    const taj = byId.get('Q9141')!;
    expect(taj.info).toEqual({ category: 'places', typeKey: 'monument', typeLabel: 'Mausoleum' });
    expect(taj.imageFile).toBe('Taj Mahal, Agra, India.jpg');
    expect(taj.enwiki).toBe('Taj Mahal');
    expect(taj).toMatchObject({ lat: 27.175, lon: 78.0421, sitelinks: 188 });
    expect(byId.get('Q171857')!.info.typeLabel).toBe('Fort');
    expect(byId.get('Q3585487')!.info).toEqual({ category: 'culture', typeKey: 'church', typeLabel: 'Church' });
    expect(byId.get('Q6127147')!.info.category).toBe('culture');
  });

  it('drops rows without an English label or outside the class map', () => {
    expect(byId.has('Q999001')).toBe(false);
    expect(byId.has('Q999002')).toBe(false);
  });

  it('pickTop: inside the radius, above the sitelink floor, one per spot, best-linked first', () => {
    const top = pickTop(items, AGRA, 12, 10);
    expect(top.map((t) => t.qid)).toEqual(['Q9141', 'Q171857', 'Q6127147', 'Q3585487']);
    expect(MIN_SITELINKS).toBe(2);
    expect(pickTop(items, AGRA, 12, 2).map((t) => t.qid)).toEqual(['Q9141', 'Q171857']);
  });

  it('helpers', () => {
    expect(parsePoint('Point(78.0421 27.175)')).toEqual({ lat: 27.175, lon: 78.0421 });
    expect(parsePoint('nonsense')).toBeNull();
    expect(commonsFileName('http://commons.wikimedia.org/wiki/Special:FilePath/Amber_Fort.jpg')).toBe('Amber Fort.jpg');
    expect(commonsFileName(undefined)).toBeNull();
    expect(nameKey('Humayun’s Tomb')).toBe(nameKey("Humayun's tomb"));
    expect(radiusFor(4_600_000)).toBe(15);
    expect(radiusFor(66_000)).toBe(6);
    expect(radiusFor(66_000, 8)).toBe(8);
    expect(uniqueSlug('jama-masjid', new Set(['jama-masjid', 'jama-masjid-2']))).toBe('jama-masjid-3');
    expect(samePlace({ name: 'Qutb Minar', lat: 28.5245, lon: 77.1855 }, { name: 'Qutb Minar complex', lat: 28.5244, lon: 77.1852 })).toBe(true);
    expect(samePlace({ name: 'Jal Mahal', lat: 26.9535, lon: 75.8462 }, { name: 'Amer Fort', lat: 26.9855, lon: 75.8513 })).toBe(false);
  });

  it('the query asks for coordinates in the radius, an English article and no demolished items', () => {
    const q = buildSparql(AGRA, 12);
    expect(q).toContain('Point(78.01667 27.18333)');
    expect(q).toContain('wikibase:radius "12"');
    expect(q).toContain('<https://en.wikipedia.org/>');
    expect(q).toContain('wdt:P576');
    expect(q).toContain('wd:Q1473950'); // stepwell
  });
});

describe('discovery idempotency', () => {
  const items = pickTop(parseSparql(FIXTURE), AGRA, 12, 10);
  const CITY = 363;

  it('first run creates every item; a re-run with those rows creates nothing', () => {
    const first = planDiscovery(items, CITY, []);
    expect(first.every((p) => p.kind === 'create')).toBe(true);
    const stored: ExistingEntity[] = items.map((it, i) => ({
      id: 1000 + i, cityId: CITY, name: it.name, aliases: [], wikidataId: it.qid, state: 'research', lat: it.lat, lon: it.lon,
    }));
    const second = planDiscovery(items, CITY, stored);
    expect(second.map((p) => p.kind)).toEqual(items.map(() => 'skip'));
  });

  it('matches on the Wikidata id anywhere, then on the name in the city', () => {
    const existing: ExistingEntity[] = [
      { id: 1, cityId: 99, name: 'Something else', aliases: [], wikidataId: 'Q9141', state: 'published' },
      { id: 2, cityId: CITY, name: 'Agra Fort', aliases: [], wikidataId: null, state: 'published' },
      { id: 3, cityId: CITY, name: 'Jama Masjid', aliases: [], wikidataId: null, state: 'research' },
      { id: 4, cityId: 5, name: "Akbar's Church", aliases: [], wikidataId: null, state: 'research' },
    ];
    const plan = new Map(planDiscovery(items, CITY, existing).map((p) => [p.item.qid, p]));
    expect(plan.get('Q9141')).toMatchObject({ kind: 'skip', why: 'wikidata id', entityId: 1 });
    // A published row is never touched, not even to add the id.
    expect(plan.get('Q171857')).toMatchObject({ kind: 'skip', why: 'name in city', entityId: 2 });
    // An unpublished row without an id gets it.
    expect(plan.get('Q6127147')).toMatchObject({ kind: 'link', entityId: 3 });
    // Same name in another city is a different place.
    expect(plan.get('Q3585487')).toMatchObject({ kind: 'create' });
  });

  it('a second record of an existing place (same spot) is not created', () => {
    const existing: ExistingEntity[] = [
      { id: 7, cityId: CITY, name: 'Rauza-i-Munawwara', aliases: [], wikidataId: 'Q1', state: 'published', lat: 27.17505, lon: 78.04215 },
    ];
    const plan = planDiscovery(items, CITY, existing);
    expect(plan.find((p) => p.item.qid === 'Q9141')).toMatchObject({ kind: 'skip', why: 'same place in city' });
  });
});

describe('wave 0 city list', () => {
  const list = wave as { perCity: number; cities: { name: string; geonamesId: number; published?: boolean }[] };
  it('holds the 8 live cities and about 32 more, each once', () => {
    expect(list.cities.filter((c) => c.published)).toHaveLength(8);
    expect(list.cities.length).toBeGreaterThanOrEqual(38);
    expect(new Set(list.cities.map((c) => c.geonamesId)).size).toBe(list.cities.length);
    expect(list.perCity).toBeGreaterThanOrEqual(10);
    expect(list.perCity).toBeLessThanOrEqual(15);
  });
});

/* ── city publish rule ────────────────────────────────────────────────────── */

const INTRO = [
  'Agra sits on the Yamuna in Uttar Pradesh. You come here for the Taj Mahal and the red walls of Agra Fort.',
  'Most places in this guide are a short ride apart. Each one lists when it is open and what a ticket costs.',
  'Start early. The light on the marble is softest before the crowds arrive.',
].join('\n\n');
const places = (n: number, category = 'places', state = 'approved', hasHero = true) =>
  Array.from({ length: n }, () => ({ category, state, hasHero }));
const city = (over: Partial<CityPublishInput> = {}): CityPublishInput => ({
  intro: INTRO, bestMonths: [], bestMonthsSourced: false,
  entities: [...places(5), ...places(3, 'culture')], hasHeroImage: true, ...over,
});

describe('city publish rule (roadmap §6)', () => {
  it('passes with an intro, 8 approved places in 2 categories and a hero', () => {
    const r = cityPublishCheck(city());
    expect(r.reasons).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.indexable).toBe(8);
    expect(r.categories).toEqual(['culture', 'places']);
  });

  it('counts only approved or published places with a photo', () => {
    const r = cityPublishCheck(city({ entities: [...places(5), ...places(2, 'culture'), ...places(4, 'culture', 'research'), ...places(1, 'culture', 'approved', false)] }));
    expect(r.ok).toBe(false);
    expect(r.indexable).toBe(7);
    expect(r.reasons.join(' ')).toMatch(/7 indexable entries/);
  });

  it('needs two categories, a hero, an intro, and no unsourced best months', () => {
    expect(cityPublishCheck(city({ entities: places(9) })).reasons.join(' ')).toMatch(/1 category/);
    expect(cityPublishCheck(city({ hasHeroImage: false })).reasons).toContain('no cleared hero image for the city');
    expect(cityPublishCheck(city({ intro: null })).reasons).toContain('no approved intro');
    expect(cityPublishCheck(city({ bestMonths: [10, 11] })).reasons.join(' ')).toMatch(/not sourced/);
    expect(cityPublishCheck(city({ bestMonths: [10, 11], bestMonthsSourced: true })).ok).toBe(true);
  });

  it('holds the intro to the readability rules (G10)', () => {
    const wall = `${'You can walk along the river and see the old walls and the gardens and the gates '.repeat(4)}today.`;
    const r = cityPublishCheck(city({ intro: wall }));
    expect(r.ok).toBe(false);
    expect(r.reasons.some((x) => x.startsWith('readability:'))).toBe(true);
  });

  it('an approved place goes live only when its city is live', () => {
    expect(stateAfterApproval('ai_draft', 'published')).toBe('published');
    expect(stateAfterApproval('ai_draft', 'draft')).toBe('approved');
    expect(stateAfterApproval('research', null)).toBe('approved');
    expect(stateAfterApproval('published', 'published')).toBeNull();
  });
});

/* ── research policy (owner, 2026-12-17) ─────────────────────────────────── */

describe('research facts policy', () => {
  const wiki = { tier: 6, publisher: 'Wikipedia', research: true };
  const voyage = { tier: 6, publisher: 'Wikivoyage', research: true };

  it('off: research text alone stays low', () => {
    expect(computeConfidence([wiki]).confidence).toBe('low');
    expect(computeConfidence([wiki, voyage]).confidence).toBe('low');
  });

  it('on: research text stands at medium, never high', () => {
    const on = { researchCounts: true };
    expect(computeConfidence([wiki], on).confidence).toBe('medium');
    expect(computeConfidence([wiki, voyage], on).confidence).toBe('medium');
    expect(computeConfidence([{ tier: 4, publisher: 'Wikidata' }, wiki], on).confidence).toBe('medium');
    // Two real tier ≤ 4 publishers are still high, as before.
    expect(computeConfidence([{ tier: 4, publisher: 'Wikidata' }, { tier: 4, publisher: 'OpenStreetMap' }], on).confidence).toBe('high');
  });

  it('reads the flag from the environment', () => {
    expect(researchPolicyFromEnv({ PIPELINE_RESEARCH_FACTS: '1' }).researchCounts).toBe(true);
    expect(researchPolicyFromEnv({}).researchCounts).toBe(false);
  });

  it('verify: a quoted research claim is medium under the policy; a misquote is still rejected', () => {
    const doc = 'The tomb was built in 1632 by Shah Jahan. It took 22 years.';
    const base = {
      entityId: 1, entity: { lat: 27.175, lon: 78.042 }, city: { lat: 27.18, lon: 78.02, radiusKm: 40 }, liveFacts: [],
      candidates: [
        { id: 1, type: 'history', key: 'built_year', value: 'Built in 1632', quote: 'The tomb was built in 1632 by Shah Jahan.', tier: 6, publisher: 'Wikipedia', sourceTitle: 'Wikipedia — Taj Mahal', docText: doc, research: true },
        { id: 2, type: 'history', key: 'took_years', value: 'Took 25 years', quote: 'It took 22 years.', tier: 6, publisher: 'Wikipedia', sourceTitle: 'Wikipedia — Taj Mahal', docText: doc, research: true },
      ],
    };
    const off = verifyCandidates(base).candidates;
    expect(off.find((c) => c.id === 1)!.confidence).toBe('low');
    const on = verifyCandidates({ ...base, policy: { researchCounts: true } }).candidates;
    expect(on.find((c) => c.id === 1)).toMatchObject({ status: 'verified', confidence: 'medium' });
    expect(on.find((c) => c.id === 2)!.status).toBe('rejected');
  });

  it('G6: a research-sourced page passes with a tier 4 source only under the policy', () => {
    const copy: DraftCopy = {
      answer: 'x',
      blocks: [{ heading: 'a', bodyMd: 'b', citedFactIds: [] }, { heading: 'c', bodyMd: 'd', citedFactIds: [] }],
      faqs: [{ question: 'q?', answer: 'a', citedFactIds: [] }, { question: 'r?', answer: 'b', citedFactIds: [] }],
    };
    const facts = ['c1', 'c2', 'c3', 'c4'].map((ref) => ({ ref, type: 'history', key: ref, value: 'v', confidence: 'medium' as const }));
    const ctx: GateContext = {
      entity: { id: 9, name: 'Taj Mahal', category: 'places', typeLabel: 'Mausoleum', aliases: [], cityName: 'Agra', stateName: 'Uttar Pradesh',
        countryName: 'India', neighbourhoods: [], lat: 27.175, lon: 78.042, hasHeroImage: true },
      city: { lat: 27.18, lon: 78.02, radiusKm: 40 },
      facts,
      sources: [{ title: 'Wikidata Q9141', licence: 'CC0', tier: 4, publisher: 'Wikidata' },
        { title: 'Wikipedia — Taj Mahal', licence: 'CC BY-SA 4.0', tier: 6, publisher: 'Wikipedia' }],
      images: [], research: [], openConflicts: [], sameTypeTexts: [],
    };
    const strict = gateG6(copy, ctx);
    expect(strict.passed).toBe(false);
    expect(strict.reasons).toContain('no tier 1–3 source');
    const policy = gateG6(copy, { ...ctx, researchFacts: true });
    expect(policy.passed).toBe(true);
    expect(policy.reasons.join(' ')).toMatch(/research-sourced/);
    // Research text alone (no open-data source) still fails.
    expect(gateG6(copy, { ...ctx, researchFacts: true, sources: ctx.sources.slice(1) }).passed).toBe(false);
  });
});

/* ── batching: several entries per cold CLI call ─────────────────────────── */

describe('batching per stage', () => {
  const jobs = (stage: 'extract' | 'write' | 'judge' | 'rewrite', n: number, from = 1) =>
    Array.from({ length: n }, (_, i) => ({ id: from + i, stage }));

  it('batch sizes per purpose', () => {
    expect(batchFor(3, 'extract')).toBe(3);
    expect(batchFor({ extract: 3, judge: 4 }, 'judge')).toBe(4);
    expect(batchFor({ extract: 3 }, 'write')).toBe(2);
    expect(batchFor({ write: 0 }, 'write')).toBe(1);
  });

  it('9 entries at batch 3 is 3 calls per stage, and the cap still holds', () => {
    const plan = planRequests([...jobs('extract', 9)], { maxCalls: 12, callsUsed: 0, pending: 0 }, { extract: 3, write: 3, judge: 4 });
    expect(plan.requests.map((r) => r.jobs.length)).toEqual([3, 3, 3]);
    expect(plan.capped).toBe(false);
    const judge = planRequests(jobs('judge', 9), { maxCalls: 12, callsUsed: 0, pending: 0 }, { judge: 4 });
    expect(judge.requests.map((r) => r.jobs.length)).toEqual([4, 4, 1]);
    const capped = planRequests(jobs('write', 9), { maxCalls: 12, callsUsed: 11, pending: 0 }, 3);
    expect(capped.requests).toHaveLength(1);
    expect(capped.capped).toBe(true);
  });

  it('rewrites never share a call with first drafts', () => {
    const plan = planRequests([...jobs('write', 2), ...jobs('rewrite', 2, 10)], { maxCalls: 12, callsUsed: 0, pending: 0 }, 3);
    expect(plan.requests).toHaveLength(2);
    expect(plan.requests.every((r) => new Set(r.jobs.map((j) => j.stage)).size === 1)).toBe(true);
  });
});

export type { DiscoveredItem };

/* ── extract replies are checked fact by fact ────────────────────────────── */

import { parseExtractReply } from '@/pipeline/schemas';

describe('extract reply parsing', () => {
  it('drops a malformed fact and keeps the rest (first wave 0 run: 3 of 42 bad)', () => {
    const text = JSON.stringify({ entities: [
      { entity_id: 117, facts: [
        { doc_id: 4, type: 'price', key: 'entry_fee_indian', value: 'Indian entry fee is 50 rupees', quote: '50/-' },
        { doc_id: 4, type: 'opening_hours', value: 'Open from sunrise', quote: 'Visiting hours: 30 Minutes before Sunrise' },
        { doc_id: 4, type: 'history', key: 'built_year', value: 'Built in 1632', quote: 'It was built in 1632.' },
      ] },
      { entity_id: 139, facts: [{ doc_id: 9, type: 'history', key: 'opened_year', value: 'Opened in 1921', quote: 'The memorial opened in 1921.' }] },
    ] });
    const { reply, dropped } = parseExtractReply(`Here it is:\n${text}`);
    expect(dropped).toBe(2);
    expect(reply.entities.map((e) => e.facts.length)).toEqual([1, 1]);
    expect(reply.entities[0]!.facts[0]!.key).toBe('built_year');
  });

  it('a broken envelope still fails the whole reply', () => {
    expect(() => parseExtractReply('{"entities":[]}')).toThrow(/schema/);
    expect(() => parseExtractReply('{"entities":[{"facts":[]}]}')).toThrow(/schema/);
  });
});
