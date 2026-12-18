import { describe, expect, it } from 'vitest';
import { loadCorpus, NOW } from './helpers/corpus';
import { parseAsk } from '@/lib/ask/intent';
import { answerQuestion, starterQuestions } from '@/lib/ask/answer';
import { sentenceText } from '@/lib/ask/cite';
import { closedDays, hoursSpan, monthsInText } from '@/lib/ask/time';
import { buildCompare, indexableComparePairs, NOT_VERIFIED, pairSlug, COMPARE_INDEX_MIN_ROWS } from '@/lib/compare';
import { buildPlan, moveStop, orderString, parsePlanParams, planQuery, groupByDistance, type PlanResult } from '@/lib/planner';
import { handleRpc, TOOLS, resolvePlace } from '@/lib/mcp';
import { createLimiter } from '@/lib/rate-limit';
import { buildLlmsTxt } from '@/lib/llms';

const c = loadCorpus();
const id = (slug: string) => c.entities.find((e) => e.slug === slug)!.id;
const city = (slug: string) => c.cities.find((x) => x.slug === slug)!.id;
const p = (q: string) => parseAsk(q, c, { now: NOW });

/* ── the intent parser: 40 real-style questions ─────────────────────────── */

describe('Ask intent parser', () => {
  const cases: [string, Partial<{ kind: string; city: string; entity: string; category: string; type: string; month: number; factType: string; filter: string; days: number; unsupported: string }>][] = [
    ['Where should I go in December?', { kind: 'best_time', month: 12 }],
    ['where to travel in dec', { kind: 'best_time', month: 12 }],
    ['Best time to visit Udaipur', { kind: 'best_time', city: 'udaipur' }],
    ['when should i visit jaipur', { kind: 'best_time', city: 'jaipur' }],
    ['which cities are good in winter', { kind: 'best_time', month: 1 }],
    ['weather in jaipur in january', { kind: 'best_time', city: 'jaipur', month: 1 }],
    ['When is Amer Fort open?', { kind: 'entity_fact', entity: 'amer-fort', factType: 'opening_hours' }],
    ['amber fort timings', { kind: 'entity_fact', entity: 'amer-fort', factType: 'opening_hours' }],
    ['is karims open on monday', { kind: 'entity_fact', entity: 'karims', factType: 'opening_hours', filter: 'openOn' }],
    ['how long do i need at mehrangarh', { kind: 'entity_fact', entity: 'mehrangarh-fort', factType: 'duration' }],
    ['How do I reach Qutb Minar?', { kind: 'entity_fact', entity: 'qutb-minar', factType: 'transit' }],
    ['is hawa mahal crowded', { kind: 'entity_fact', entity: 'hawa-mahal', factType: 'crowd' }],
    ['what is laxmi misthan bhandar famous for', { kind: 'entity_fact', entity: 'laxmi-misthan-bhandar', factType: 'signature' }],
    ['entry fee for city palace udaipur', { kind: 'entity_fact', entity: 'city-palace-udaipur', factType: 'price' }],
    ['what is gangaur', { kind: 'entity_fact', entity: 'gangaur-festival' }],
    ['vegetarian food in jaipur', { kind: 'list', city: 'jaipur', category: 'food', filter: 'veg' }],
    ['pure veg places to eat in varanasi', { kind: 'list', city: 'varanasi', filter: 'veg' }],
    ['forts near Jaipur', { kind: 'list', city: 'jaipur', type: 'fort' }],
    ['temples in udaipur', { kind: 'list', city: 'udaipur', type: 'temple' }],
    ['street food in mumbai', { kind: 'list', city: 'mumbai', type: 'street_food' }],
    ['free entry places in delhi', { kind: 'list', city: 'delhi', filter: 'freeEntry' }],
    ['late night food in bombay', { kind: 'list', city: 'mumbai', filter: 'late' }],
    ['places i can reach by metro in delhi', { kind: 'list', city: 'delhi', filter: 'metro' }],
    ['quick visits in delhi', { kind: 'list', city: 'delhi', filter: 'durationMax' }],
    ['things to do in bangalore', { kind: 'list', city: 'bengaluru' }],
    ['places in rajasthan', { kind: 'list', category: 'places' }],
    ['cafes in pink city', { kind: 'list', city: 'jaipur', type: 'cafe' }],
    ['what is near hawa mahal', { kind: 'nearby', entity: 'hawa-mahal' }],
    ['food near jantar mantar', { kind: 'nearby', entity: 'jantar-mantar' }],
    ['jaipur vs udaipur', { kind: 'compare' }],
    ['Which is better, Jodhpur or Udaipur?', { kind: 'compare' }],
    ['compare amer fort and mehrangarh fort', { kind: 'compare' }],
    ['3 days in jaipur', { kind: 'plan', city: 'jaipur', days: 3 }],
    ['plan a weekend in delhi', { kind: 'plan', city: 'delhi', days: 2 }],
    ['one day itinerary for varanasi', { kind: 'plan', city: 'varanasi', days: 1 }],
    ['10 days in mumbai', { kind: 'plan', city: 'mumbai', days: 5 }],
    ['hotels in goa', { kind: 'unsupported', city: 'panaji', unsupported: 'hotels' }],
    ['cheap flights to delhi', { kind: 'unsupported', unsupported: 'bookings' }],
    ['do i need a visa', { kind: 'unsupported', unsupported: 'visa' }],
    ['what can you answer', { kind: 'coverage' }],
    ['things to do in kochi', { kind: 'list' }],
  ];

  it('has at least 30 cases', () => expect(cases.length).toBeGreaterThanOrEqual(30));

  for (const [q, want] of cases) {
    it(q, () => {
      const i = p(q);
      if (want.kind) expect(i.kind, 'kind').toBe(want.kind);
      if (want.city) expect(i.cityIds, 'city').toContain(city(want.city));
      if (want.entity) expect(i.entityIds, 'entity').toContain(id(want.entity));
      if (want.category) expect(i.category, 'category').toBe(want.category);
      if (want.type) expect(i.typeKeys, 'type').toContain(want.type);
      if (want.month) expect(i.months, 'month').toContain(want.month);
      if (want.factType) expect(i.factType, 'fact').toBe(want.factType);
      if (want.filter) expect(i.filters, 'filter').toHaveProperty(want.filter);
      if (want.days) expect(i.days, 'days').toBe(want.days);
      if (want.unsupported) expect(i.unsupported, 'unsupported').toBe(want.unsupported);
    });
  }

  it('does not read a place name as a filter: "Sun City" is Jodhpur, not Sunday', () => {
    const i = p('food in sun city');
    expect(i.cityIds).toEqual([city('jodhpur')]);
    expect(i.filters.openOn).toBeUndefined();
  });

  it('leaves an uncovered place in `rest` for the world lookup', () => {
    expect(p('things to do in kochi').rest).toBe('kochi');
    expect(p('things to do in kochi').cityIds).toEqual([]);
  });

  it('uses the page context only when the question names no place', () => {
    expect(p('x').entityIds).toEqual([]);
    expect(parseAsk('When is it open?', c, { now: NOW, ctx: { entityId: id('amer-fort') } }).entityIds).toEqual([id('amer-fort')]);
    expect(parseAsk('When is Hawa Mahal open?', c, { now: NOW, ctx: { entityId: id('amer-fort') } }).entityIds).toEqual([id('hawa-mahal')]);
  });
});

