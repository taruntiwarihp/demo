import { distanceMetres } from '@/lib/format';
import { CATEGORIES, type Category } from '@/lib/routes';
import { makeCiter, type Footnote, type Sentence, factLine } from '@/lib/ask/cite';
import { factOf, type CCity, type CEntity, type Corpus } from '@/lib/ask/types';
import { closedDays, hoursSpan, WEEKDAYS, WEEKDAY_NAMES, type Weekday } from '@/lib/ask/time';

/* ===========================================================================
   Trip planner (Phase 5, light): destination, 1-5 days, interests, pace.

   Days are built from published entities with stored coordinates, grouped by
   straight-line (haversine) distance, ordered so each stop is the nearest
   unvisited one, and checked against the closed days the hours facts state.
   It shows "~X km from the previous stop", never a travel time: there is no
   routing engine (roadmap §8.3). No prices, no accounts. The whole state is
   in the URL, so a plan is shared by sharing its link.
   =========================================================================== */

export type Pace = 'relaxed' | 'standard' | 'packed';
export const PACE_STOPS: Record<Pace, number> = { relaxed: 3, standard: 4, packed: 6 };
export const PACES: Pace[] = ['relaxed', 'standard', 'packed'];
export const MAX_DAYS = 5;

export interface PlanInput {
  city: string;
  days: number;
  interests: Category[];
  pace: Pace;
  /** Weekday of day 1. Unset = no opening-day check. */
  start: Weekday | null;
  /** A reader's own order: entity ids per day, "12.4.9_3.7". */
  order: string | null;
}

export interface PlanStop {
  entityId: number;
  name: string;
  path: string;
  category: Category;
  typeLabel: string;
  lat: number;
  lon: number;
  /** Straight-line metres from the previous stop of the day; null for the first. */
  fromPrevM: number | null;
  hours: Sentence | null;
  duration: Sentence | null;
  /** Set when the hours fact says it is closed on this day's weekday. */
  closedNote: string | null;
}

export interface PlanDay {
  n: number;
  weekday: Weekday | null;
  stops: PlanStop[];
  /** Sum of the straight-line hops, metres. */
  hopsM: number;
}

export interface PlanResult {
  input: PlanInput;
  city: CCity;
  days: PlanDay[];
  notes: string[];
  footnotes: Footnote[];
  factIds: number[];
  /** Candidates for these interests in this city, with coordinates. */
  available: number;
}

/* ── URL state ───────────────────────────────────────────────────────────── */

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export function parsePlanParams(p: Params): PlanInput | null {
  const city = one(p.d).toLowerCase().trim();
  if (!/^[a-z0-9-]{2,64}$/.test(city)) return null;
  const days = Math.max(1, Math.min(MAX_DAYS, Number.parseInt(one(p.days) || '2', 10) || 2));
  const raw = Array.isArray(p.i) ? p.i.join(',') : one(p.i);
  const interests = raw.split(',').map((x) => x.trim()).filter((x): x is Category => (CATEGORIES as readonly string[]).includes(x));
  const pace = (PACES as string[]).includes(one(p.pace)) ? (one(p.pace) as Pace) : 'standard';
  const s = one(p.start).toLowerCase();
  const start = (WEEKDAYS as readonly string[]).includes(s) ? (s as Weekday) : null;
  const order = /^[0-9._]{1,400}$/.test(one(p.o)) ? one(p.o) : null;
  return { city, days, interests: interests.length ? [...new Set(interests)] : ['places', 'food'], pace, start, order };
}

/** The canonical query string for a plan (stable order, so one plan = one URL). */
export function planQuery(i: PlanInput, order?: string | null): string {
  const q = new URLSearchParams();
  q.set('d', i.city);
  q.set('days', String(i.days));
  q.set('i', i.interests.join(','));
  q.set('pace', i.pace);
  if (i.start) q.set('start', i.start);
  const o = order === undefined ? i.order : order;
  if (o) q.set('o', o);
  return q.toString();
}

export function orderString(days: { stops: { entityId: number }[] }[]): string {
  return days.map((d) => d.stops.map((s) => s.entityId).join('.')).join('_');
}

/* ── grouping ────────────────────────────────────────────────────────────── */

interface Pt { e: CEntity; lat: number; lon: number }
const dist = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => distanceMetres(a, b);

