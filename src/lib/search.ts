import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { cities, countries, entities, queryRoutes, searchLog, states } from '@/db/schema';
import { isSmokeRequest } from '@/lib/client-ip';
import { normaliseQuery } from '@/lib/format';
import { placeRemainder } from '@/lib/place-words';
import { CATEGORIES, routes, type Category } from '@/lib/routes';

/* ===========================================================================
   Four-stage query resolver.

   Each stage answers or falls through; the stage that answered is reported
   back, because knowing *which* stage carried a query is how the gazetteer
   gets fed. Stage 1 is meant to carry ~85% of traffic — it is a dictionary
   lookup, and it is the reason search feels instant.

   The critical product rule sits at the end: an unresolved query never lands
   on an empty page. It degrades to the nearest useful surface and says so.
   =========================================================================== */

export interface ResolvedIntent {
  placeId: number | null;
  citySlug: string | null;
  stateSlug: string | null;
  /** Set by the world gazetteer stage; null for India's covered content. */
  countrySlug?: string | null;
  categorySlug: Category | null;
  filters: { priceMax?: number; durationMax?: number; typeKey?: string };
}

export interface SearchResult {
  resolved: boolean;
  stage: 1 | 2 | 3 | 4;
  stageLabel: string;
  intent: ResolvedIntent;
  /** Where Enter should take the user. Never null — see stage 4. */
  destination: string;
  /** True when we are sending them somewhere adjacent rather than exact. */
  isFallback: boolean;
  fallbackReason?: string;
  latencyMs: number;
}

export interface Suggestion {
  id: string;
  name: string;
  meta: string;
  path: string;
  icon: string;
  kind: 'place' | 'category' | 'entity';
}

export interface SuggestResponse {
  places: Suggestion[];
  categories: Suggestion[];
  entities: Suggestion[];
}

/* ── gazetteer ───────────────────────────────────────────────────────────── */

interface GazCity {
  id: number;
  slug: string;
  name: string;
  stateSlug: string;
  countrySlug: string;
  aliases: string[];
  neighbourhoods: string[];
}

interface GazEntity {
  id: number;
  slug: string;
  name: string;
  aliases: string[];
  category: Category;
  citySlug: string;
  stateSlug: string;
  countrySlug: string;
  popularity: number;
}

interface Gazetteer {
  cities: GazCity[];
  entities: GazEntity[];
  builtAt: number;
}

/**
 * The gazetteer is small (hundreds of cities, thousands of aliases) and read on
 * every keystroke, so it is held in memory and rebuilt on a timer rather than
 * queried. 5 minutes is short enough that a newly published city is searchable
 * within one coffee, and long enough that a crawler storm costs nothing.
 */
const GAZ_TTL_MS = 5 * 60 * 1000;
const globalForGaz = globalThis as unknown as { __wgGaz?: Gazetteer };

async function gazetteer(): Promise<Gazetteer> {
  const cached = globalForGaz.__wgGaz;
  if (cached && Date.now() - cached.builtAt < GAZ_TTL_MS) return cached;

  const [rows, entityRows] = await Promise.all([
    db
      .select({
        id: cities.id,
        slug: cities.slug,
        name: cities.name,
        stateSlug: states.slug,
        countrySlug: countries.slug,
        aliases: cities.aliases,
        neighbourhoods: cities.neighbourhoods,
      })
      .from(cities)
      .innerJoin(states, eq(states.id, cities.stateId))
      .innerJoin(countries, eq(countries.id, states.countryId))
      .where(eq(cities.state, 'published')),

    // Entity names go in the gazetteer too. Someone typing "amer fort" wants
    // the fort, not a list of forts, and that is a dictionary lookup rather
    // than something to leave to the fuzzy stages.
    db
      .select({
        id: entities.id,
        slug: entities.slug,
        name: entities.name,
        aliases: entities.aliases,
        category: entities.category,
        citySlug: cities.slug,
        stateSlug: states.slug,
        countrySlug: countries.slug,
        popularity: entities.popularity,
      })
      .from(entities)
      .innerJoin(cities, eq(cities.id, entities.cityId))
      .innerJoin(states, eq(states.id, cities.stateId))
      .innerJoin(countries, eq(countries.id, states.countryId))
      .where(eq(entities.state, 'published')),
  ]);

  const built: Gazetteer = {
    cities: rows,
    entities: entityRows.map((e) => ({ ...e, category: e.category as Category })),
    builtAt: Date.now(),
  };
  globalForGaz.__wgGaz = built;
  return built;
}