/* ── answers ────────────────────────────────────────────────────────────── */

const SAMPLE = [
  'Where should I go in December?', 'When is Amer Fort open?', 'vegetarian food in jaipur', 'forts near Jaipur',
  'free entry places in delhi', 'jaipur vs udaipur', '3 days in jaipur', 'what is near hawa mahal', 'hotels in goa',
  'how long do i need at mehrangarh', 'late night food in mumbai', 'weather in jaipur in january', 'what can you answer',
];

describe('Ask answers', () => {
  it('every answer is grounded: each footnote is a live fact whose value sits next to its reference', () => {
    const live = new Map(c.entities.flatMap((e) => e.facts).map((f) => [f.id, f]));
    for (const q of SAMPLE) {
      const a = answerQuestion(c, q, { now: NOW });
      expect(a.grounded, q).toBe(true);
      for (const n of a.footnotes) if (n.factId !== null) expect(live.get(n.factId)?.value, q).toBe(n.value);
      for (const s of [...a.lead, ...a.after, ...a.items.flatMap((i) => i.lines)]) {
        for (const seg of s.segs) if (typeof seg !== 'string') expect(sentenceText(s), q).toContain(a.footnotes[seg.ref - 1]!.value);
      }
    }
  });

  it('answers a fact question with the exact fact value and its source', () => {
    const a = answerQuestion(c, 'When is Amer Fort open?', { now: NOW });
    expect(sentenceText(a.lead[0]!)).toBe('Hours at Amer Fort: 8:00–17:30.');
    expect(a.footnotes[0]!.sources.length).toBeGreaterThan(0);
    expect(a.footnotes[0]!.href).toBe('/india/rajasthan/jaipur/places/amer-fort');
  });

  it('never declares a winner and never invents a price', () => {
    for (const q of SAMPLE) {
      const a = answerQuestion(c, q, { now: NOW });
      const text = [...a.lead, ...a.after, ...a.items.flatMap((i) => i.lines)].map(sentenceText).join(' ');
      expect(text, q).not.toMatch(/\b(?:better|best choice|winner|must-see|we recommend)\b/i);
      expect(text, q).not.toMatch(/₹/);
    }
  });

  it('says what it covers when the data is missing', () => {
    const free = answerQuestion(c, 'free entry places in delhi', { now: NOW });
    expect(free.coverage).toBe(true);
    expect(sentenceText(free.lead[0]!)).toMatch(/no current, checked entry prices/);
    const hotel = answerQuestion(c, 'hotels in goa', { now: NOW });
    expect(hotel.coverage).toBe(true);
    expect(hotel.links.map((l) => l.href)).toContain('/india/goa/panaji');
  });

  it('an uncovered place gets its place card and the nearest covered cities', () => {
    const a = answerQuestion(c, 'things to do in kochi', {
      now: NOW, uncovered: { name: 'Kochi', href: '/india/kerala/kochi', nearest: [{ name: 'Bengaluru', href: '/india/karnataka/bengaluru', km: 360 }] },
    });
    expect(sentenceText(a.lead[0]!)).toBe('FactTrail has no guide for Kochi yet.');
    expect(a.links[0]!.href).toBe('/india/kerala/kochi');
    expect(a.coverage).toBe(true);
  });

  it('expired facts never reach an answer', () => {
    const later = new Date('2031-01-01T00:00:00Z');
    const a = answerQuestion(c, 'When is Amer Fort open?', { now: later });
    expect(a.factIds).toEqual([]);
    expect(sentenceText(a.lead[0]!)).toMatch(/no current, checked hours/);
  });

  it('the starter questions all get a non-coverage answer', () => {
    const s = starterQuestions(c, NOW);
    expect(s.length).toBe(6);
    for (const q of s) expect(answerQuestion(c, q, { now: NOW }).coverage, q).toBe(false);
  });
});