/**
 * k groups of near-equal size by distance: farthest-point seeds, then a few
 * rounds of capacity-limited nearest-centre assignment. Deterministic.
 */
export function groupByDistance<T extends { lat: number; lon: number }>(pts: T[], k: number): T[][] {
  if (k <= 1 || pts.length <= 1) return [pts.slice()];
  k = Math.min(k, pts.length);
  const seeds: { lat: number; lon: number }[] = [pts[0]!];
  while (seeds.length < k) {
    let best = pts[0]!;
    let bestD = -1;
    for (const p of pts) {
      const d = Math.min(...seeds.map((s) => dist(p, s)));
      if (d > bestD) { bestD = d; best = p; }
    }
    seeds.push(best);
  }
  let centres = seeds.map((s) => ({ ...s }));
  const cap = Math.ceil(pts.length / k);
  let groups: T[][] = [];
  for (let round = 0; round < 8; round++) {
    groups = centres.map(() => []);
    // Points closest to some centre are placed first, so the clear cases fix the groups.
    const order = pts
      .map((p, i) => ({ p, i, d: centres.map((c) => dist(p, c)) }))
      .sort((x, y) => Math.min(...x.d) - Math.min(...y.d) || x.i - y.i);
    for (const { p, d } of order) {
      const ranked = d.map((v, gi) => ({ v, gi })).sort((x, y) => x.v - y.v || x.gi - y.gi);
      const g = ranked.find((r) => groups[r.gi]!.length < cap) ?? ranked[0]!;
      groups[g.gi]!.push(p);
    }
    centres = groups.map((g, gi) =>
      g.length ? { lat: g.reduce((s, p) => s + p.lat, 0) / g.length, lon: g.reduce((s, p) => s + p.lon, 0) / g.length } : centres[gi]!,
    );
  }
  return groups.filter((g) => g.length > 0);
}

/** Nearest-neighbour order, starting from the stop that opens earliest (else the first given). */
function routeOrder(pts: Pt[], now: Date): Pt[] {
  if (pts.length <= 2) return pts.slice();
  const opens = (p: Pt) => {
    const h = factOf(p.e, 'opening_hours', now);
    return h ? hoursSpan(h.value).opens ?? 24 * 60 : 24 * 60;
  };
  const rest = pts.slice();
  let startIdx = 0;
  rest.forEach((p, i) => { if (opens(p) < opens(rest[startIdx]!)) startIdx = i; });
  const out = [rest.splice(startIdx, 1)[0]!];
  while (rest.length) {
    const last = out[out.length - 1]!;
    let bi = 0;
    rest.forEach((p, i) => { if (dist(last, p) < dist(last, rest[bi]!)) bi = i; });
    out.push(rest.splice(bi, 1)[0]!);
  }
  return out;
}

function closedOn(e: CEntity, day: Weekday | null, now: Date): boolean {
  if (!day) return false;
  const h = factOf(e, 'opening_hours', now);
  return !!h && closedDays(h.value).includes(day);
}

/* ── the plan ────────────────────────────────────────────────────────────── */

