import { normaliseQuery } from '@/lib/format';
import { CATEGORIES, type Category } from '@/lib/routes';

/* ===========================================================================
   Pure matchers shared by the search resolver (lib/search.ts) and Ask
   FactTrail (lib/ask/intent.ts). No database, so both the resolver and the
   unit tests can use them. Moved here unchanged from lib/search.ts (Phase 5).
   =========================================================================== */

export interface ResolvedFilters { priceMax?: number; durationMax?: number; typeKey?: string }

/* ── gazetteer ───────────────────────────────────────────────────────────── */

export interface GazCity {
  id: number;
  slug: string;
  name: string;
  stateSlug: string;
  countrySlug: string;
  aliases: string[];
  neighbourhoods: string[];
}

export interface GazEntity {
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

export interface Gazetteer {
  cities: GazCity[];
  entities: GazEntity[];
  builtAt: number;
}

/** Category lexicon. The words people actually type, not the labels we print. */
export const CATEGORY_WORDS: Record<Category, string[]> = {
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
export function parseModifiers(q: string): ResolvedFilters {
  const filters: ResolvedFilters = {};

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

export function matchCategory(q: string): Category | null {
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
export function matchEntity(q: string, gaz: Gazetteer): GazEntity | null {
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

export function matchCity(q: string, gaz: Gazetteer): GazCity | null {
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
