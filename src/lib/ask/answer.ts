import { FACT_TYPES, type FactTypeKey } from '@/lib/facts';
import { formatDistance } from '@/lib/format';
import { CATEGORY_META, routes, type Category } from '@/lib/routes';
import { buildCompare, pairSlug } from '@/lib/compare';
import { buildPlan, planQuery, type PlanInput } from '@/lib/planner';
import { checkGrounded, factLine, makeCiter, sentence, type Citer, type Footnote, type Sentence } from './cite';
import { parseAsk, type AskContext, type AskIntent } from './intent';
import { cityById, liveFacts, type CCity, type CEntity, type CFact, type Corpus } from './types';
import { closedDays, hoursSpan, monthName, monthsInText, WEEKDAY_NAMES } from './time';
import { distanceMetres } from '@/lib/format';

/* ===========================================================================
   Ask FactTrail, step 2: build the answer from templates.

   Short sentences made from facts, each fact sentence footnoted (factLine),
   then place cards and a mini map chosen by code. If the database does not
   hold what was asked, the answer says what FactTrail does cover and links
   there. Nothing is said that is not in the corpus. The writing follows
   docs/STYLE.md: short sentences, "you", lists for parallel items.
   =========================================================================== */

export interface AnswerItem {
  title: string;
  href: string;
  sub: string;
  lines: Sentence[];
}

export interface MapPin { name: string; href: string; lat: number; lon: number; category: Category }

export interface AskAnswer {
  question: string;
  intent: AskIntent;
  lead: Sentence[];
  items: AnswerItem[];
  after: Sentence[];
  footnotes: Footnote[];
  /** Entity cards to show, in order (max 4). */
  cardIds: number[];
  pins: MapPin[];
  links: { label: string; href: string }[];
  followUps: string[];
  factIds: number[];
  /** True when the answer is a coverage message rather than facts. */
  coverage: boolean;
  grounded: boolean;
  /** Filled by the server when the place is a world gazetteer stub. */
  uncovered?: { name: string; href: string } | null;
}

/** A place FactTrail has a page for but no guide yet (world gazetteer stage). */
export interface UncoveredPlace { name: string; href: string; nearest: { name: string; href: string; km: number }[] }

const MAX_ITEMS = 6;

function cityOf(c: Corpus, e: CEntity): CCity {
  return cityById(c, e.cityId)!;
}