export function buildPlan(corpus: Corpus, input: PlanInput, now = new Date()): PlanResult | { error: 'not_found' | 'empty'; city?: CCity } {
  const city = corpus.cities.find((c) => c.slug === input.city);
  if (!city) return { error: 'not_found' };
  const cands: Pt[] = corpus.entities
    .filter((e) => e.cityId === city.id && input.interests.includes(e.category) && e.lat != null && e.lon != null)
    .map((e) => ({ e, lat: e.lat!, lon: e.lon! }));
  if (cands.length === 0) return { error: 'empty', city };

  const notes: string[] = [];
  const perDay = PACE_STOPS[input.pace];
  let dayCount = Math.min(input.days, cands.length);
  if (dayCount < input.days) notes.push(`FactTrail has ${cands.length} ${cands.length === 1 ? 'entry' : 'entries'} for these interests in ${city.name}, so this plan has ${dayCount} ${dayCount === 1 ? 'day' : 'days'}.`);
  const chosen = cands.slice(0, dayCount * perDay); // popularity order from the corpus
  if (cands.length > chosen.length) notes.push(`${cands.length - chosen.length} more ${city.name} entries fit these interests. Pick a faster pace or more days to see them.`);

  const weekdayOf = (i: number): Weekday | null => (input.start ? WEEKDAYS[(WEEKDAYS.indexOf(input.start) + i) % 7]! : null);

  let groups: Pt[][];
  const custom = input.order ? applyOrder(input.order, chosen) : null;
  if (custom) {
    groups = custom;
    dayCount = groups.length;
  } else {
    groups = groupByDistance(chosen, dayCount);
    dayCount = groups.length;
    // Opening days: move a stop that is closed on its day to the nearest day it is open.
    if (input.start) {
      for (let gi = 0; gi < groups.length; gi++) {
        for (const p of groups[gi]!.slice()) {
          if (!closedOn(p.e, weekdayOf(gi), now)) continue;
          const target = groups
            .map((g, j) => ({ j, d: g.length ? Math.min(...g.map((q) => dist(p, q))) : Infinity }))
            .filter((x) => x.j !== gi && !closedOn(p.e, weekdayOf(x.j), now) && groups[x.j]!.length <= perDay)
            .sort((x, y) => x.d - y.d)[0];
          if (target) {
            groups[gi] = groups[gi]!.filter((q) => q !== p);
            groups[target.j]!.push(p);
            notes.push(`${p.e.name} moved to day ${target.j + 1}: its checked hours say it is closed on ${WEEKDAY_NAMES[weekdayOf(gi)!]}s.`);
          }
        }
      }
      groups = groups.filter((g) => g.length);
    }
    groups = groups.map((g) => routeOrder(g, now));
  }

  const cite = makeCiter(corpus);
  const days: PlanDay[] = groups.map((g, gi) => {
    const wd = weekdayOf(gi);
    let hops = 0;
    const stops = g.map((p, si) => {
      const prev = si > 0 ? g[si - 1]! : null;
      const fromPrevM = prev ? dist(prev, p) : null;
      if (fromPrevM) hops += fromPrevM;
      const h = factOf(p.e, 'opening_hours', now);
      const d = factOf(p.e, 'duration', now);
      return {
        entityId: p.e.id, name: p.e.name, path: p.e.path, category: p.e.category, typeLabel: p.e.typeLabel,
        lat: p.lat, lon: p.lon, fromPrevM,
        hours: h ? factLine(cite, p.e, h, false) : null,
        duration: d ? factLine(cite, p.e, d, false) : null,
        closedNote: wd && closedOn(p.e, wd, now) ? `Its checked hours say it is closed on ${WEEKDAY_NAMES[wd]}s.` : null,
      };
    });
    return { n: gi + 1, weekday: wd, stops, hopsM: hops };
  });

  return { input: { ...input, days: dayCount }, city, days, notes, footnotes: cite.notes, factIds: cite.factIds(), available: cands.length };
}

/** A reader's order, used only when it names exactly the chosen stops. */
function applyOrder(order: string, chosen: Pt[]): Pt[][] | null {
  const byId = new Map(chosen.map((p) => [p.e.id, p]));
  const days = order.split('_').map((d) => d.split('.').filter(Boolean).map(Number));
  const seen = new Set<number>();
  const out: Pt[][] = [];
  for (const d of days) {
    const g: Pt[] = [];
    for (const id of d) {
      const p = byId.get(id);
      if (!p || seen.has(id)) return null;
      seen.add(id);
      g.push(p);
    }
    if (g.length) out.push(g);
  }
  return seen.size === chosen.length && out.length > 0 && out.length <= MAX_DAYS ? out : null;
}

/** Order strings for "move up / down / to the next day" links. Pure. */
export function moveStop(days: { stops: { entityId: number }[] }[], day: number, idx: number, dir: 'up' | 'down' | 'next' | 'prev'): string | null {
  const grid = days.map((d) => d.stops.map((s) => s.entityId));
  const row = grid[day];
  if (!row || row[idx] === undefined) return null;
  if (dir === 'up' || dir === 'down') {
    const j = dir === 'up' ? idx - 1 : idx + 1;
    if (j < 0 || j >= row.length) return null;
    [row[idx], row[j]] = [row[j]!, row[idx]!];
  } else {
    const t = dir === 'next' ? day + 1 : day - 1;
    if (t < 0 || t >= grid.length) return null;
    const [id] = row.splice(idx, 1);
    grid[t]!.push(id!);
  }
  return grid.filter((r) => r.length).map((r) => r.join('.')).join('_');
}