/* ── small readers ──────────────────────────────────────────────────────── */

describe('season and hours readers', () => {
  it('reads month ranges that wrap the year', () => {
    expect(monthsInText('October to March').sort((a, b) => a - b)).toEqual([1, 2, 3, 10, 11, 12]);
    expect(monthsInText('March–April (Chaitra)')).toEqual([3, 4]);
    expect(monthsInText('Daily')).toEqual([]);
  });
  it('reads hours and closed days', () => {
    expect(closedDays('11:00–20:00, closed Sun')).toEqual(['sun']);
    expect(closedDays('6:30–11:30, 14:00–20:00, closed Mon')).toEqual(['mon']);
    expect(hoursSpan('19:00–01:00')).toEqual({ opens: 1140, closes: 1500 });
    expect(hoursSpan('Sunrise–sunset')).toEqual({ opens: null, closes: null });
  });
});

/* ── compare ────────────────────────────────────────────────────────────── */

describe('Compare', () => {
  it('one URL per pair: alphabetical slug', () => {
    expect(pairSlug('udaipur', 'jaipur')).toBe('jaipur-vs-udaipur');
    const r = buildCompare(c, 'udaipur-vs-jaipur', NOW);
    expect('error' in r).toBe(false);
    if (!('error' in r)) expect(r.slug).toBe('jaipur-vs-udaipur');
  });

  it('city vs city: shared fact rows, gaps say "Not verified yet", every cell cited', () => {
    const r = buildCompare(c, 'jaipur-vs-udaipur', NOW);
    if ('error' in r) throw new Error(r.error);
    expect(r.kind).toBe('city');
    expect(r.grounded).toBe(true);
    expect(r.rows.some((x) => x.a.empty || x.b.empty)).toBe(true);
    for (const row of r.rows) for (const cell of [row.a, row.b]) if (cell.empty) expect(cell.segs).toEqual([NOT_VERIFIED]);
    const summary = r.summary.map(sentenceText).join(' ');
    expect(summary).not.toMatch(/\b(?:better|winner|best choice|recommend)\b/i);
    expect(r.indexable).toBe(r.factRows >= COMPARE_INDEX_MIN_ROWS);
  });

  it('entity vs entity of the same kind', () => {
    const r = buildCompare(c, 'amer-fort-vs-mehrangarh-fort', NOW);
    if ('error' in r) throw new Error(r.error);
    expect(r.kind).toBe('entity');
    expect(r.rows.find((x) => x.label === 'Hours')!.bothFacts).toBe(true);
    expect(r.distanceKm).toBeGreaterThan(200);
    expect(r.indexable).toBe(false); // 10 fact rows on both sides is out of reach with today's data
  });

  it('refuses mixed kinds, unknown slugs, self-compare and bad slugs', () => {
    expect(buildCompare(c, 'amer-fort-vs-jaipur', NOW)).toEqual({ error: 'mismatch' });
    expect(buildCompare(c, 'jaipur-vs-atlantis', NOW)).toMatchObject({ error: 'not_found', missing: ['atlantis'] });
    expect(buildCompare(c, 'jaipur-vs-jaipur', NOW)).toEqual({ error: 'same' });
    expect(buildCompare(c, 'jaipur', NOW)).toEqual({ error: 'bad_slug' });
  });

  it('the sitemap lists only pairs that pass the index rule', () => {
    for (const slug of indexableComparePairs(c, NOW)) {
      const r = buildCompare(c, slug, NOW);
      expect(!('error' in r) && r.factRows >= COMPARE_INDEX_MIN_ROWS).toBe(true);
    }
  });
});