function listWords(xs: string[]): string {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** The fact a list row should lead with, given what was asked. */
function rowFacts(e: CEntity, intent: AskIntent, now: Date): CFact[] {
  const live = liveFacts(e, now);
  const want: FactTypeKey[] = [];
  const f = intent.filters;
  if (intent.factType) want.push(intent.factType);
  if (f.veg) want.push('veg_status');
  if (f.freeEntry || f.priceMax) want.push('price');
  if (f.late || f.early || f.openOn) want.push('opening_hours');
  if (f.metro) want.push('transit');
  if (f.quiet) want.push('crowd');
  if (f.durationMax) want.push('duration');
  if (intent.months.length) want.push('season');
  const defaults: FactTypeKey[] = e.category === 'food' ? ['signature', 'veg_status', 'opening_hours'] : ['opening_hours', 'duration', 'season', 'signature'];
  const order = [...new Set([...want, ...defaults])];
  const out: CFact[] = [];
  for (const t of order) {
    const hit = live.find((x) => x.type === t);
    if (hit && !out.includes(hit)) out.push(hit);
    if (out.length >= 2) break;
  }
  return out;
}

/** Does an entity pass the filters? A filter needs a checked fact to pass. */
function passes(e: CEntity, intent: AskIntent, now: Date): boolean {
  const f = intent.filters;
  const live = liveFacts(e, now);
  const fact = (t: FactTypeKey) => live.find((x) => x.type === t);
  if (intent.typeKeys.length && !intent.typeKeys.includes(e.typeKey)) return false;
  if (intent.category && e.category !== intent.category && !intent.typeKeys.length) return false;
  if (f.veg) {
    const v = fact('veg_status');
    if (!v || !/\bveg|vegetarian|vegan/i.test(v.value) || /non[- ]?veg/i.test(v.value)) return false;
  }
  if (f.freeEntry) {
    const p = fact('price');
    if (!p || !/\bfree\b/i.test(p.value)) return false;
  }
  if (f.priceMax) {
    const p = fact('price');
    if (!p || p.numericValue == null || p.numericValue > f.priceMax) return false;
  }
  if (f.durationMax) {
    const d = fact('duration');
    if (!d || d.numericValue == null || d.numericValue > f.durationMax) return false;
  }
  if (f.openOn) {
    const h = fact('opening_hours');
    if (!h || closedDays(h.value).includes(f.openOn)) return false;
  }
  if (f.late) {
    const h = fact('opening_hours');
    if (!h || (hoursSpan(h.value).closes ?? 0) < 21 * 60) return false;
  }
  if (f.early) {
    const h = fact('opening_hours');
    if (!h) return false;
    const o = hoursSpan(h.value).opens;
    if (!(o !== null ? o <= 8 * 60 : /sunrise/i.test(h.value))) return false;
  }
  if (f.metro) {
    const t = fact('transit');
    if (!t || !/metro/i.test(t.value)) return false;
  }
  if (f.quiet && !fact('crowd')) return false;
  if (intent.months.length) {
    // A month narrows a list only through season facts; places without one stay.
    const s = fact('season');
    if (s && !monthsInText(s.value).some((m) => intent.months.includes(m))) return false;
  }
  return true;
}

function filterWords(intent: AskIntent): string {
  const f = intent.filters;
  const w: string[] = [];
  if (f.veg) w.push('vegetarian');
  if (f.freeEntry) w.push('free-entry');
  if (f.quiet) w.push('crowd-noted');
  if (f.early) w.push('early-opening');
  if (f.late) w.push('late-closing');
  if (f.durationMax) w.push('short-visit');
  return w.join(' ');
}

function noun(intent: AskIntent, n: number): string {
  const t = intent.typeKeys[0];
  const TYPE_NOUN: Record<string, [string, string]> = {
    fort: ['fort', 'forts'], temple: ['temple', 'temples'], monument: ['monument', 'monuments'], palace: ['palace', 'palaces'],
    market: ['market', 'markets'], street_food: ['street food stop', 'street food stops'], cafe: ['cafe', 'cafes'],
    restaurant: ['restaurant', 'restaurants'], ghat: ['ghat', 'ghats'], park: ['park', 'parks'], festival: ['festival', 'festivals'],
    shrine: ['shrine', 'shrines'], museum: ['museum', 'museums'], neighbourhood: ['neighbourhood', 'neighbourhoods'], dish: ['dish', 'dishes'],
  };
  if (t && TYPE_NOUN[t]) return n === 1 ? TYPE_NOUN[t][0] : TYPE_NOUN[t][1];
  if (intent.category === 'food') return n === 1 ? 'food entry' : 'food entries';
  if (intent.category === 'places') return n === 1 ? 'place' : 'places';
  if (intent.category === 'culture') return n === 1 ? 'culture entry' : 'culture entries';
  if (intent.category === 'experiences') return n === 1 ? 'experience' : 'experiences';
  return n === 1 ? 'entry' : 'entries';
}

function pinOf(e: CEntity): MapPin | null {
  return e.lat != null && e.lon != null ? { name: e.name, href: e.path, lat: e.lat, lon: e.lon, category: e.category } : null;
}

function itemFor(c: Corpus, e: CEntity, cite: Citer, intent: AskIntent, now: Date, extra?: string): AnswerItem {
  const city = cityOf(c, e);
  return {
    title: e.name,
    href: e.path,
    sub: `${e.typeLabel} · ${city.name}${extra ? ` · ${extra}` : ''}`,
    lines: rowFacts(e, intent, now).map((f) => factLine(cite, e, f, false)),
  };
}

/* ── the coverage message ────────────────────────────────────────────────── */

export function coverageLines(c: Corpus): { lead: Sentence[]; links: { label: string; href: string }[] } {
  const names = c.cities.map((x) => x.name);
  const facts = c.entities.reduce((n, e) => n + e.facts.length, 0);
  return {
    lead: [
      sentence(`FactTrail covers ${plural(c.cities.length, 'city', 'cities')} so far: ${listWords(names)}.`),
      sentence(`You can ask about ${plural(c.entities.length, 'place, dish or festival', 'places, dishes and festivals')} there, with ${facts} checked facts.`),
      sentence('Each fact is hours, visit time, crowds, transit, diet, signature or season.'),
    ],
    links: c.cities.map((x) => ({ label: x.name, href: x.path })),
  };
}

/* ── per kind ────────────────────────────────────────────────────────────── */

const UNSUPPORTED_TEXT: Record<string, string> = {
  hotels: 'FactTrail does not list hotels or places to stay.',
  bookings: 'FactTrail does not sell or compare tickets, fares or bookings.',
  visa: 'FactTrail does not give visa or passport advice.',
  weather: 'FactTrail does not record weather or temperatures.',
  safety: 'FactTrail does not rate how safe a place is.',
  nightlife: 'FactTrail does not cover bars or nightlife.',
  shopping_prices: 'FactTrail does not track shop prices.',
};

function suggestFor(c: Corpus, now: Date): string[] {
  const top = c.entities[0];
  const city = c.cities[0];
  const out: string[] = [];
  if (top) out.push(`When is ${top.name} open?`);
  if (city) out.push(`Vegetarian food in ${city.name}`);
  out.push(`Where should I go in ${monthName(((new Date(now.getTime() + 330 * 60_000).getUTCMonth() + 1) % 12) + 1)}?`);
  return out;
}

function answerEntity(c: Corpus, intent: AskIntent, cite: Citer, now: Date, a: Draft) {
  const e = c.entities.find((x) => x.id === intent.entityIds[0])!;
  const city = cityOf(c, e);
  const live = liveFacts(e, now);
  a.cardIds.push(e.id);
  const pin = pinOf(e);
  if (pin) a.pins.push(pin);
  if (intent.factType) {
    const hits = live.filter((f) => f.type === intent.factType);
    if (hits.length) {
      for (const f of hits) a.lead.push(factLine(cite, e, f));
      if (intent.factType === 'opening_hours' && intent.filters.openOn) {
        const closed = hits.some((f) => closedDays(f.value).includes(intent.filters.openOn!));
        a.lead.push(sentence(closed
          ? `Those hours say it is closed on ${WEEKDAY_NAMES[intent.filters.openOn]}s.`
          : `Those hours name no closing day for ${WEEKDAY_NAMES[intent.filters.openOn]}.`));
      }
    } else {
      const label = FACT_TYPES[intent.factType].label.toLowerCase();
      a.lead.push(sentence(`FactTrail has no current, checked ${label} for ${e.name}.`));
      a.coverage = live.length === 0;
    }
    const others = live.filter((f) => f.type !== intent.factType).slice(0, 3);
    if (others.length) {
      a.lead.push(sentence(hitsOr(live, intent.factType) ? 'Also checked for this place:' : `Here is what is checked for ${e.name}:`));
      for (const f of others) a.items.push({ title: FACT_TYPES[f.type].label, href: e.path, sub: '', lines: [factLine(cite, e, f, false)] });
    }
  } else {
    a.lead.push(sentence(`${e.name} is a ${e.typeLabel.toLowerCase()} in ${city.name}. Here is what FactTrail has checked.`));
    for (const f of live.slice(0, 6)) a.items.push({ title: FACT_TYPES[f.type].label, href: e.path, sub: '', lines: [factLine(cite, e, f, false)] });
    if (!live.length) a.lead.push(sentence('No fact on it is inside its check window right now.'));
  }
  a.links.push({ label: `${e.name} page`, href: e.path }, { label: `Everything in ${city.name}`, href: city.path });
  const asked = intent.factType;
  const has = (t: FactTypeKey) => t !== asked && live.some((f) => f.type === t);
  if (has('opening_hours')) a.followUps.push(`When is ${e.name} open?`);
  else if (has('duration')) a.followUps.push(`How long do I need at ${e.name}?`);
  else if (has('transit')) a.followUps.push(`How do I reach ${e.name}?`);
  if (e.lat != null) a.followUps.push(`What is near ${e.name}?`);
  a.followUps.push(`Plan 2 days in ${city.name}`);
}

const hitsOr = (live: CFact[], t: FactTypeKey | null) => !!t && live.some((f) => f.type === t);

function answerNearby(c: Corpus, intent: AskIntent, cite: Citer, now: Date, a: Draft) {
  const e = c.entities.find((x) => x.id === intent.entityIds[0])!;
  const city = cityOf(c, e);
  if (e.lat == null || e.lon == null) {
    a.lead.push(sentence(`FactTrail has no stored location for ${e.name}, so it cannot measure what is near it.`));
    a.coverage = true;
    return;
  }
  const radius = 5000;
  const near = c.entities
    .filter((x) => x.id !== e.id && x.lat != null && x.lon != null && passes(x, { ...intent, months: [] }, now))
    .map((x) => ({ x, d: distanceMetres({ lat: e.lat!, lon: e.lon! }, { lat: x.lat!, lon: x.lon! }) }))
    .filter((r) => r.d <= radius)
    .sort((p, q) => p.d - q.d);
  const pin = pinOf(e);
  if (pin) a.pins.push(pin);
  if (!near.length) {
    a.lead.push(sentence(`FactTrail has no other ${noun(intent, 2)} within 5 km of ${e.name} yet.`));
    a.links.push({ label: `Everything in ${city.name}`, href: city.path });
    return;
  }
  a.lead.push(sentence(`FactTrail lists ${plural(near.length, noun(intent, 1), noun(intent, 2))} within 5 km of ${e.name}, measured in a straight line.`));
  for (const { x, d } of near.slice(0, MAX_ITEMS)) {
    a.items.push(itemFor(c, x, cite, intent, now, `~${formatDistance(d)} away`));
    a.cardIds.push(x.id);
    const p = pinOf(x);
    if (p) a.pins.push(p);
  }
  a.links.push({ label: `${e.name} page`, href: e.path });
  a.followUps.push(`When is ${near[0]!.x.name} open?`, `Plan 1 day in ${city.name}`, `Vegetarian food near ${e.name}`);
}

function answerList(c: Corpus, intent: AskIntent, cite: Citer, now: Date, a: Draft) {
  const cities = intent.cityIds.map((id) => cityById(c, id)!).filter(Boolean);
  const regionCities = intent.regionSlugs.length ? c.cities.filter((x) => intent.regionSlugs.includes(x.regionSlug)) : [];
  const scope = cities.length ? cities : regionCities;
  // "near Jaipur": entries in the city, plus any within 60 km of its centre.
  const inScope = (e: CEntity) => {
    if (!scope.length) return true;
    if (scope.some((s) => s.id === e.cityId)) return true;
    if (!intent.near) return false;
    return scope.some((s) => s.lat != null && s.lon != null && e.lat != null && e.lon != null &&
      distanceMetres({ lat: s.lat, lon: s.lon }, { lat: e.lat, lon: e.lon }) <= 60_000);
  };
  const where = scope.length ? listWords(scope.map((s) => s.name)) : 'FactTrail cities';
  const nearWord = intent.near ? 'in and near' : 'in';
  const pool = c.entities.filter(inScope);
  const hits = pool.filter((e) => passes(e, intent, now));
  const adj = filterWords(intent);

  if (!hits.length) {
    const what = `${adj ? `${adj} ` : ''}${noun(intent, 2)}`;
    a.coverage = true;
    if (intent.filters.freeEntry || intent.filters.priceMax) {
      a.lead.push(sentence(`FactTrail has no current, checked entry prices ${nearWord} ${where}, so it cannot tell you which are free or cheap.`));
      a.lead.push(sentence('Prices count as checked for 90 days, then wait for a re-check.'));
    } else {
      const day = intent.filters.openOn ? ` open on ${WEEKDAY_NAMES[intent.filters.openOn]}` : '';
      a.lead.push(sentence(`FactTrail has no ${what}${day} ${nearWord} ${where} yet.`));
    }
    const fallback = pool.filter((e) => !intent.category || e.category === intent.category).slice(0, 4);
    if (fallback.length) {
      a.lead.push(sentence(`Here is what it does have ${nearWord} ${where}:`));
      for (const e of fallback) {
        a.items.push(itemFor(c, e, cite, { ...intent, factType: null }, now));
        a.cardIds.push(e.id);
      }
    }
    for (const s of scope) a.links.push({ label: `Everything in ${s.name}`, href: s.path });
    const s0 = scope[0];
    a.followUps.push(...(s0 ? [`What to see in ${s0.name}`, `Food in ${s0.name}`, `Plan 2 days in ${s0.name}`] : suggestFor(c, now)));
    return;
  }

  a.lead.push(sentence(`FactTrail lists ${plural(hits.length, `${adj ? `${adj} ` : ''}${noun(intent, 1)}`, `${adj ? `${adj} ` : ''}${noun(intent, 2)}`)} ${nearWord} ${where}.`));
  if (intent.filters.openOn) a.lead.push(sentence(`Each has checked hours that name no closing day on ${WEEKDAY_NAMES[intent.filters.openOn]}.`));
  if (intent.filters.late) a.lead.push(sentence('Each has checked hours that run to 21:00 or later.'));
  if (intent.filters.early) a.lead.push(sentence('Each has checked hours that start by 8:00 or at sunrise.'));
  for (const e of hits.slice(0, MAX_ITEMS)) {
    a.items.push(itemFor(c, e, cite, intent, now));
    a.cardIds.push(e.id);
    const p = pinOf(e);
    if (p) a.pins.push(p);
  }
  if (hits.length > MAX_ITEMS) a.after.push(sentence(`${hits.length - MAX_ITEMS} more are on the city pages.`));
  if (intent.months.length && scope.length) bestTimeLines(c, scope, intent.months, cite, a, now, false);
  for (const s of scope.slice(0, 3)) {
    const cat = intent.category;
    a.links.push(cat ? { label: `${CATEGORY_META[cat].label} in ${s.name}`, href: routes.category(s.regionSlug, s.slug, cat, s.countrySlug) } : { label: s.name, href: s.path });
  }
  const s0 = scope[0];
  if (s0) a.followUps.push(`Best time to visit ${s0.name}`, `Plan 2 days in ${s0.name}`, `Vegetarian food in ${s0.name}`);
  else a.followUps.push(...suggestFor(c, now));
}

/** Region best-season lines + season facts for some cities and months. */
function bestTimeLines(c: Corpus, scope: CCity[], months: number[], cite: Citer, a: Draft, now: Date, lead: boolean) {
  const target = lead ? a.lead : a.after;
  const seen = new Set<string>();
  for (const city of scope) {
    const r = c.regions.find((x) => x.slug === city.regionSlug && x.countrySlug === city.countrySlug);
    if (!r?.bestSeason || seen.has(r.slug)) continue;
    seen.add(r.slug);
    const inSeason = months.length ? monthsInText(r.bestSeason).some((m) => months.includes(m)) : null;
    const tail = inSeason === null ? '' : inSeason ? ` ${listWords(months.map(monthName))} is inside it.` : ` ${listWords(months.map(monthName))} is outside it.`;
    target.push(sentence(`${r.name} lists ${r.bestSeason} as its best season.`, cite.region(r), tail));
  }
  const fests = c.entities
    .filter((e) => scope.some((s) => s.id === e.cityId))
    .flatMap((e) => liveFacts(e, now).filter((f) => f.type === 'season').map((f) => ({ e, f })))
    .filter(({ f }) => !months.length || monthsInText(f.value).some((m) => months.includes(m)));
  for (const { e, f } of fests.slice(0, 3)) target.push(factLine(cite, e, f));
}

function answerBestTime(c: Corpus, intent: AskIntent, cite: Citer, now: Date, a: Draft) {
  if (intent.unsupported === 'weather') a.lead.push(sentence(UNSUPPORTED_TEXT.weather!));
  const scoped = [
    ...intent.cityIds.map((id) => cityById(c, id)!),
    ...c.cities.filter((x) => intent.regionSlugs.includes(x.regionSlug)),
  ].filter(Boolean);
  if (scoped.length) {
    const before = a.lead.length;
    bestTimeLines(c, scoped, intent.months, cite, a, now, true);
    for (const s of scoped) {
      if (s.bestMonths.length) a.lead.push(sentence(`${s.name}'s page lists ${listWords(s.bestMonths.map(monthName))} as its best months.`));
    }
    if (a.lead.length === before) {
      a.lead.push(sentence(`FactTrail has no best-season note for ${listWords(scoped.map((s) => s.name))} yet.`));
      a.coverage = true;
    }
    for (const s of scoped.slice(0, 3)) a.links.push({ label: s.name, href: s.path });
    a.followUps.push(`Plan 2 days in ${scoped[0]!.name}`, `What to see in ${scoped[0]!.name}`, `Food in ${scoped[0]!.name}`);
    return;
  }
  if (!intent.months.length) {
    a.lead.push(sentence('Name a month or a city, and FactTrail will match it to the best seasons it lists.'));
    bestTimeLines(c, c.cities, [], cite, a, now, false);
    a.followUps.push(...suggestFor(c, now));
    return;
  }
  const mw = listWords(intent.months.map(monthName));
  const good = c.cities.filter((city) => {
    const r = c.regions.find((x) => x.slug === city.regionSlug && x.countrySlug === city.countrySlug);
    return city.bestMonths.some((m) => intent.months.includes(m)) ||
      (r?.bestSeason ? monthsInText(r.bestSeason).some((m) => intent.months.includes(m)) : false);
  });
  if (!good.length) {
    a.lead.push(sentence(`No FactTrail city lists ${mw} in its best season.`));
    a.coverage = true;
    bestTimeLines(c, c.cities, intent.months, cite, a, now, false);
    return;
  }
  a.lead.push(sentence(`In ${mw}, you are inside the listed best season for ${plural(good.length, 'FactTrail city', 'FactTrail cities')}.`));
  // One row per region, with the cities in it.
  const byRegion = new Map<string, CCity[]>();
  for (const g of good) byRegion.set(`${g.countrySlug}/${g.regionSlug}`, [...(byRegion.get(`${g.countrySlug}/${g.regionSlug}`) ?? []), g]);
  for (const [, list] of byRegion) {
    const first = list[0]!;
    const r = c.regions.find((x) => x.slug === first.regionSlug && x.countrySlug === first.countrySlug);
    a.items.push({
      title: listWords(list.map((x) => x.name)),
      href: list.length === 1 ? first.path : first.regionPath,
      sub: r?.name ?? first.regionName,
      lines: r?.bestSeason ? [sentence(`Best season: ${r.bestSeason}.`, cite.region(r))] : [],
    });
  }
  const fests = c.entities.flatMap((e) => liveFacts(e, now).filter((f) => f.type === 'season').map((f) => ({ e, f })))
    .filter(({ f }) => monthsInText(f.value).some((m) => intent.months.includes(m)));
  for (const { e, f } of fests.slice(0, 3)) {
    a.after.push(factLine(cite, e, f));
    a.cardIds.push(e.id);
  }
  for (const g of good.slice(0, 6)) {
    if (g.lat != null && g.lon != null) a.pins.push({ name: g.name, href: g.path, lat: g.lat, lon: g.lon, category: 'places' });
  }
  a.links.push(...good.slice(0, 4).map((g) => ({ label: g.name, href: g.path })));
  a.followUps.push(`Plan 3 days in ${good[0]!.name}`, `${good[0]!.name} vs ${good[1]?.name ?? c.cities.find((x) => x.id !== good[0]!.id)?.name ?? good[0]!.name}`, `Food in ${good[0]!.name}`);
}

function answerCompare(c: Corpus, intent: AskIntent, cite: Citer, now: Date, a: Draft) {
  const slugs = intent.entityIds.length >= 2
    ? intent.entityIds.slice(0, 2).map((id) => c.entities.find((e) => e.id === id)!.slug)
    : intent.cityIds.slice(0, 2).map((id) => cityById(c, id)!.slug);
  const r = buildCompare(c, pairSlug(slugs[0]!, slugs[1]!), now);
  if ('error' in r) {
    a.lead.push(sentence('FactTrail can compare two cities or two entries of the same kind, such as two forts.'));
    a.coverage = true;
    return;
  }
  // Re-cite the summary in this answer's footnote numbering.
  for (const s of r.summary) {
    a.lead.push({
      segs: s.segs.map((seg) => {
        if (typeof seg === 'string') return seg;
        const note = r.footnotes[seg.ref - 1]!;
        if (note.factId === null) {
          const reg = c.regions.find((x) => x.path === note.href);
          return reg ? cite.region(reg) : seg;
        }
        const e = c.entities.find((x) => x.facts.some((f) => f.id === note.factId))!;
        return cite.fact(e, e.facts.find((f) => f.id === note.factId)!);
      }),
    });
  }
  a.links.push({ label: `Full table: ${r.a.name} vs ${r.b.name}`, href: `/compare/${r.slug}` });
  if (r.kind === 'entity') a.cardIds.push(r.a.id, r.b.id);
  for (const s of [r.a, r.b]) if (s.lat != null && s.lon != null) a.pins.push({ name: s.name, href: s.path, lat: s.lat, lon: s.lon, category: 'places' });
  a.followUps.push(`What is near ${r.a.name}?`, `What is near ${r.b.name}?`, `Best time to visit ${r.a.name}`);
}

function answerPlan(c: Corpus, intent: AskIntent, cite: Citer, now: Date, a: Draft) {
  const city = cityById(c, intent.cityIds[0]!)!;
  const interests: Category[] = intent.category ? [intent.category] : ['places', 'food'];
  const input: PlanInput = { city: city.slug, days: intent.days ?? 2, interests, pace: 'standard', start: intent.filters.openOn ?? null, order: null };
  const plan = buildPlan(c, input, now);
  if ('error' in plan) {
    a.lead.push(sentence(`FactTrail has no mapped ${interests.join(' or ')} entries in ${city.name} to plan with yet.`));
    a.coverage = true;
    a.links.push({ label: city.name, href: city.path });
    return;
  }
  a.lead.push(sentence(`Here is a ${plan.days.length}-day outline for ${city.name}, grouped by distance.`));
  a.lead.push(sentence('Distances are straight lines between stops, not travel times.'));
  for (const d of plan.days) {
    a.items.push({
      title: `Day ${d.n}`,
      href: `/plan?${planQuery(plan.input)}`,
      sub: d.stops.map((s) => s.name).join(' → '),
      lines: d.stops.flatMap((s) => {
        const e = c.entities.find((x) => x.id === s.entityId)!;
        const h = liveFacts(e, now).find((f) => f.type === 'opening_hours');
        return h ? [factLine(cite, e, h)] : [];
      }).slice(0, 3),
    });
    for (const s of d.stops) a.pins.push({ name: s.name, href: s.path, lat: s.lat, lon: s.lon, category: s.category });
  }
  a.links.push({ label: `Open the full plan for ${city.name}`, href: `/plan?${planQuery(plan.input)}` });
  a.followUps.push(`Best time to visit ${city.name}`, `Vegetarian food in ${city.name}`, `What is near ${plan.days[0]!.stops[0]!.name}?`);
}

/* ── entry point ─────────────────────────────────────────────────────────── */

interface Draft {
  lead: Sentence[];
  items: AnswerItem[];
  after: Sentence[];
  cardIds: number[];
  pins: MapPin[];
  links: { label: string; href: string }[];
  followUps: string[];
  coverage: boolean;
}

/**
 * Question in, answer out. Pure: the same corpus, question and clock give the
 * same answer. `uncovered` is a world-gazetteer place the server looked up for
 * a question that named no covered place.
 */
export function answerQuestion(
  corpus: Corpus,
  question: string,
  opts: { now?: Date; ctx?: AskContext; uncovered?: UncoveredPlace | null; intent?: AskIntent } = {},
): AskAnswer {
  const now = opts.now ?? new Date();
  const intent = opts.intent ?? parseAsk(question, corpus, { now, ctx: opts.ctx });
  const cite = makeCiter(corpus);
  const a: Draft = { lead: [], items: [], after: [], cardIds: [], pins: [], links: [], followUps: [], coverage: false };

  const hasPlace = intent.entityIds.length || intent.cityIds.length || intent.regionSlugs.length;
  if (opts.uncovered && !hasPlace) {
    const u = opts.uncovered;
    a.coverage = true;
    a.lead.push(sentence(`FactTrail has no guide for ${u.name} yet.`));
    if (u.nearest.length) a.lead.push(sentence(`The nearest covered ${u.nearest.length === 1 ? 'city is' : 'cities are'} ${listWords(u.nearest.map((n) => `${n.name}, ~${n.km} km away`))}.`));
    a.links.push({ label: `${u.name}: basic place card`, href: u.href }, ...u.nearest.map((n) => ({ label: n.name, href: n.href })));
    a.followUps.push(...u.nearest.slice(0, 2).map((n) => `Things to do in ${n.name}`), 'What can you answer?');
  } else {
    switch (intent.kind) {
      case 'entity_fact': answerEntity(corpus, intent, cite, now, a); break;
      case 'nearby': answerNearby(corpus, intent, cite, now, a); break;
      case 'list': answerList(corpus, intent, cite, now, a); break;
      case 'best_time': answerBestTime(corpus, intent, cite, now, a); break;
      case 'compare': answerCompare(corpus, intent, cite, now, a); break;
      case 'plan': answerPlan(corpus, intent, cite, now, a); break;
      case 'unsupported': {
        a.coverage = true;
        a.lead.push(sentence(UNSUPPORTED_TEXT[intent.unsupported ?? 'hotels']!));
        const named = intent.cityIds.map((id) => cityById(corpus, id)).filter((x): x is CCity => !!x);
        if (named.length) {
          a.lead.push(sentence(`For ${listWords(named.map((x) => x.name))}, it covers places, food, culture and experiences, each with checked facts.`));
          a.links.push(...named.map((x) => ({ label: x.name, href: x.path })));
          a.followUps.push(`What to see in ${named[0]!.name}`, `Food in ${named[0]!.name}`, `Best time to visit ${named[0]!.name}`);
          break;
        }
        const cov = coverageLines(corpus);
        a.lead.push(...cov.lead.slice(0, 2));
        a.links.push(...cov.links);
        a.followUps.push(...suggestFor(corpus, now));
        break;
      }
      default: {
        a.coverage = true;
        if (intent.q && !/\bwhat (?:can|do) you\b|\bcover\b|\bhelp\b/.test(intent.q)) a.lead.push(sentence('FactTrail could not match that to a place or topic it covers.'));
        const cov = coverageLines(corpus);
        a.lead.push(...cov.lead);
        a.links.push(...cov.links);
        a.followUps.push(...suggestFor(corpus, now));
      }
    }
  }

  // The code check: every claim has its fact, every fact is live. If not, the
  // answer is replaced by the coverage message (roadmap Phase 5 risks).
  const all = [...a.lead, ...a.after, ...a.items.flatMap((i) => i.lines)];
  const grounded = checkGrounded(all, cite.notes, corpus, now).ok;
  if (!grounded) {
    const cov = coverageLines(corpus);
    return {
      question, intent, lead: [sentence('FactTrail could not build a sourced answer to that.'), ...cov.lead], items: [], after: [],
      footnotes: [], cardIds: [], pins: [], links: cov.links, followUps: suggestFor(corpus, now), factIds: [], coverage: true, grounded: false,
    };
  }
  return {
    question,
    intent,
    lead: a.lead,
    items: a.items,
    after: a.after,
    footnotes: cite.notes,
    cardIds: [...new Set(a.cardIds)].slice(0, 4),
    pins: dedupePins(a.pins).slice(0, 12),
    links: dedupeLinks(a.links).slice(0, 6),
    followUps: [...new Set(a.followUps)].filter((f) => f.toLowerCase() !== question.trim().toLowerCase()).slice(0, 3),
    factIds: cite.factIds(),
    coverage: a.coverage,
    grounded: true,
  };
}

function dedupePins(p: MapPin[]): MapPin[] {
  const seen = new Set<string>();
  return p.filter((x) => (seen.has(x.href) ? false : (seen.add(x.href), true)));
}
function dedupeLinks(l: { label: string; href: string }[]) {
  const seen = new Set<string>();
  return l.filter((x) => (seen.has(x.href) ? false : (seen.add(x.href), true)));
}

/** Six starter questions for the empty state, built from what is covered so none goes stale. */
export function starterQuestions(c: Corpus, now = new Date()): string[] {
  const out: string[] = [];
  const month = monthName(((new Date(now.getTime() + 330 * 60_000).getUTCMonth() + 1) % 12) + 1);
  out.push(`Where should I go in ${month}?`);
  const withHours = c.entities.find((e) => liveFacts(e, now).some((f) => f.type === 'opening_hours') && e.category === 'places');
  if (withHours) out.push(`When is ${withHours.name} open?`);
  const vegCity = c.cities.find((city) => c.entities.some((e) => e.cityId === city.id && liveFacts(e, now).some((f) => f.type === 'veg_status' && /veg/i.test(f.value))));
  if (vegCity) out.push(`Vegetarian food in ${vegCity.name}`);
  const fortCity = c.cities.find((city) => c.entities.filter((e) => e.cityId === city.id && e.typeKey === 'fort').length >= 2);
  if (fortCity) out.push(`Forts near ${fortCity.name}`);
  const big = [...c.cities].sort((x, y) => c.entities.filter((e) => e.cityId === y.id).length - c.entities.filter((e) => e.cityId === x.id).length);
  if (big[1]) out.push(`Plan 2 days in ${big[1].name}`);
  if (big[0] && big[2]) out.push(`${big[0].name} vs ${big[2].name}`);
  return out.slice(0, 6);
}