export function invalidateGazetteer(): void {
  globalForGaz.__wgGaz = undefined;
}

/** Category lexicon. The words people actually type, not the labels we print. */
const CATEGORY_WORDS: Record<Category, string[]> = {
  food: [
    'food', 'eat', 'eating', 'restaurant', 'restaurants', 'street food', 'streetfood',
    'cafe', 'cafes', 'dish', 'dishes', 'thali', 'breakfast', 'dinner', 'lunch',
    'kachori', 'lassi', 'chai', 'sweets', 'veg', 'vegetarian', 'cheap food', 'snacks',
    'biryani', 'dosa', 'chaat', 'where to eat', 'best food',
  ],
  places: [
    'places', 'place', 'visit', 'see', 'sightseeing', 'things to do', 'attractions',
    'fort', 'forts', 'monument', 'monuments', 'bazaar', 'market', 'markets', 'temple',
    'temples', 'palace', 'tourist', 'museum', 'lake', 'stepwell', 'sights',
  ],
  culture: [
    'culture', 'festival', 'festivals', 'tradition', 'traditions', 'craft', 'crafts',
    'art', 'music', 'dance', 'heritage', 'customs', 'ritual',
  ],
  experiences: [
    'experience', 'experiences', 'activity', 'activities', 'tour', 'walk', 'walks',
    'workshop', 'trek', 'safari', 'boat', 'cruise', 'ride', 'things to do with kids',
  ],
};

/**
 * Modifier parsing. Deliberately conservative: a number that is not clearly a
 * price or a duration is ignored rather than guessed, because a wrong filter
 * silently hides results and reads as "you have nothing".
 */
function parseModifiers(q: string): ResolvedIntent['filters'] {
  const filters: ResolvedIntent['filters'] = {};

  const price = q.match(/(?:under|below|less than|upto|up to|within)\s*₹?\s*(\d{2,5})/);
  if (price?.[1]) filters.priceMax = Number(price[1]);
  else if (/\bcheap\b|\bbudget\b|\baffordable\b/.test(q)) filters.priceMax = 300;

  const dur = q.match(/(?:under|below|less than|within)\s*(\d{1,3})\s*(?:min|minutes|mins)/);
  if (dur?.[1]) filters.durationMax = Number(dur[1]);
  else if (/\bquick\b|\bshort visit\b/.test(q)) filters.durationMax = 60;

  if (/\bstreet food\b/.test(q)) filters.typeKey = 'street_food';
  else if (/\bcafe|coffee\b/.test(q)) filters.typeKey = 'cafe';

  return filters;
}

function matchCategory(q: string): Category | null {
  let best: { cat: Category; len: number } | null = null;
  for (const cat of CATEGORIES) {
    for (const word of CATEGORY_WORDS[cat]) {
      // Whole-word/phrase containment. Longest match wins so "street food"
      // beats "food" and "things to do with kids" beats "things to do".
      const re = new RegExp(`(?:^|\\s)${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`);
      if (re.test(q) && (!best || word.length > best.len)) best = { cat, len: word.length };
    }
  }
  return best?.cat ?? null;
}

/**
 * Whole-phrase entity match.
 *
 * Requires the entity name (or an alias) to appear as a complete phrase, and
 * to be at least two tokens or ten characters — otherwise a one-word name like
 * "Lassiwala" would hijack any query containing it, and short names collide
 * with ordinary vocabulary. Longest match wins.
 */
function matchEntity(q: string, gaz: Gazetteer): GazEntity | null {
  let best: { entity: GazEntity; len: number } | null = null;

  for (const e of gaz.entities) {
    for (const candidate of [e.name, ...e.aliases]) {
      const norm = normaliseQuery(candidate);
      if (!norm) continue;
      if (norm.length < 10 && !norm.includes(' ')) continue;

      const re = new RegExp(`(?:^|\\s)${norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`);
      if (!re.test(q)) continue;

      // Tie-break on popularity so two entities sharing a name resolve to the
      // one people actually mean.
      if (!best || norm.length > best.len || (norm.length === best.len && e.popularity > best.entity.popularity)) {
        best = { entity: e, len: norm.length };
      }
    }
  }

  return best?.entity ?? null;
}

