import type { FactTypeKey } from '@/lib/facts';
import type { Category } from '@/lib/routes';

/* ===========================================================================
   The published corpus (Phase 5: Ask, Compare, Plan, MCP).

   Everything in Phase 5 is plain code over published rows: no model is called
   at request time. lib/queries.ts getPublishedCorpus() loads this shape from
   the database (published cities and entities, live facts only, with their
   sources) and holds it in memory for five minutes; every Phase 5 module is a
   pure function over it, which is also what makes them unit-testable.
   =========================================================================== */

export interface CSource {
  id: number;
  title: string;
  url: string | null;
  publisher: string | null;
  /** Roadmap §9.1: 1 = official authority … 6 = other. Lower is better. */
  tier: number;
}

export interface CFact {
  id: number;
  entityId: number;
  type: FactTypeKey;
  key: string;
  /** Exactly as the chip prints it. Never reworded. */
  value: string;
  numericValue: number | null;
  verifiedAt: Date;
  expiresAt: Date;
  /** fact_sources when the pipeline recorded them, else the entity's own sources. */
  sourceIds: number[];
}

export interface CEntity {
  id: number;
  name: string;
  slug: string;
  aliases: string[];
  category: Category;
  typeKey: string;
  typeLabel: string;
  blurb: string | null;
  lat: number | null;
  lon: number | null;
  popularity: number;
  cityId: number;
  lastVerifiedAt: Date | null;
  /** Canonical page, from lib/routes. */
  path: string;
  facts: CFact[];
  /** entity_sources, best tier first. */
  sourceIds: number[];
}

export interface CCity {
  id: number;
  slug: string;
  name: string;
  aliases: string[];
  neighbourhoods: string[];
  regionSlug: string;
  regionName: string;
  countrySlug: string;
  countryName: string;
  lat: number | null;
  lon: number | null;
  /** cities.best_months (1-12). Empty when an editor has not set it. */
  bestMonths: number[];
  /** The region's editorial best season ("October to March"), if published. */
  bestSeason: string | null;
  blurb: string | null;
  path: string;
  regionPath: string;
}

export interface CRegion {
  slug: string;
  name: string;
  countrySlug: string;
  bestSeason: string | null;
  path: string;
}

export interface Corpus {
  cities: CCity[];
  entities: CEntity[];
  regions: CRegion[];
  sources: Record<number, CSource>;
  builtAt: number;
}

/** Live = not expired at `now`. The loader already filters; this re-checks,
 *  because the corpus is cached for minutes and rule 2 is absolute. */
export function liveFacts(e: CEntity, now: Date): CFact[] {
  return e.facts.filter((f) => f.expiresAt.getTime() > now.getTime());
}

export function factOf(e: CEntity, type: FactTypeKey, now: Date): CFact | null {
  return liveFacts(e, now).find((f) => f.type === type) ?? null;
}

export function cityById(c: Corpus, id: number): CCity | undefined {
  return c.cities.find((x) => x.id === id);
}