/* ── planner ────────────────────────────────────────────────────────────── */

describe('Trip planner', () => {
  const plan = (q: Record<string, string>) => buildPlan(c, parsePlanParams(q)!, NOW) as PlanResult;

  it('reads URL state with safe defaults and clamps days to 1-5', () => {
    expect(parsePlanParams({})).toBeNull();
    expect(parsePlanParams({ d: 'jaipur', days: '9' })!.days).toBe(5);
    expect(parsePlanParams({ d: 'jaipur', i: 'food,bogus' })!.interests).toEqual(['food']);
    expect(parsePlanParams({ d: '../x' })).toBeNull();
    const i = parsePlanParams({ d: 'jaipur', days: '2', i: 'places,food', pace: 'relaxed', start: 'sun' })!;
    expect(planQuery(i)).toBe('d=jaipur&days=2&i=places%2Cfood&pace=relaxed&start=sun');
  });

  it('builds days from published entities with coordinates, never more than the pace allows', () => {
    const r = plan({ d: 'jaipur', days: '3', pace: 'standard' });
    expect(r.days.length).toBe(3);
    for (const d of r.days) expect(d.stops.length).toBeLessThanOrEqual(4);
    const ids = r.days.flatMap((d) => d.stops.map((s) => s.entityId));
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of r.days) expect(d.stops[0]!.fromPrevM).toBeNull();
  });

  it('respects opening days: a stop closed on its day moves or is flagged', () => {
    const r = plan({ d: 'jaipur', days: '3', i: 'places,food', start: 'sun' });
    const sunday = r.days[0]!;
    expect(sunday.weekday).toBe('sun');
    const johari = id('johari-bazaar');
    const onSunday = sunday.stops.find((s) => s.entityId === johari);
    if (onSunday) expect(onSunday.closedNote).toMatch(/closed on Sundays/);
  });

  it('fewer entries than days shortens the plan and says so', () => {
    const r = plan({ d: 'varanasi', days: '5' });
    expect(r.days.length).toBe(2);
    expect(r.notes[0]).toMatch(/so this plan has 2 days/);
  });

  it('a reader order is applied and move links produce valid orders', () => {
    const r = plan({ d: 'jaipur', days: '2' });
    const o = moveStop(r.days, 0, 0, 'down')!;
    const moved = plan({ d: 'jaipur', days: '2', o });
    expect(orderString(moved.days)).toBe(o);
    expect(moveStop(r.days, 0, 0, 'up')).toBeNull();
    expect(plan({ d: 'jaipur', days: '2', o: '1.2.999' }).days.length).toBe(2); // bad order ignored
  });

  it('groups points by distance into balanced clusters', () => {
    const pts = [{ lat: 0, lon: 0 }, { lat: 0, lon: 0.01 }, { lat: 1, lon: 1 }, { lat: 1, lon: 1.01 }];
    const g = groupByDistance(pts, 2);
    expect(g.map((x) => x.length)).toEqual([2, 2]);
  });

  it('unknown city or no entries is an error, not an empty plan', () => {
    expect(buildPlan(c, parsePlanParams({ d: 'atlantis' })!, NOW)).toEqual({ error: 'not_found' });
    expect(buildPlan(c, parsePlanParams({ d: 'varanasi', i: 'experiences' })!, NOW)).toMatchObject({ error: 'empty' });
  });
});