function matchCity(q: string, gaz: Gazetteer): GazCity | null {
  let best: { city: GazCity; len: number } | null = null;
  for (const city of gaz.cities) {
    const needles = [city.name.toLowerCase(), ...city.aliases.map((a) => a.toLowerCase())];
    // Neighbourhoods resolve to their city: "bandra" -> Mumbai.
    const hoods = city.neighbourhoods.map((h) => h.toLowerCase());
    for (const n of [...needles, ...hoods]) {
      const norm = normaliseQuery(n);
      if (!norm) continue;
      const re = new RegExp(`(?:^|\\s)${norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`);
      if (re.test(q) && (!best || norm.length > best.len)) best = { city, len: norm.length };
    }
  }
  return best?.city ?? null;
}

/* ── the resolver ────────────────────────────────────────────────────────── */

export async function resolveQuery(raw: string): Promise<SearchResult> {
  const started = performance.now();
  const q = normaliseQuery(raw);

  const blank = (): ResolvedIntent => ({
    placeId: null, citySlug: null, stateSlug: null, categorySlug: null, filters: {},
  });

  if (!q) {
    return {
      resolved: false, stage: 1, stageLabel: 'gazetteer', intent: blank(),
      destination: routes.india(), isFallback: false, latencyMs: 0,
    };
  }

  // Stage 0 (invisible): a query we have already answered. This is what keeps
  // one URL per intent — the same phrasing always lands in the same place.
  const [cached] = await db
    .select()
    .from(queryRoutes)
    .where(eq(queryRoutes.queryNorm, q))
    .limit(1);

  if (cached) {
    void db
      .update(queryRoutes)
      .set({ hits: sql`${queryRoutes.hits} + 1` })
      .where(eq(queryRoutes.id, cached.id))
      .catch(() => {});
    const intent = { ...blank(), ...(cached.intent as Partial<ResolvedIntent>) };
    return {
      resolved: true,
      stage: (cached.promotedFromStage ?? 1) as 1 | 2 | 3 | 4,
      stageLabel: 'query_route',
      intent,
      destination: cached.destination,
      isFallback: false,
      latencyMs: Math.round(performance.now() - started),
    };
  }

  const gaz = await gazetteer();
  const filters = parseModifiers(q);

  // ── Stage 1: gazetteer. Exact alias + lexicon. Target ~85% of traffic.

  // A named entity beats everything else. "amer fort" contains the category
  // word "fort" and the Jaipur neighbourhood "amer", so without this check it
  // resolves to a list of forts — technically defensible, and not what the
  // reader asked for.
  const entity = matchEntity(q, gaz);
  if (entity) {
    const intent: ResolvedIntent = {
      placeId: null,
      citySlug: entity.citySlug,
      stateSlug: entity.stateSlug,
      categorySlug: entity.category,
      filters,
    };
    return finish(
      raw, q, 1, 'gazetteer', intent,
      routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug, entity.countrySlug),
      false, started,
    );
  }

  const city = matchCity(q, gaz);
  const category = matchCategory(q);

  if (city) {
    const intent: ResolvedIntent = {
      placeId: city.id, citySlug: city.slug, stateSlug: city.stateSlug,
      categorySlug: category, filters,
    };
    const destination = category
      ? routes.category(city.stateSlug, city.slug, category, city.countrySlug)
      : routes.city(city.stateSlug, city.slug, city.countrySlug);
    return finish(raw, q, 1, 'gazetteer', intent, destination, false, started);
  }

  // ── Stage 1b: world gazetteer (roadmap §14). Every GeoNames city above
  // 15k people, its region and country, by name, alternate name ("bombay",
  // "munchen", "saigon") or airport code ("bkk"). After the covered stage, so
  // a published page always wins; before the fuzzy stages, because an exact
  // place name ("jaisalmer") must not be read as a typo of a covered one.
  const world = await worldMatch(q, category);
  if (world) {
    const intent: ResolvedIntent = {
      placeId: world.cityId, citySlug: world.citySlug, stateSlug: world.regionSlug,
      countrySlug: world.countrySlug, categorySlug: category, filters,
    };
    return finish(raw, q, 1, 'world gazetteer', intent, world.destination, false, started);
  }

  // ── Stage 2: trigram. Typos — "jaipour", "mumbay", "amer fot".
  const fuzzy = await fuzzyMatch(q);
  if (fuzzy) {
    const intent: ResolvedIntent = {
      placeId: fuzzy.cityId, citySlug: fuzzy.citySlug, stateSlug: fuzzy.stateSlug,
      categorySlug: fuzzy.category ?? category, filters,
    };
    return finish(raw, q, 2, 'trigram', intent, fuzzy.destination, false, started);
  }

  // ── Stage 3: full-text over entity names and blurbs. Paraphrases that still
  // share vocabulary with the corpus ("where do locals eat cheap").
  const fts = await fullTextMatch(q);
  if (fts) {
    const intent: ResolvedIntent = {
      placeId: fts.cityId, citySlug: fts.citySlug, stateSlug: fts.stateSlug,
      categorySlug: fts.category, filters,
    };
    return finish(raw, q, 3, 'full-text', intent, fts.destination, false, started);
  }

  // ── Stage 2b: world trigram. Typos of world places ("bangkock"). Not
  // promoted into query_routes: with 200k keys a half-typed word would match
  // something, and the cache must only learn answers a reader confirmed.
  const worldFuzzy = await worldFuzzyMatch(q, category);
  if (worldFuzzy) {
    const intent: ResolvedIntent = {
      placeId: worldFuzzy.cityId, citySlug: worldFuzzy.citySlug, stateSlug: worldFuzzy.regionSlug,
      countrySlug: worldFuzzy.countrySlug, categorySlug: category, filters,
    };
    return finish(raw, q, 2, 'world trigram', intent, worldFuzzy.destination, false, started, undefined, false);
  }

  // ── Stage 4: coverage-aware fallback.
  //
  // This is where a model call belongs once there is budget for one; until
  // then the honest behaviour is the same behaviour the plan demands of the
  // model path anyway — send the user somewhere real, and say it is a
  // fallback. A category with no place resolves to the India landing page
  // filtered to that category rather than to a city we invented.
  const intent: ResolvedIntent = { ...blank(), categorySlug: category, filters };
  const destination = routes.search(raw);
  return finish(
    raw, q, 4, 'fallback', intent, destination, true, started,
    category
      ? `No place matched, but "${category}" did — showing everything we have.`
      : 'Nothing matched that yet.',
  );
}

