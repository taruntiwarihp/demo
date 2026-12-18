import { normaliseQuery } from '@/lib/format';
import type { FactTypeKey } from '@/lib/facts';
import { matchCategory, parseModifiers } from '@/lib/search-match';
import type { Category } from '@/lib/routes';
import type { Corpus, CEntity, CCity } from './types';
import { monthFromWord, monthInIndia, weekdayFromWord, weekdayInIndia, type Weekday } from './time';

/* ===========================================================================
   Ask FactTrail, step 1: read the question with rules.

   No model. The place comes from the same gazetteer the search box uses
   (published cities, their aliases and neighbourhoods, published entities);
   category, month, filters and the fact being asked about come from keyword
   maps. Anything the maps do not recognise is simply not used — the answer
   then says what FactTrail does cover instead of guessing.
   =========================================================================== */

export type AskKind =
  | 'entity_fact' // "When is Amer Fort open?"
  | 'list' // "Forts near Jaipur", "vegetarian food in Jaipur"
  | 'best_time' // "Where should I go in December?", "best time to visit Udaipur"
  | 'nearby' // "What is near Hawa Mahal?"
  | 'compare' // "Jaipur vs Udaipur"
  | 'plan' // "2 days in Delhi"
  | 'coverage' // "What can you answer?" or nothing usable
  | 'unsupported' // hotels, flights, visas: not what FactTrail records
  | 'cars'; // Phase 6: "range of Tata Nexon EV", answered by lib/cars-ask.ts from published car facts

export type Unsupported = 'hotels' | 'bookings' | 'visa' | 'weather' | 'safety' | 'nightlife' | 'shopping_prices';

export interface AskFilters {
  veg?: boolean;
  freeEntry?: boolean;
  priceMax?: number;
  durationMax?: number;
  openOn?: Weekday;
  late?: boolean;
  early?: boolean;
  metro?: boolean;
  quiet?: boolean;
}

export interface AskIntent {
  kind: AskKind;
  /** Normalised question text. */
  q: string;
  cityIds: number[];
  entityIds: number[];
  regionSlugs: string[];
  category: Category | null;
  /** entity.type_key values: fort, temple, street_food … */
  typeKeys: string[];
  months: number[];
  filters: AskFilters;
  /** The single fact a question asks for ("when does it open" -> opening_hours). */
  factType: FactTypeKey | null;
  near: boolean;
  days: number | null;
  unsupported: Unsupported | null;
  /** Words left after the place, category and filter words: a place we may not cover. */
  rest: string;
  /** Set when the place came from the page the question was asked on. */
  fromContext: boolean;
}

export interface AskContext {
  entityId?: number;
  cityId?: number;
}

/* ── keyword maps ────────────────────────────────────────────────────────── */

/** Type words -> entity.type_key. Plural and singular both listed. */
export const TYPE_WORDS: [RegExp, string][] = [
  [/\bforts?\b|\bqila\b/, 'fort'],
  [/\btemples?\b|\bmandir\b/, 'temple'],
  [/\bmonuments?\b|\btombs?\b|\bheritage sites?\b/, 'monument'],
  [/\bpalaces?\b|\bmahal\b/, 'palace'],
  [/\bmarkets?\b|\bbazaars?\b|\bshopping\b/, 'market'],
  [/\bstreet food\b|\bstreet snacks?\b/, 'street_food'],
  [/\bcafes?\b|\bcoffee\b|\bchai\b/, 'cafe'],
  [/\brestaurants?\b|\bdining\b|\bthali\b/, 'restaurant'],
  [/\bghats?\b/, 'ghat'],
  [/\bparks?\b|\bgardens?\b/, 'park'],
  [/\bfestivals?\b|\bfairs?\b/, 'festival'],
  [/\bshrines?\b|\bdargah\b|\bmosques?\b/, 'shrine'],
  [/\bmuseums?\b/, 'museum'],
  [/\bneighbourhoods?\b|\bneighborhoods?\b|\bold quarter\b|\bareas? to walk\b/, 'neighbourhood'],
  [/\bdish(?:es)?\b|\blocal food\b/, 'dish'],
];

