import 'server-only';
import { sql } from 'drizzle-orm';
import { db } from '@/db';
import wave from '../../data/india-wave0.json';
import wave1 from '../../data/wave1.json';
import type { CityPublishInput } from '@/lib/city-publish';

/**
 * Admin reads for /admin/cities (roadmap Phase 4, wave 0). Not public, so it
 * lives outside lib/queries.ts. The target list is data/india-wave0.json,
 * bundled at build time.
 */

type Row = Record<string, unknown>;
const rows = async <T extends Row>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

export const WAVE0_GEONAMES_IDS: number[] = (wave as { cities: { geonamesId: number }[] }).cities.map((c) => c.geonamesId);
/** Phase 4 wave 1: UAE, Thailand, Singapore, Vietnam (data/wave1.json). */
export const WAVE1_GEONAMES_IDS: number[] = (wave1 as { cities: { geonamesId: number }[] }).cities.map((c) => c.geonamesId);
export const TARGET_GEONAMES_IDS: number[] = [...WAVE0_GEONAMES_IDS, ...WAVE1_GEONAMES_IDS];

export interface CityPublishRow extends CityPublishInput {
  cityState: string;
}

/** The rule's input for one city, read fresh (the publish action calls this inside its check). */
export async function cityPublishInput(cityId: number): Promise<CityPublishRow | null> {
  const [c] = await rows<{ intro: string | null; best_months: number[]; state: string; hero: boolean }>(sql`
    SELECT c.intro, c.best_months, c.state::text AS state,
           EXISTS (SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
                    WHERE ei.city_id = c.id AND ei.role = 'hero' AND i.cleared_at IS NOT NULL) AS hero
      FROM cities c WHERE c.id = ${cityId}`);
  if (!c) return null;
  const entities = await rows<{ category: string; state: string; has_hero: boolean }>(sql`
    SELECT e.category::text AS category, e.state::text AS state,
           EXISTS (SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
                    WHERE ei.entity_id = e.id AND ei.role = 'hero' AND i.cleared_at IS NOT NULL) AS has_hero
      FROM entities e WHERE e.city_id = ${cityId} AND e.state <> 'archived'`);
  return {
    intro: c.intro,
    bestMonths: c.best_months ?? [],
    // No sourced season data exists for a city that is not live yet.
    bestMonthsSourced: c.state === 'published',
    entities: entities.map((e) => ({ category: e.category, state: e.state, hasHero: e.has_hero })),
    hasHeroImage: c.hero,
    cityState: c.state,
  };
}

export interface WaveCity {
  id: number; name: string; slug: string; stateSlug: string; regionName: string; regionState: string;
  countrySlug: string; countryName: string; wave: 0 | 1;
  state: string; intro: string | null; hero: boolean;
  counts: Record<string, number>;
  withHero: number;
}

/** Target cities of waves 0 and 1, India first; `country` narrows to one country. */
export async function waveCities(country?: string): Promise<WaveCity[]> {
  const cs = await rows<{
    id: number; name: string; slug: string; state_slug: string; region_name: string; region_state: string; state: string;
    intro: string | null; hero: boolean; country_slug: string; country_name: string; geonames_id: number;
  }>(sql`
    SELECT c.id, c.name, c.slug, s.slug AS state_slug, s.name AS region_name, s.state::text AS region_state, c.state::text AS state, c.intro,
           co.slug AS country_slug, co.name AS country_name, c.geonames_id,
           EXISTS (SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
                    WHERE ei.city_id = c.id AND ei.role = 'hero' AND i.cleared_at IS NOT NULL) AS hero
      FROM cities c JOIN states s ON s.id = c.state_id JOIN countries co ON co.id = s.country_id
     WHERE c.geonames_id IN (${sql.join(TARGET_GEONAMES_IDS.map((g) => sql`${g}`), sql`, `)})
       AND (${country ?? null}::text IS NULL OR co.slug = ${country ?? null})
     ORDER BY (co.slug = 'india') DESC, co.name, (c.state = 'published') DESC, c.name`);
  if (!cs.length) return [];
  const counts = await rows<{ city_id: number; state: string; n: number; with_hero: number }>(sql`
    SELECT e.city_id, e.state::text AS state, COUNT(*)::int AS n,
           COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
                                           WHERE ei.entity_id = e.id AND ei.role = 'hero' AND i.cleared_at IS NOT NULL))::int AS with_hero
      FROM entities e WHERE e.city_id IN (${sql.join(cs.map((c) => sql`${c.id}`), sql`, `)})
     GROUP BY e.city_id, e.state`);
  return cs.map((c) => {
    const mine = counts.filter((r) => r.city_id === c.id);
    return {
      id: c.id, name: c.name, slug: c.slug, stateSlug: c.state_slug, regionName: c.region_name, regionState: c.region_state,
      countrySlug: c.country_slug, countryName: c.country_name, wave: WAVE1_GEONAMES_IDS.includes(c.geonames_id) ? 1 : 0,
      state: c.state, intro: c.intro, hero: c.hero,
      counts: Object.fromEntries(mine.map((r) => [r.state, r.n])),
      withHero: mine.reduce((a, r) => a + r.with_hero, 0),
    };
  });
}