async function finish(
  raw: string,
  qNorm: string,
  stage: 1 | 2 | 3 | 4,
  stageLabel: string,
  intent: ResolvedIntent,
  destination: string,
  isFallback: boolean,
  started: number,
  fallbackReason?: string,
  promote = true,
): Promise<SearchResult> {
  const latencyMs = Math.round(performance.now() - started);

  // Release smoke tests on the live site leave no trace in the log or the learned routes.
  const smoke = await isSmokeRequest();
  if (smoke) promote = false;

  // Logging is fire-and-forget: a search must never wait on its own telemetry.
  if (!smoke) {
    void db
      .insert(searchLog)
      .values({ q: raw, qNorm, stage, resolved: !isFallback, destination, latencyMs })
      .catch(() => {});
  }

  // Promote anything stages 2-4 worked for into query_route, so the second
  // person to type it gets a stage-0 answer. This is the weekly gazetteer
  // review from the plan, happening continuously instead.
  if (promote && !isFallback && stage > 1) {
    void db
      .insert(queryRoutes)
      .values({
        queryNorm: qNorm,
        destination,
        // ResolvedIntent is a closed shape; the jsonb column wants an open
        // record, so widen it explicitly rather than loosening the interface.
        intent: { ...intent } as Record<string, unknown>,
        promotedFromStage: stage,
        hits: 1,
      })
      .onConflictDoNothing()
      .catch(() => {});
  }

  return { resolved: !isFallback, stage, stageLabel, intent, destination, isFallback, fallbackReason, latencyMs };
}

/* ── stage 2 & 3 implementations ─────────────────────────────────────────── */

interface Hit {
  cityId: number | null;
  citySlug: string | null;
  stateSlug: string | null;
  category: Category | null;
  destination: string;
}