const FACT_WORDS: [RegExp, FactTypeKey][] = [
  [/\b(?:when (?:does|do|is|are)\b.*\b(?:open|close)|opening|timings?|hours|what time|open today|open now|closing time|aarti)\b/, 'opening_hours'],
  [/\b(?:how long|how much time|time (?:needed|required|to spend)|duration|how many hours)\b/, 'duration'],
  [/\b(?:how (?:do i|to|can i) (?:get|reach|go)|getting there|nearest metro|which metro|transport to|reach)\b/, 'transit'],
  [/\b(?:crowd|crowded|busy|rush|queue|queues|peak)\b/, 'crowd'],
  [/\b(?:known for|famous for|signature|what (?:to|should i) (?:eat|order|try|buy)|must try|speciality|specialty)\b/, 'signature'],
  [/\b(?:price|cost|fee|fees|ticket|tickets|how much|entry charge)\b/, 'price'],
  [/\b(?:wheelchair|accessible|accessibility|step free|disabled)\b/, 'accessibility'],
  [/\b(?:phone|contact|number|email|call)\b/, 'contact'],
  [/\b(?:which month|what month|season|when is)\b/, 'season'],
];

const UNSUPPORTED: [RegExp, Unsupported][] = [
  [/\b(?:hotels?|stay|staying|resorts?|hostels?|homestays?|airbnb|accommodation|lodging)\b/, 'hotels'],
  [/\b(?:flights?|airfare|train tickets?|bus tickets?|book(?:ing)?|cab fare|taxi fare)\b/, 'bookings'],
  [/\bvisas?\b|\bpassport\b/, 'visa'],
  [/\b(?:weather|temperature|rainfall|humidity|forecast|how hot|how cold)\b/, 'weather'],
  [/\b(?:safe|safety|scams?|dangerous)\b/, 'safety'],
  [/\b(?:nightlife|bars?|pubs?|clubs?|beer|alcohol)\b/, 'nightlife'],
];

const SEASON_MONTHS: [RegExp, number[]][] = [
  [/\bwinters?\b/, [12, 1, 2]],
  [/\bsummers?\b/, [4, 5, 6]],
  [/\bmonsoons?\b|\brainy season\b/, [7, 8, 9]],
  [/\bdiwali\b/, [10, 11]],
  [/\bchristmas\b|\bnew year\b/, [12]],
];

const COVERAGE_RE =
  /\b(?:what (?:can|do) you (?:answer|know|cover)|which (?:cities|places) (?:do you|does facttrail) cover|what (?:cities|places) (?:do you|does facttrail) cover|your coverage|what is facttrail|help)\b/;

/* ── place matching ──────────────────────────────────────────────────────── */

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const phraseRe = (p: string) => new RegExp(`(?:^|\\s)${esc(p)}(?:\\s|$)`);

/** Every spelling of an entity a reader may type. "Karim's" also as "karims". */
/** Trailing words that only say what kind of place it is: "Mehrangarh Fort" is also "Mehrangarh". */
const GENERIC_TAIL = new Set(['fort', 'palace', 'temple', 'ghat', 'tomb', 'bazaar', 'market', 'festival', 'dargah', 'restaurant', 'cafe', 'garden', 'gardens']);