/* ── MCP ────────────────────────────────────────────────────────────────── */

describe('MCP server', () => {
  const deps = { corpus: async () => c, base: 'https://facttrailfacts.com', now: () => NOW };
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, deps))!;
    return (r.result as { structuredContent: Record<string, unknown>; isError: boolean });
  };

  it('initialize, ping, tools/list, notifications', async () => {
    const init = (await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, deps))!;
    expect((init.result as { protocolVersion: string }).protocolVersion).toBe('2025-06-18');
    expect((init.result as { capabilities: object }).capabilities).toEqual({ tools: { listChanged: false } });
    expect(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, deps)).toBeNull();
    expect((await handleRpc({ jsonrpc: '2.0', id: 2, method: 'ping' }, deps))!.result).toEqual({});
    const list = (await handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, deps))!;
    const names = (list.result as { tools: { name: string; annotations: { readOnlyHint: boolean } }[] }).tools;
    expect(names.map((t) => t.name)).toEqual(['find_place', 'place_facts', 'best_time_to_visit', 'compare', 'nearby', 'car_specs']);
    expect(names.every((t) => t.annotations.readOnlyHint)).toBe(true);
    expect(TOOLS.length).toBe(6);
  });

  it('errors: unknown method, unknown tool, bad request, bad month', async () => {
    expect((await handleRpc({ jsonrpc: '2.0', id: 1, method: 'resources/list' }, deps))!.error).toMatchObject({ code: -32601 });
    expect((await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'book_hotel' } }, deps))!.error).toMatchObject({ code: -32602 });
    expect((await handleRpc('nope', deps))!.error).toMatchObject({ code: -32600 });
    expect((await call('best_time_to_visit', { month: 'Smarch' })).isError).toBe(true);
  });

  it('find_place returns covered places with URLs to cite', async () => {
    const r = (await call('find_place', { query: 'forts near Jaipur' })).structuredContent as { results: { url: string; name: string }[] };
    expect(r.results.map((x) => x.name)).toEqual(expect.arrayContaining(['Amer Fort', 'Nahargarh Fort']));
    for (const x of r.results) expect(x.url).toMatch(/^https:\/\/facttrailfacts\.com\//);
    const none = (await call('find_place', { query: 'zzzz' })).structuredContent as { results: unknown[]; covered_cities: unknown[] };
    expect(none.results).toEqual([]);
    expect(none.covered_cities.length).toBe(c.cities.length);
  });

  it('place_facts gives every live fact with its source and check date', async () => {
    const r = (await call('place_facts', { place: 'https://facttrailfacts.com/india/rajasthan/jaipur/places/amer-fort' })).structuredContent as {
      url: string; facts: { value: string; checked_on: string; sources: unknown[] }[];
    };
    expect(r.url).toBe('https://facttrailfacts.com/india/rajasthan/jaipur/places/amer-fort');
    expect(r.facts.map((f) => f.value)).toContain('8:00–17:30');
    for (const f of r.facts) {
      expect(f.checked_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(f.sources.length).toBeGreaterThan(0);
    }
    const cityR = (await call('place_facts', { place: 'Jaipur' })).structuredContent as { kind: string; url: string };
    expect(cityR).toMatchObject({ kind: 'city', url: 'https://facttrailfacts.com/india/rajasthan/jaipur' });
  });

  it('best_time_to_visit, compare and nearby carry URLs', async () => {
    const bt = (await call('best_time_to_visit', { month: 'December' })).structuredContent as { cities_in_season: { url: string }[] };
    expect(bt.cities_in_season.length).toBe(c.cities.length);
    const bp = (await call('best_time_to_visit', { place: 'udaipur', month: 7 })).structuredContent as { in_season: boolean; url: string };
    expect(bp.in_season).toBe(false);
    const cmp = (await call('compare', { a: 'Jaipur', b: 'Udaipur' })).structuredContent as { url: string; summary: string };
    expect(cmp.url).toBe('https://facttrailfacts.com/compare/jaipur-vs-udaipur');
    expect(cmp.summary).not.toMatch(/better|winner/i);
    const nb = (await call('nearby', { place: 'Hawa Mahal', radius_km: 1 })).structuredContent as { results: { name: string; straight_line_km: number; url: string }[] };
    expect(nb.results[0]!.name).toBe('Jantar Mantar');
    for (const x of nb.results) expect(x.straight_line_km).toBeLessThanOrEqual(1);
  });

  it('resolves names, slugs, aliases and URLs', () => {
    expect(resolvePlace(c, 'amber fort')).toMatchObject({ kind: 'entity' });
    expect(resolvePlace(c, 'bombay')).toMatchObject({ kind: 'city' });
    expect(resolvePlace(c, '/india/rajasthan')).toMatchObject({ kind: 'region' });
    expect(resolvePlace(c, 'atlantis')).toBeNull();
  });
});

/* ── rate limit and llms.txt ────────────────────────────────────────────── */

describe('rate limit', () => {
  it('limits per key and resets each window', () => {
    const allow = createLimiter({ windowMs: 1000, perKey: 2, global: 100 });
    expect([allow('a', 0), allow('a', 1), allow('a', 2), allow('b', 3)]).toEqual([true, true, false, true]);
    expect(allow('a', 1001)).toBe(true);
  });
});

describe('llms.txt', () => {
  it('lists coverage, key URLs, how to cite and the MCP endpoint', () => {
    const t = buildLlmsTxt(c, 'https://facttrailfacts.com', NOW);
    expect(t).toMatch(/^# FactTrail/);
    expect(t).toContain('https://facttrailfacts.com/india/rajasthan/jaipur');
    expect(t).toContain('## How to cite');
    expect(t).toContain('https://facttrailfacts.com/mcp');
    expect(t).toContain(`${c.cities.length} cities`);
  });
});