async function fuzzyMatch(q: string): Promise<Hit | null> {
  // Compare the query against city names and entity names by trigram
  // similarity. 0.4 is the floor where "jaipour" hits and "japan" does not.
  const rows = await db.execute<{
    kind: string;
    city_slug: string;
    state_slug: string;
    country_slug: string;
    category: string | null;
    slug: string | null;
    city_id: number;
    score: number;
  }>(sql`
    SELECT 'city' AS kind, c.slug AS city_slug, s.slug AS state_slug, co.slug AS country_slug,
           NULL::text AS category, NULL::text AS slug, c.id AS city_id,
           similarity(c.name, ${q}) AS score
      FROM cities c JOIN states s ON s.id = c.state_id JOIN countries co ON co.id = s.country_id
     WHERE c.state = 'published' AND similarity(c.name, ${q}) > 0.4
     UNION ALL
    SELECT 'entity', c.slug, s.slug, co.slug, e.category::text, e.slug, c.id,
           similarity(e.name, ${q}) AS score
      FROM entities e
      JOIN cities c ON c.id = e.city_id
      JOIN states s ON s.id = c.state_id
      JOIN countries co ON co.id = s.country_id
     WHERE e.state = 'published' AND similarity(e.name, ${q}) > 0.4
     ORDER BY score DESC
     LIMIT 1
  `);

  const hit = rows.rows[0];
  if (!hit) return null;

  return {
    cityId: hit.city_id,
    citySlug: hit.city_slug,
    stateSlug: hit.state_slug,
    category: (hit.category as Category | null) ?? null,
    destination:
      hit.kind === 'entity' && hit.slug && hit.category
        ? routes.entity(hit.state_slug, hit.city_slug, hit.category as Category, hit.slug, hit.country_slug)
        : routes.city(hit.state_slug, hit.city_slug, hit.country_slug),
  };
}

async function fullTextMatch(q: string): Promise<Hit | null> {
  const rows = await db.execute<{
    city_slug: string;
    state_slug: string;
    country_slug: string;
    category: string;
    slug: string;
    city_id: number;
  }>(sql`
    SELECT c.slug AS city_slug, s.slug AS state_slug, co.slug AS country_slug, e.category::text AS category,
           e.slug, c.id AS city_id
      FROM entities e
      JOIN cities c ON c.id = e.city_id
      JOIN states s ON s.id = c.state_id
      JOIN countries co ON co.id = s.country_id
     WHERE e.state = 'published'
       AND to_tsvector('english', e.name || ' ' || COALESCE(e.blurb,'') || ' ' || COALESCE(e.answer,''))
           @@ plainto_tsquery('english', ${q})
     ORDER BY e.popularity DESC
     LIMIT 1
  `);

  const hit = rows.rows[0];
  if (!hit) return null;

  return {
    cityId: hit.city_id,
    citySlug: hit.city_slug,
    stateSlug: hit.state_slug,
    category: hit.category as Category,
    destination: routes.entity(hit.state_slug, hit.city_slug, hit.category as Category, hit.slug, hit.country_slug),
  };
}

/* ── world gazetteer ─────────────────────────────────────────────────────── */

/** Category phrases, longest first, stripped before a place-name lookup. */
const CATEGORY_PHRASES = Object.values(CATEGORY_WORDS).flat().sort((a, b) => b.length - a.length);

interface WorldHit {
  cityId: number | null;
  citySlug: string | null;
  regionSlug: string | null;
  countrySlug: string;
  destination: string;
}

interface WorldRow {
  place_type: 'city' | 'region' | 'country';
  city_id: number | null;
  city_slug: string | null;
  city_state: string | null;
  region_slug: string | null;
  country_slug: string;
  [k: string]: unknown;
}

/** The SELECT list shared by the exact and fuzzy lookups: one row with every
 *  slug the destination needs, whichever kind of place matched. */
const WORLD_SELECT = sql`
  SELECT g.place_type, c.id AS city_id, c.slug AS city_slug, c.state::text AS city_state,
         s.slug AS region_slug, co.slug AS country_slug
    FROM geo_names g
    LEFT JOIN cities c ON g.place_type = 'city' AND c.id = g.place_id
    LEFT JOIN states s ON s.id = CASE g.place_type WHEN 'city' THEN c.state_id
                                                   WHEN 'region' THEN g.place_id END
    JOIN countries co ON co.id = CASE g.place_type WHEN 'country' THEN g.place_id
                                                   ELSE s.country_id END`;