function entityNeedles(e: CEntity): string[] {
  const out = new Set<string>();
  for (const n of [e.name, e.name.replace(/['’]/g, ''), ...e.aliases]) {
    const norm = normaliseQuery(n);
    if (!norm) continue;
    out.add(norm);
    const words = norm.split(' ');
    if (words.length === 2 && GENERIC_TAIL.has(words[1]!)) out.add(words[0]!);
  }
  return [...out];
}

interface Span { start: number; end: number }

function findPhrase(q: string, needle: string): Span | null {
  const m = phraseRe(needle).exec(q);
  if (!m) return null;
  const start = m.index + (m[0].startsWith(' ') ? 1 : 0);
  return { start, end: start + needle.length };
}

const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

/**
 * Entities named in the question, longest match first, without overlaps.
 * A one-word name must be 6+ letters ("lalbagh", "karims"), so ordinary words
 * do not turn into places.
 */
export function matchEntities(q: string, corpus: Corpus): { ids: number[]; spans: Span[] } {
  const cands: { e: CEntity; span: Span; len: number }[] = [];
  for (const e of corpus.entities) {
    for (const n of entityNeedles(e)) {
      if (!n.includes(' ') && n.length < 6) continue;
      const span = findPhrase(q, n);
      if (span) cands.push({ e, span, len: n.length });
    }
  }
  cands.sort((a, b) => b.len - a.len || b.e.popularity - a.e.popularity);
  const ids: number[] = [];
  const spans: Span[] = [];
  for (const c of cands) {
    if (ids.includes(c.e.id) || spans.some((s) => overlaps(s, c.span))) continue;
    ids.push(c.e.id);
    spans.push(c.span);
  }
  return { ids, spans };
}

/** A neighbourhood that is also a type word ("Fort" in Mumbai) never names a city. */
const TYPE_LIKE = new Set(['fort', 'clock tower', 'market', 'temple', 'palace', 'ghat']);

export function matchCities(q: string, corpus: Corpus, taken: Span[]): { ids: number[]; spans: Span[] } {
  const strong: { c: CCity; span: Span; len: number }[] = [];
  const weak: { c: CCity; span: Span; len: number }[] = [];
  for (const c of corpus.cities) {
    for (const n of [c.name, c.slug.replace(/-/g, ' '), ...c.aliases].map((x) => normaliseQuery(x))) {
      if (!n) continue;
      const span = findPhrase(q, n);
      if (span && !taken.some((t) => overlaps(t, span))) strong.push({ c, span, len: n.length });
    }
    for (const h of c.neighbourhoods.map((x) => normaliseQuery(x))) {
      if (!h || TYPE_LIKE.has(h)) continue;
      const span = findPhrase(q, h);
      if (span && !taken.some((t) => overlaps(t, span))) weak.push({ c, span, len: h.length });
    }
  }
  const pick = (list: typeof strong) => {
    list.sort((a, b) => b.len - a.len);
    const ids: number[] = [];
    const spans: Span[] = [];
    for (const x of list) {
      if (ids.includes(x.c.id) || spans.some((s) => overlaps(s, x.span))) continue;
      ids.push(x.c.id);
      spans.push(x.span);
    }
    // Keep the order the reader wrote them in ("jaipur vs udaipur").
    const order = ids.map((id, i) => ({ id, at: spans[i]!.start })).sort((a, b) => a.at - b.at);
    return { ids: order.map((o) => o.id), spans };
  };
  const s = pick(strong);
  if (s.ids.length) return s;
  return pick(weak);
}

function matchRegions(q: string, corpus: Corpus, taken: Span[]): { slugs: string[]; spans: Span[] } {
  const slugs: string[] = [];
  const spans: Span[] = [];
  for (const r of corpus.regions) {
    const span = findPhrase(q, normaliseQuery(r.name));
    if (span && !taken.some((t) => overlaps(t, span))) {
      slugs.push(r.slug);
      spans.push(span);
    }
  }
  return { slugs, spans };
}

/* ── the parser ──────────────────────────────────────────────────────────── */

function parseMonths(q: string, now: Date): number[] {
  const out = new Set<number>();
  for (const w of q.split(' ')) {
    if (w === 'may' || w === 'march') continue; // also verbs; handled below
    const m = monthFromWord(w);
    // Three-letter abbreviations collide with words ("jun" is fine, "dec" fine, "mar"/"jan" fine).
    if (m && (w.length > 3 || ['jan', 'feb', 'apr', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].includes(w))) out.add(m);
  }
  if (/\b(?:in|during|for|this|next|of|early|late|mid) may\b|\bmay$/.test(q)) out.add(5);
  if (/\b(?:in|during|for|this|next|of|early|late|mid) march\b|\bmarch$|\bmarch (?:or|and|to)\b/.test(q)) out.add(3);
  if (/\bthis month\b/.test(q)) out.add(monthInIndia(now));
  if (/\bnext month\b/.test(q)) out.add((monthInIndia(now) % 12) + 1);
  for (const [re, ms] of SEASON_MONTHS) if (re.test(q)) ms.forEach((m) => out.add(m));
  return [...out];
}

function parseFilters(q: string, now: Date): AskFilters {
  const f: AskFilters = {};
  if (/\b(?:veg|vegetarian|vegan|pure veg|jain)\b/.test(q) && !/\bnon\s?veg|\bnon vegetarian\b/.test(q)) f.veg = true;
  if (/\bfree (?:entry|to enter|admission|of charge)\b|\bno (?:entry )?fee\b|\bentry is free\b|\bfree places?\b/.test(q)) f.freeEntry = true;
  const mods = parseModifiers(q);
  if (mods.priceMax) f.priceMax = mods.priceMax;
  if (mods.durationMax) f.durationMax = mods.durationMax;
  if (/\b(?:under|less than|within) (?:an|1|one) hour\b|\bshort visit\b|\bquick\b/.test(q)) f.durationMax = 60;
  const day = q.match(/\b(?:on|open|every)?\s*(sun|mon|tue|tues|wed|thu|thurs|fri|sat)(?:day)?s?\b/);
  if (day) {
    const d = weekdayFromWord(day[1]!);
    if (d) f.openOn = d;
  }
  if (/\btoday\b/.test(q)) f.openOn = weekdayInIndia(now);
  if (/\btomorrow\b/.test(q)) {
    const t = weekdayInIndia(new Date(now.getTime() + 86_400_000));
    f.openOn = t;
  }
  if (/\b(?:late night|open late|at night|after dark|night|midnight|evening|dinner)\b/.test(q)) f.late = true;
  if (/\b(?:early morning|sunrise|morning|early)\b/.test(q)) f.early = true;
  if (/\bmetro\b|\bpublic transport\b|\bby train\b/.test(q)) f.metro = true;
  if (/\b(?:avoid (?:the )?crowds?|quiet|less crowded|not crowded|peaceful|quietest)\b/.test(q)) f.quiet = true;
  return f;
}

function parseDays(q: string): number | null {
  const m = q.match(/\b(\d{1,2}|one|two|three|four|five|six|seven)\s*(?:day|days|night|nights)\b/);
  if (m) {
    const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
    const n = words[m[1]!] ?? Number(m[1]);
    return Math.max(1, Math.min(5, n));
  }
  if (/\bweekend\b/.test(q)) return 2;
  if (/\bday trip\b|\bone day\b|\ba day\b/.test(q)) return 1;
  return null;
}

/** Filter and question words that are never a place name. */
const NON_PLACE = new Set([
  'veg', 'vegetarian', 'vegan', 'jain', 'pure', 'free', 'entry', 'cheap', 'budget', 'quick', 'late', 'night', 'early',
  'morning', 'evening', 'today', 'tomorrow', 'quiet', 'crowds', 'crowded', 'winter', 'summer', 'monsoon', 'weekend',
  'kids', 'family', 'couple', 'couples', 'solo', 'local', 'locals', 'like', 'want', 'love', 'would', 'please', 'next',
  'this', 'than', 'under', 'less', 'more', 'only', 'hour', 'hours', 'minutes', 'mins', 'price', 'not', 'no', 'non',
  'avoid', 'nearby', 'close', 'walking', 'distance', 'better', 'difference', 'sightseeing', 'eating', 'have', 'year',
]);

const FRAME = new Set([
  'a', 'an', 'the', 'in', 'at', 'to', 'of', 'on', 'for', 'and', 'or', 'with', 'near', 'around', 'from', 'is', 'are',
  'best', 'top', 'good', 'famous', 'popular', 'must', 'guide', 'travel', 'trip', 'tour', 'visit', 'visiting', 'see',
  'do', 'go', 'what', 'where', 'when', 'how', 'which', 'should', 'i', 'we', 'can', 'me', 'my', 'it', 'there', 'time',
  'things', 'places', 'place', 'some', 'any', 'list', 'show', 'tell', 'about', 'vs', 'versus', 'compare', 'between',
  'open', 'eat', 'food', 'does', 'do', 'you', 'have', 'get', 'reach', 'month', 'day', 'days', 'plan', 'itinerary',
  'close', 'closes', 'opens', 'long', 'much', 'need', 'spend', 'worth', 'city', 'town', 'india', 'facttrail',
]);

/**
 * Read a question. Pure: the corpus supplies the places, `now` the calendar.
 * `ctx` is the page the panel was opened on; it fills in the place only when
 * the question names none.
 */
export function parseAsk(question: string, corpus: Corpus, opts: { now?: Date; ctx?: AskContext } = {}): AskIntent {
  const now = opts.now ?? new Date();
  const q = normaliseQuery(question).slice(0, 300);

  const ent = matchEntities(q, corpus);
  const city = matchCities(q, corpus, ent.spans);
  const region = matchRegions(q, corpus, [...ent.spans, ...city.spans]);

  let entityIds = ent.ids;
  let cityIds = city.ids;
  let fromContext = false;

  // Read everything else from the question with the place names blanked out:
  // "Sun City" (Jodhpur) is not Sunday, "Hawa Mahal" is not a list of palaces.
  const spans = [...ent.spans, ...city.spans, ...region.spans];
  const free = spans
    .reduce((acc, s) => acc.slice(0, s.start) + ' '.repeat(s.end - s.start) + acc.slice(s.end), q)
    .replace(/\s+/g, ' ')
    .trim();

  const listTypes = TYPE_WORDS.filter(([re]) => re.test(free)).map(([, k]) => k);
  let category = matchCategory(free);
  if (listTypes.length) {
    const t = listTypes[0]!;
    const fromType: Category = ['street_food', 'cafe', 'restaurant', 'dish'].includes(t) ? 'food' : t === 'festival' ? 'culture' : 'places';
    if (!category || category === 'places' || category === 'experiences') category = fromType;
  }

  const months = parseMonths(free, now);
  const filters = parseFilters(free, now);
  const days = parseDays(free);
  const unsupported = UNSUPPORTED.find(([re]) => re.test(free))?.[1] ?? null;
  let factType = FACT_WORDS.find(([re]) => re.test(free))?.[1] ?? null;
  // "free entry" is about the price fact; "is it veg" about the diet fact.
  if (!factType && filters.freeEntry) factType = 'price';
  if (!factType && entityIds.length === 1 && filters.veg) factType = 'veg_status';
  if (!factType && entityIds.length === 1 && (filters.openOn || /\b(?:open|opens|closed|closes|close)\b/.test(free))) factType = 'opening_hours';

  const near = /\b(?:near|nearby|around|close to|next to|walking distance)\b/.test(free);
  const isCompare = /\bvs\b|\bversus\b|\bcompare\b|\bdifference between\b|\bor\b|\bbetter\b/.test(free);
  const isPlan = days !== null || /\bitinerary\b|\bplan (?:a |my )?(?:trip|day|visit)\b|\bday plan\b/.test(free);
  const isBestTime =
    /\bbest (?:time|month|season)\b|\bwhen (?:to|should i|should we|can i) (?:visit|go|travel)\b|\bwhich month\b|\bgood time\b|\bideal time\b/.test(free) ||
    (months.length > 0 && /\b(?:where|which (?:city|cities|place|places)|go|travel|trip|visit|holiday)\b/.test(free));

  if (entityIds.length === 0 && cityIds.length === 0 && region.slugs.length === 0 && opts.ctx) {
    if (opts.ctx.entityId && corpus.entities.some((e) => e.id === opts.ctx!.entityId)) {
      entityIds = [opts.ctx.entityId];
      fromContext = true;
    } else if (opts.ctx.cityId && corpus.cities.some((c) => c.id === opts.ctx!.cityId)) {
      cityIds = [opts.ctx.cityId];
      fromContext = true;
    }
  }

  // What is left may be a place FactTrail does not cover ("kochi").
  const rest = free
    .split(' ')
    .filter((w) => w && !FRAME.has(w) && !/^\d+$/.test(w) && !NON_PLACE.has(w))
    .filter((w) => !TYPE_WORDS.some(([re]) => re.test(w)) && !monthFromWord(w) && !weekdayFromWord(w))
    .filter((w) => !matchCategory(w) && !FACT_WORDS.some(([re]) => re.test(w)) && !UNSUPPORTED.some(([re]) => re.test(w)))
    .join(' ');

  const base = {
    q, cityIds, entityIds, regionSlugs: region.slugs, category, typeKeys: listTypes,
    months, filters, factType, near, days, unsupported, rest, fromContext,
  };

  let kind: AskKind;
  const places = entityIds.length + cityIds.length;
  if (!q || COVERAGE_RE.test(q)) kind = 'coverage';
  else if (isCompare && (entityIds.length >= 2 || cityIds.length >= 2)) kind = 'compare';
  else if (isPlan && (cityIds.length >= 1 || entityIds.length >= 1)) kind = 'plan';
  else if (unsupported && unsupported !== 'weather' && !factType) kind = 'unsupported';
  else if (unsupported === 'weather' && places === 0 && months.length === 0 && region.slugs.length === 0) kind = 'unsupported';
  else if (entityIds.length >= 1 && near && !listTypes.length && !category) kind = 'nearby';
  else if (entityIds.length >= 1 && near) kind = 'nearby';
  else if (entityIds.length >= 1) kind = 'entity_fact';
  else if (isBestTime || (unsupported === 'weather')) kind = 'best_time';
  else if (cityIds.length || region.slugs.length || category || listTypes.length || Object.keys(filters).length) kind = 'list';
  else kind = 'coverage';

  // Plan for a named entity = plan its city.
  if (kind === 'plan' && cityIds.length === 0 && entityIds.length) {
    const e = corpus.entities.find((x) => x.id === entityIds[0]);
    if (e) base.cityIds = [e.cityId];
  }
  return { ...base, kind };
}