function worldDestination(r: WorldRow, category: Category | null): WorldHit {
  const hit = {
    cityId: r.city_id, citySlug: r.city_slug, regionSlug: r.region_slug, countrySlug: r.country_slug,
  };
  if (r.place_type === 'country') return { ...hit, destination: routes.country(r.country_slug) };
  if (r.place_type === 'region' || !r.city_slug) {
    return { ...hit, destination: routes.region(r.country_slug, r.region_slug!) };
  }
  // A covered city with a category word goes straight to that category page.
  // Category pages exist only for published cities (any country since wave 1).
  if (category && r.city_state === 'published') {
    return { ...hit, destination: routes.category(r.region_slug!, r.city_slug, category, r.country_slug) };
  }
  return { ...hit, destination: routes.place(r.country_slug, r.region_slug!, r.city_slug) };
}

/** Logs once, then stays quiet: a missing table must not take search down. */
let worldWarned = false;
function worldUnavailable(err: unknown): null {
  if (!worldWarned) {
    worldWarned = true;
    console.warn('[search] world gazetteer unavailable:', err instanceof Error ? err.message : err);
  }
  return null;
}

async function worldMatch(q: string, category: Category | null): Promise<WorldHit | null> {
  const rest = placeRemainder(q, CATEGORY_PHRASES);
  try {
    // The whole query may match any spelling, codes included ("bkk"). The
    // remainder may not match a code: "flights to bom" is not a place name.
    const rows = await db.execute<WorldRow>(sql`
      ${WORLD_SELECT}
      WHERE g.name_norm = ${q} OR (g.name_norm = ${rest} AND g.name_kind <= 1)
      ORDER BY (g.name_norm = ${q}) DESC, g.score DESC
      LIMIT 1`);
    const row = rows.rows[0];
    return row ? worldDestination(row, category) : null;
  } catch (err) {
    return worldUnavailable(err);
  }
}

async function worldFuzzyMatch(q: string, category: Category | null): Promise<WorldHit | null> {
  const needle = placeRemainder(q, CATEGORY_PHRASES) || q;
  if (needle.length < 5) return null;
  try {
    // `%` uses the trigram index (threshold 0.3); 0.5 is the floor where
    // "bangkock" finds Bangkok and ordinary words find nothing.
    const rows = await db.execute<WorldRow>(sql`
      ${WORLD_SELECT}
      WHERE g.name_kind = 0 AND g.name_norm % ${needle} AND similarity(g.name_norm, ${needle}) > 0.5
      ORDER BY similarity(g.name_norm, ${needle}) DESC, g.score DESC
      LIMIT 1`);
    const row = rows.rows[0];
    return row ? worldDestination(row, category) : null;
  } catch (err) {
    return worldUnavailable(err);
  }
}

interface WorldSuggestRow {
  place_type: 'city' | 'region' | 'country';
  place_id: number;
  name: string;
  region_name: string | null;
  country_name: string;
  covered: boolean;
  city_id: number | null;
  city_slug: string | null;
  city_state: string | null;
  region_slug: string | null;
  country_slug: string;
  [k: string]: unknown;
}

/** Prefix matches from the world gazetteer for the autocomplete panel. */
async function worldSuggest(q: string, limit: number): Promise<Suggestion[]> {
  try {
    const rows = await db.execute<WorldSuggestRow>(sql`
      SELECT DISTINCT ON (score_rank.place_type, score_rank.place_id) * FROM (
        SELECT g.place_type, g.place_id, g.score,
               COALESCE(c.name, s.name, co.name) AS name,
               s.name AS region_name, co.name AS country_name,
               CASE g.place_type
                 WHEN 'city' THEN c.state = 'published'
                 WHEN 'region' THEN s.state = 'published'
                 ELSE EXISTS (SELECT 1 FROM states ps WHERE ps.country_id = co.id AND ps.state = 'published')
               END AS covered,
               c.id AS city_id, c.slug AS city_slug, c.state::text AS city_state,
               s.slug AS region_slug, co.slug AS country_slug
          FROM geo_names g
          LEFT JOIN cities c ON g.place_type = 'city' AND c.id = g.place_id
          LEFT JOIN states s ON s.id = CASE g.place_type WHEN 'city' THEN c.state_id
                                                         WHEN 'region' THEN g.place_id END
          JOIN countries co ON co.id = CASE g.place_type WHEN 'country' THEN g.place_id
                                                         ELSE s.country_id END
         WHERE g.name_norm LIKE ${`${q}%`} AND g.name_kind <= 1
         ORDER BY g.score DESC
         LIMIT ${limit * 3}
      ) score_rank
      ORDER BY score_rank.place_type, score_rank.place_id, score_rank.score DESC`);

    return rows.rows
      .sort((a, b) => Number(b.score) - Number(a.score))
      .slice(0, limit)
      .map((r) => {
        const kind = r.place_type === 'country' ? 'Country' : r.place_type === 'region' ? 'Region' : null;
        const where = r.place_type === 'city' ? `${r.region_name}, ${r.country_name}` : r.place_type === 'region' ? r.country_name : '';
        const meta = [kind, where, r.covered ? null : 'no guide yet'].filter(Boolean).join(' · ');
        return {
          id: `world-${r.place_type}-${r.place_id}`,
          name: r.name,
          meta,
          path: worldDestination(r, null).destination,
          icon: '◎',
          kind: 'place' as const,
        };
      });
  } catch (err) {
    return worldUnavailable(err) ?? [];
  }
}

/* ── autocomplete ────────────────────────────────────────────────────────── */

/** Budget: p95 under 50 ms. Three small queries, no joins deeper than two. */
export async function suggest(raw: string): Promise<SuggestResponse> {
  const q = normaliseQuery(raw);
  if (q.length < 2) return { places: [], categories: [], entities: [] };

  const gaz = await gazetteer();
  const like = `%${q}%`;

  const places: Suggestion[] = gaz.cities
    .filter((c) => {
      // Match in both directions. "jaip" is a prefix of Jaipur (the user is
      // still typing), and "jaipur food" contains Jaipur (they have typed past
      // it). Checking only one direction drops the city from the panel as soon
      // as a second word appears, which is exactly when it is most useful.
      const needles = [c.name, ...c.aliases, ...c.neighbourhoods].map((n) => normaliseQuery(n));
      return needles.some((n) => n.length > 0 && (n.includes(q) || q.includes(n)));
    })
    .slice(0, 3)
    .map((c) => ({
      id: `city-${c.id}`,
      name: c.name,
      meta: c.stateSlug.replace(/-/g, ' '),
      path: routes.city(c.stateSlug, c.slug, c.countrySlug),
      icon: '◎',
      kind: 'place' as const,
    }));

  // Then the world: places we do not cover yet are still places. Covered
  // cities stay first, and a world row that is one of them is not repeated.
  if (places.length < 5) {
    const seen = new Set(places.map((p) => p.path));
    for (const w of await worldSuggest(q, 5)) {
      if (places.length >= 5) break;
      if (!seen.has(w.path)) {
        seen.add(w.path);
        places.push(w);
      }
    }
  }

  const category = matchCategory(q);
  const city = matchCity(q, gaz);
  const categories: Suggestion[] =
    category && city
      ? [{
          id: `cat-${category}-${city.slug}`,
          name: `${category === 'food' ? 'Food' : category === 'places' ? 'Places' : category} in ${city.name}`,
          meta: 'canonical route',
          path: routes.category(city.stateSlug, city.slug, category, city.countrySlug),
          icon: category === 'food' ? '🍽' : '⛰',
          kind: 'category' as const,
        }]
      : [];

  const entityRows = await db
    .select({
      id: entities.id,
      name: entities.name,
      slug: entities.slug,
      category: entities.category,
      typeLabel: entities.typeLabel,
      citySlug: cities.slug,
      cityName: cities.name,
      stateSlug: states.slug,
      countrySlug: countries.slug,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(eq(entities.state, 'published'), sql`LOWER(${entities.name}) LIKE ${like}`))
    .orderBy(desc(entities.popularity))
    .limit(4);

  return {
    places,
    categories,
    entities: entityRows.map((e) => ({
      id: `e-${e.id}`,
      name: e.name,
      meta: `${e.typeLabel} · ${e.cityName}`,
      path: routes.entity(e.stateSlug, e.citySlug, e.category as Category, e.slug, e.countrySlug),
      icon: '◆',
      kind: 'entity' as const,
    })),
  };
}
