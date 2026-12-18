import { and, asc, desc, eq, gt, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  carBrands, carMarketAvailability, carModels, carVariants,
  cities, contentBlocks, countries, entities, entityImages, entityRelations,
  entitySources, entityThemes, facts, factSources, faqs, images, sources, states, themes,
} from '@/db/schema';
import { isCategory, routes, type Category } from '@/lib/routes';
import { FACT_TYPES, type FactTypeKey } from '@/lib/facts';
import { distanceMetres } from '@/lib/format';
import { countryGate } from '@/lib/country-publish';
import { carKey } from '@/lib/cars';

/* ===========================================================================
   The three rendering rules from the plan are enforced here, once, so no page
   can forget one:

     1. Only `published` rows reach the public site.
     2. An expired fact does not render — the chip disappears.
     3. An image without `cleared_at` never renders, at any size.

   Every public read below carries all three. A query written outside this file
   is a bug.
   =========================================================================== */

const PUBLISHED = sql`'published'`;

/**
 * Country scoping (Phase 4 wave 1). A region or city slug is unique only inside
 * its country ("bangkok" is a Thai province and could be an Indian one), so
 * every read behind a guide page names its country. The default is India, so
 * every India page reads exactly what it read before wave 1.
 */
export const INDIA = 'india';

/** Clause: this image is legally renderable. */
const imageCleared = isNotNull(images.clearedAt);

export interface ImageRef {
  id: number;
  url: string;
  width: number | null;
  height: number | null;
  focalX: number;
  focalY: number;
  blurhash: string | null;
  dominantColor: string | null;
  alt: string | null;
  caption: string | null;
  attribution: string;
  author: string | null;
  authorUrl: string | null;
  license: string;
  licenseUrl: string | null;
  provider: string;
}

export interface FactRef {
  id: number;
  type: FactTypeKey;
  key: string;
  value: string;
  numericValue: number | null;
  ttlDays: number;
  expiresAt: Date;
  verifiedAt: Date;
  confidence: 'high' | 'medium' | 'low';
}

export interface EntityCard {
  id: number;
  name: string;
  slug: string;
  category: Category;
  typeKey: string;
  typeLabel: string;
  blurb: string | null;
  citySlug: string;
  cityName: string;
  stateSlug: string;
  countrySlug: string;
  lastVerifiedAt: Date | null;
  sourceCount: number;
  image: ImageRef | null;
  facts: FactRef[];
}

/* ── image helpers ───────────────────────────────────────────────────────── */

function toImageRef(
  img: typeof images.$inferSelect,
  join?: { caption: string | null; altText: string | null },
): ImageRef {
  return {
    id: img.id,
    // A re-hostable asset is served from our own CDN path; everything else
    // keeps the provider URL, which several provider terms require.
    url: img.localPath ?? img.originalUrl,
    width: img.width,
    height: img.height,
    focalX: img.focalX,
    focalY: img.focalY,
    blurhash: img.blurhash,
    dominantColor: img.dominantColor,
    alt: join?.altText ?? null,
    caption: join?.caption ?? null,
    attribution: img.attributionText,
    author: img.author,
    authorUrl: img.authorUrl,
    license: img.license,
    licenseUrl: img.licenseUrl,
    provider: img.provider,
  };
}

/* ── geography ───────────────────────────────────────────────────────────── */

export async function getPublishedStates(country: string = INDIA) {
  return db
    .select({
      id: states.id,
      slug: states.slug,
      name: states.name,
      regionLabel: states.regionLabel,
      blurb: states.blurb,
      bestSeason: states.bestSeason,
      cityCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${cities}
        WHERE ${cities.stateId} = ${states.id} AND ${cities.state} = ${PUBLISHED}
      )`,
    })
    .from(states)
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(eq(states.state, 'published'), eq(countries.slug, country)))
    .orderBy(desc(states.sortWeight), asc(states.name));
}

export async function getStateBySlug(slug: string, country: string = INDIA) {
  const [row] = await db
    .select({
      id: states.id,
      slug: states.slug,
      name: states.name,
      regionLabel: states.regionLabel,
      blurb: states.blurb,
      bestSeason: states.bestSeason,
      countryName: countries.name,
      countrySlug: countries.slug,
    })
    .from(states)
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(eq(states.slug, slug), eq(states.state, 'published'), eq(countries.slug, country)))
    .limit(1);
  return row ?? null;
}

export interface CityCard {
  id: number;
  slug: string;
  name: string;
  stateSlug: string;
  countrySlug: string;
  regionLabel: string;
  blurb: string | null;
  counts: Record<Category, number>;
  image: ImageRef | null;
}

/** Per-category counts come from one grouped query, not N per card. */
async function countsByCity(cityIds: number[]): Promise<Map<number, Record<Category, number>>> {
  const empty = (): Record<Category, number> => ({ places: 0, food: 0, culture: 0, experiences: 0 });
  const out = new Map<number, Record<Category, number>>();
  if (cityIds.length === 0) return out;

  const rows = await db
    .select({
      cityId: entities.cityId,
      category: entities.category,
      n: sql<number>`COUNT(*)::int`,
    })
    .from(entities)
    .where(and(inArray(entities.cityId, cityIds), eq(entities.state, 'published')))
    .groupBy(entities.cityId, entities.category);

  for (const id of cityIds) out.set(id, empty());
  for (const r of rows) {
    if (r.cityId == null) continue;
    const bucket = out.get(r.cityId) ?? empty();
    if (r.category in bucket) bucket[r.category as Category] = r.n;
    out.set(r.cityId, bucket);
  }
  return out;
}

/** Hero images for a set of cities, in one query. */
async function cityHeroes(cityIds: number[]): Promise<Map<number, ImageRef>> {
  const out = new Map<number, ImageRef>();
  if (cityIds.length === 0) return out;

  const rows = await db
    .select({ cityId: entityImages.cityId, img: images, caption: entityImages.caption, alt: entityImages.altText })
    .from(entityImages)
    .innerJoin(images, eq(images.id, entityImages.imageId))
    .where(and(inArray(entityImages.cityId, cityIds), eq(entityImages.role, 'hero'), imageCleared))
    .orderBy(asc(entityImages.sortWeight));

  for (const r of rows) {
    if (r.cityId == null || out.has(r.cityId)) continue;
    out.set(r.cityId, toImageRef(r.img, { caption: r.caption, altText: r.alt }));
  }
  return out;
}

export async function getCities(opts: { stateId?: number; featuredOnly?: boolean; limit?: number; country?: string } = {}) {
  const where = [eq(cities.state, 'published'), eq(countries.slug, opts.country ?? INDIA)];
  if (opts.stateId) where.push(eq(cities.stateId, opts.stateId));
  if (opts.featuredOnly) where.push(eq(cities.featured, true));

  const rows = await db
    .select({
      id: cities.id,
      slug: cities.slug,
      name: cities.name,
      blurb: cities.blurb,
      stateSlug: states.slug,
      countrySlug: countries.slug,
      regionLabel: sql<string>`COALESCE(${states.regionLabel}, ${states.name})`,
    })
    .from(cities)
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(...where))
    .orderBy(desc(cities.sortWeight), asc(cities.name))
    .limit(opts.limit ?? 100);

  const ids = rows.map((r) => r.id);
  const [counts, heroes] = await Promise.all([countsByCity(ids), cityHeroes(ids)]);

  return rows.map<CityCard>((r) => ({
    ...r,
    counts: counts.get(r.id) ?? { places: 0, food: 0, culture: 0, experiences: 0 },
    image: heroes.get(r.id) ?? null,
  }));
}

export async function getCity(stateSlug: string, citySlug: string, country: string = INDIA) {
  const [row] = await db
    .select({
      id: cities.id,
      slug: cities.slug,
      name: cities.name,
      blurb: cities.blurb,
      intro: cities.intro,
      lat: cities.lat,
      lon: cities.lon,
      neighbourhoods: cities.neighbourhoods,
      bestMonths: cities.bestMonths,
      stateId: states.id,
      stateSlug: states.slug,
      stateName: states.name,
      regionLabel: sql<string>`COALESCE(${states.regionLabel}, ${states.name})`,
      updatedAt: cities.updatedAt,
      countrySlug: countries.slug,
      countryName: countries.name,
      timezone: cities.timezone,
      currencyCode: countries.currencyCode,
      currencyName: countries.currencyName,
    })
    .from(cities)
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(eq(cities.slug, citySlug), eq(states.slug, stateSlug), eq(cities.state, 'published'), eq(countries.slug, country)))
    .limit(1);

  if (!row) return null;

  const [counts, heroes] = await Promise.all([countsByCity([row.id]), cityHeroes([row.id])]);
  return {
    ...row,
    counts: counts.get(row.id) ?? { places: 0, food: 0, culture: 0, experiences: 0 },
    image: heroes.get(row.id) ?? null,
  };
}

/* ── entity cards ────────────────────────────────────────────────────────── */

/**
 * Cards for a listing. Facts are fetched for the whole page in one query and
 * stitched in memory — the N+1 version of this is the single easiest way to
 * make a category page slow, and a category page is the ad surface.
 */
export async function getEntityCards(opts: {
  cityId?: number;
  stateId?: number;
  category?: Category;
  themeId?: number;
  excludeId?: number;
  limit?: number;
  offset?: number;
  /** Only entries of this country (the related rail of a page stays in its country). */
  country?: string;
}): Promise<EntityCard[]> {
  const where = [eq(entities.state, 'published')];
  if (opts.country) where.push(eq(countries.slug, opts.country));
  if (opts.cityId) where.push(eq(entities.cityId, opts.cityId));
  if (opts.stateId) where.push(eq(entities.stateId, opts.stateId));
  if (opts.category) where.push(eq(entities.category, opts.category));
  if (opts.excludeId) where.push(ne(entities.id, opts.excludeId));

  const base = db
    .select({
      id: entities.id,
      name: entities.name,
      slug: entities.slug,
      category: entities.category,
      typeKey: entities.typeKey,
      typeLabel: entities.typeLabel,
      blurb: entities.blurb,
      lastVerifiedAt: entities.lastVerifiedAt,
      citySlug: cities.slug,
      cityName: cities.name,
      stateSlug: states.slug,
      countrySlug: countries.slug,
      sourceCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${entitySources} WHERE ${entitySources.entityId} = ${entities.id}
      )`,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .$dynamic();

  const rows = opts.themeId
    ? await base
        .innerJoin(entityThemes, eq(entityThemes.entityId, entities.id))
        .where(and(...where, eq(entityThemes.themeId, opts.themeId)))
        .orderBy(desc(entities.popularity), asc(entities.name))
        .limit(opts.limit ?? 24)
        .offset(opts.offset ?? 0)
    : await base
        .where(and(...where))
        .orderBy(desc(entities.popularity), asc(entities.name))
        .limit(opts.limit ?? 24)
        .offset(opts.offset ?? 0);

  const ids = rows.map((r) => r.id);
  const [factMap, imageMap] = await Promise.all([getFactsFor(ids), getCardImagesFor(ids)]);

  return rows.map<EntityCard>((r) => ({
    ...r,
    category: r.category as Category,
    facts: (factMap.get(r.id) ?? []).slice(0, 3),
    image: imageMap.get(r.id) ?? null,
  }));
}

/** One pin on a map. Published entities with coordinates only (rule 1). */
export interface MapPoint {
  id: number;
  name: string;
  slug: string;
  category: Category;
  typeLabel: string;
  citySlug: string;
  stateSlug: string;
  countrySlug: string;
  lat: number;
  lon: number;
}

export async function getMapPoints(opts: { cityId: number; limit?: number }): Promise<MapPoint[]> {
  const rows = await db
    .select({
      id: entities.id,
      name: entities.name,
      slug: entities.slug,
      category: entities.category,
      typeLabel: entities.typeLabel,
      citySlug: cities.slug,
      stateSlug: states.slug,
      countrySlug: countries.slug,
      lat: entities.lat,
      lon: entities.lon,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(
      and(
        eq(entities.state, 'published'),
        eq(entities.cityId, opts.cityId),
        isNotNull(entities.lat),
        isNotNull(entities.lon),
      ),
    )
    .orderBy(desc(entities.popularity), asc(entities.name))
    .limit(opts.limit ?? 200);
  return rows.map((r) => ({ ...r, category: r.category as Category, lat: r.lat!, lon: r.lon! }));
}

/** Live facts only. `gt(expiresAt, now())` is rule 2, in one place. */
export async function getFactsFor(entityIds: number[]): Promise<Map<number, FactRef[]>> {
  const out = new Map<number, FactRef[]>();
  if (entityIds.length === 0) return out;

  // Named columns, not select(): the build pre-renders against the live
  // database, so a public read that names a column the live schema does not
  // have yet (a pending migration) breaks the build.
  const rows = await db
    .select({
      id: facts.id, entityId: facts.entityId, type: facts.type, key: facts.key, value: facts.value,
      numericValue: facts.numericValue, ttlDays: facts.ttlDays, expiresAt: facts.expiresAt,
      verifiedAt: facts.verifiedAt, confidence: facts.confidence,
    })
    .from(facts)
    // Rule 2, plus roadmap §9.2: a low-confidence claim never renders.
    .where(and(inArray(facts.entityId, entityIds), gt(facts.expiresAt, sql`NOW()`), ne(facts.confidence, 'low')))
    .orderBy(asc(facts.sortWeight), asc(facts.id));

  for (const f of rows) {
    if (f.entityId == null) continue; // a car fact (Phase 6); inArray already excludes it
    const list = out.get(f.entityId) ?? [];
    list.push({
      id: f.id,
      type: f.type as FactTypeKey,
      key: f.key,
      value: f.value,
      numericValue: f.numericValue,
      ttlDays: f.ttlDays,
      expiresAt: f.expiresAt,
      verifiedAt: f.verifiedAt,
      confidence: f.confidence,
    });
    out.set(f.entityId, list);
  }
  return out;
}

async function getCardImagesFor(entityIds: number[]): Promise<Map<number, ImageRef>> {
  const out = new Map<number, ImageRef>();
  if (entityIds.length === 0) return out;

  const rows = await db
    .select({ entityId: entityImages.entityId, img: images, caption: entityImages.caption, alt: entityImages.altText, role: entityImages.role, w: entityImages.sortWeight })
    .from(entityImages)
    .innerJoin(images, eq(images.id, entityImages.imageId))
    .where(
      and(
        inArray(entityImages.entityId, entityIds),
        or(eq(entityImages.role, 'card'), eq(entityImages.role, 'hero')),
        imageCleared,
      ),
    )
    // A dedicated card crop wins over the hero when one exists.
    .orderBy(sql`CASE WHEN ${entityImages.role} = 'card' THEN 0 ELSE 1 END`, asc(entityImages.sortWeight));

  for (const r of rows) {
    if (r.entityId == null || out.has(r.entityId)) continue;
    out.set(r.entityId, toImageRef(r.img, { caption: r.caption, altText: r.alt }));
  }
  return out;
}

/* ── entity page ─────────────────────────────────────────────────────────── */

export async function getEntity(stateSlug: string, citySlug: string, category: Category, slug: string, country: string = INDIA) {
  const [row] = await db
    .select({
      e: entities,
      citySlug: cities.slug,
      cityName: cities.name,
      cityId: cities.id,
      stateSlug: states.slug,
      stateName: states.name,
      regionLabel: sql<string>`COALESCE(${states.regionLabel}, ${states.name})`,
      countrySlug: countries.slug,
      countryName: countries.name,
      countryIso2: countries.iso2,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(
      and(
        eq(entities.slug, slug),
        eq(entities.category, category),
        eq(cities.slug, citySlug),
        eq(states.slug, stateSlug),
        eq(countries.slug, country),
        eq(entities.state, 'published'),
      ),
    )
    .limit(1);

  if (!row) return null;
  const id = row.e.id;

  const [factList, blocks, faqList, srcList, gallery, hero, nearby, related] = await Promise.all([
    getFactsFor([id]).then((m) => m.get(id) ?? []),
    db.select().from(contentBlocks).where(eq(contentBlocks.entityId, id)).orderBy(asc(contentBlocks.sortWeight)),
    db.select().from(faqs).where(eq(faqs.entityId, id)).orderBy(asc(faqs.sortWeight)),
    db
      // Named columns for the same reason as getFactsFor.
      .select({
        s: {
          id: sources.id, title: sources.title, url: sources.url, publisher: sources.publisher, type: sources.type,
          license: sources.license, fetchedAt: sources.fetchedAt, lastVerifiedAt: sources.lastVerifiedAt,
        },
        w: entitySources.sortWeight,
      })
      .from(entitySources)
      .innerJoin(sources, eq(sources.id, entitySources.sourceId))
      .where(eq(entitySources.entityId, id))
      .orderBy(asc(entitySources.sortWeight)),
    db
      .select({ img: images, caption: entityImages.caption, alt: entityImages.altText })
      .from(entityImages)
      .innerJoin(images, eq(images.id, entityImages.imageId))
      .where(and(eq(entityImages.entityId, id), eq(entityImages.role, 'gallery'), imageCleared))
      .orderBy(asc(entityImages.sortWeight)),
    getCardImagesFor([id]).then((m) => m.get(id) ?? null),
    getNearby(id),
    getEntityCards({ category, excludeId: id, limit: 6, country: row.countrySlug }),
  ]);

  return {
    ...row.e,
    category: row.e.category as Category,
    citySlug: row.citySlug,
    cityName: row.cityName,
    cityId: row.cityId,
    stateSlug: row.stateSlug,
    stateName: row.stateName,
    regionLabel: row.regionLabel,
    countrySlug: row.countrySlug,
    countryName: row.countryName,
    countryIso2: row.countryIso2,
    facts: factList,
    blocks,
    faqs: faqList,
    sources: srcList.map((r) => r.s),
    gallery: gallery.map((g) => toImageRef(g.img, { caption: g.caption, altText: g.alt })),
    hero,
    nearby,
    related,
  };
}

export type EntityDetail = NonNullable<Awaited<ReturnType<typeof getEntity>>>;

async function getNearby(entityId: number) {
  return db
    .select({
      id: entities.id,
      name: entities.name,
      slug: entities.slug,
      category: entities.category,
      citySlug: cities.slug,
      stateSlug: states.slug,
      countrySlug: countries.slug,
      distanceM: entityRelations.distanceM,
    })
    .from(entityRelations)
    .innerJoin(entities, eq(entities.id, entityRelations.toId))
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(
      and(
        eq(entityRelations.fromId, entityId),
        eq(entityRelations.kind, 'nearby'),
        eq(entities.state, 'published'),
      ),
    )
    .orderBy(asc(entityRelations.distanceM))
    .limit(6);
}

/* ── themes ──────────────────────────────────────────────────────────────── */

export async function getThemes() {
  return db
    .select({
      id: themes.id,
      slug: themes.slug,
      name: themes.name,
      emoji: themes.emoji,
      blurb: themes.blurb,
      accent: themes.accent,
      n: sql<number>`(
        SELECT COUNT(*)::int FROM ${entityThemes}
        JOIN ${entities} ON ${entities.id} = ${entityThemes.entityId}
        WHERE ${entityThemes.themeId} = ${themes.id} AND ${entities.state} = ${PUBLISHED}
      )`,
    })
    .from(themes)
    .where(eq(themes.published, true))
    .orderBy(desc(themes.sortWeight), asc(themes.name));
}

export async function getTheme(slug: string) {
  const [row] = await db.select().from(themes).where(and(eq(themes.slug, slug), eq(themes.published, true))).limit(1);
  return row ?? null;
}

/* ── trust surfaces ──────────────────────────────────────────────────────── */

/** The header stat. Counts live facts only, so it can go down as well as up. */
export async function countVerifiedFacts(): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(facts)
    .innerJoin(entities, eq(entities.id, facts.entityId))
    .where(and(gt(facts.expiresAt, sql`NOW()`), ne(facts.confidence, 'low'), eq(entities.state, 'published')));
  return row?.n ?? 0;
}

/**
 * The "Recently re-verified" ribbon. Deliberately shows expiring and in-review
 * rows alongside verified ones — a wall of green would be less convincing, and
 * less true.
 */
export async function getRecentlyVerified(limit = 5) {
  const rows = await db
    .select({
      factId: facts.id,
      factType: facts.type,
      value: facts.value,
      verifiedAt: facts.verifiedAt,
      expiresAt: facts.expiresAt,
      entityId: entities.id,
      entityName: entities.name,
      entitySlug: entities.slug,
      category: entities.category,
      citySlug: cities.slug,
      cityName: cities.name,
      stateSlug: states.slug,
      countrySlug: countries.slug,
      note: facts.editorialNote,
    })
    .from(facts)
    .innerJoin(entities, eq(entities.id, facts.entityId))
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(eq(entities.state, 'published'), ne(facts.confidence, 'low')))
    .orderBy(desc(facts.verifiedAt))
    .limit(limit);

  // Thumbnails in one follow-up query rather than a join, so a fact whose
  // entity has no cleared image still appears in the list.
  const thumbs = await getCardImagesFor(rows.map((r) => r.entityId));

  return rows.map((r) => ({
    ...r,
    category: r.category as Category,
    label: FACT_TYPES[r.factType as FactTypeKey]?.label ?? r.factType,
    image: thumbs.get(r.entityId) ?? null,
  }));
}

/* ── sitemap feeds ───────────────────────────────────────────────────────── */

export async function getAllPublishedPaths() {
  const [cityRows, entityRows, themeRows, stateRows] = await Promise.all([
    db
      .select({ countrySlug: countries.slug, stateSlug: states.slug, citySlug: cities.slug, updatedAt: cities.updatedAt })
      .from(cities)
      .innerJoin(states, eq(states.id, cities.stateId))
      .innerJoin(countries, eq(countries.id, states.countryId))
      .where(eq(cities.state, 'published')),
    db
      .select({
        countrySlug: countries.slug,
        stateSlug: states.slug,
        citySlug: cities.slug,
        category: entities.category,
        slug: entities.slug,
        updatedAt: entities.updatedAt,
      })
      .from(entities)
      .innerJoin(cities, eq(cities.id, entities.cityId))
      .innerJoin(states, eq(states.id, cities.stateId))
      .innerJoin(countries, eq(countries.id, states.countryId))
      // A place is only listed under a live city (wave 0: approved places wait for their city).
      .where(and(eq(entities.state, 'published'), eq(cities.state, 'published'))),
    db.select({ slug: themes.slug }).from(themes).where(eq(themes.published, true)),
    db
      .select({ slug: states.slug, countrySlug: countries.slug })
      .from(states)
      .innerJoin(countries, eq(countries.id, states.countryId))
      .where(eq(states.state, 'published')),
  ]);
  return { cityRows, entityRows, themeRows, stateRows };
}

/**
 * The home hero.
 *
 * Rather than maintaining a separate "site hero" asset that has to be curated
 * by hand, take the cleared hero of the highest-popularity published entity.
 * It is already rights-cleared, already sized, and it changes on its own as
 * coverage grows.
 */
export async function getHomeHero(): Promise<ImageRef | null> {
  const rows = await db
    .select({ img: images, alt: entityImages.altText, caption: entityImages.caption })
    .from(entities)
    .innerJoin(entityImages, and(eq(entityImages.entityId, entities.id), eq(entityImages.role, 'hero')))
    .innerJoin(images, eq(images.id, entityImages.imageId))
    .where(and(eq(entities.state, 'published'), eq(entities.category, 'places'), imageCleared))
    .orderBy(desc(entities.popularity))
    .limit(1);

  const row = rows[0];
  return row ? toImageRef(row.img, { caption: row.caption, altText: row.alt }) : null;
}

/**
 * One representative cleared image per category, for the home tiles.
 *
 * Picks the most popular published entity in each category that has a
 * renderable hero, so the tiles illustrate themselves from live content
 * rather than from a hardcoded asset that would rot.
 */
export async function getCategoryTileImages(): Promise<Partial<Record<Category, ImageRef>>> {
  const rows = await db
    .select({ category: entities.category, img: images, alt: entityImages.altText, caption: entityImages.caption, pop: entities.popularity })
    .from(entities)
    .innerJoin(entityImages, and(eq(entityImages.entityId, entities.id), eq(entityImages.role, 'hero')))
    .innerJoin(images, eq(images.id, entityImages.imageId))
    .where(and(eq(entities.state, 'published'), imageCleared))
    .orderBy(desc(entities.popularity));

  const out: Partial<Record<Category, ImageRef>> = {};
  for (const r of rows) {
    const cat = r.category as Category;
    if (out[cat]) continue;
    out[cat] = toImageRef(r.img, { caption: r.caption, altText: r.alt });
  }
  return out;
}

/* ── world gazetteer (2.0 roadmap Phase 2) ─────────────────────────────────
   The one deliberate exception to rule 1. Places FactTrail does not cover yet
   are imported from GeoNames (scripts/import-geo.ts) as unpublished rows, and
   their "place card" pages render the GAZETTEER columns only: name, region,
   country, population, time zone, coordinates, capital, currency, languages.
   Never a blurb, intro, entity or image of an unpublished row — those stay
   behind rule 1 exactly as before. Each place-card read below requires the row
   NOT to be published, so a covered place can never render as a stub, and the
   pages carrying these reads are noindex and absent from the sitemap. */

export interface GeoPoint {
  name: string;
  /** What the map popup prints under the name: "Thailand", "Rajasthan, India". */
  sub: string;
  href: string;
  lat: number;
  lon: number;
  /** covered = a published guide; capital = a national capital; city = any other. */
  kind: 'covered' | 'capital' | 'city';
}

export interface CoveredCity {
  id: number;
  name: string;
  citySlug: string;
  regionSlug: string;
  regionLabel: string;
  countrySlug: string;
  lat: number;
  lon: number;
}

const GEO_TTL_MS = 10 * 60 * 1000;

/** Has at least one published region. Written with literal qualifiers on
 *  purpose: in a single-table select Drizzle renders ${countries.id} as a
 *  bare "id", which inside this subquery binds to states.id (hard rule 4). */
const coveredCountry = sql<boolean>`EXISTS (
  SELECT 1 FROM states ps WHERE ps.country_id = countries.id AND ps.state = 'published'
)`;
const geoCache = globalThis as unknown as {
  __ftCovered?: { at: number; rows: CoveredCity[] };
  __ftWorld?: { at: number; data: WorldOverview };
};

/** Published cities with coordinates: the "nearest covered" lists. */
export async function getCoveredCities(): Promise<CoveredCity[]> {
  const hit = geoCache.__ftCovered;
  if (hit && Date.now() - hit.at < GEO_TTL_MS) return hit.rows;
  const rows = await db
    .select({
      id: cities.id,
      name: cities.name,
      citySlug: cities.slug,
      regionSlug: states.slug,
      regionLabel: sql<string>`COALESCE(${states.regionLabel}, ${states.name})`,
      countrySlug: countries.slug,
      lat: cities.lat,
      lon: cities.lon,
    })
    .from(cities)
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(eq(cities.state, 'published'), eq(states.state, 'published'), isNotNull(cities.lat), isNotNull(cities.lon)))
    .orderBy(desc(cities.sortWeight), asc(cities.name));
  const out = rows.map((r) => ({ ...r, lat: r.lat!, lon: r.lon! }));
  geoCache.__ftCovered = { at: Date.now(), rows: out };
  return out;
}

/** Covered cities nearest to a point, with the distance in metres. */
export async function nearestCovered(lat: number | null, lon: number | null, limit = 3) {
  if (lat == null || lon == null) return [];
  const all = await getCoveredCities();
  return all
    .map((c) => ({ ...c, distanceM: distanceMetres({ lat, lon }, c) }))
    .sort((a, b) => a.distanceM - b.distanceM)
    .slice(0, limit);
}

export interface WorldCountry {
  id: number;
  slug: string;
  name: string;
  continent: string | null;
  capital: string | null;
  covered: boolean;
}

/**
 * Map points for /world, packed: ~930 objects with repeated keys, hrefs and
 * country names cost ~150 KB in the page; tuples cost a third of that. The
 * client rebuilds each href with routes.place (lib/routes is client-safe).
 *   c: [countrySlug, countryName][]
 *   p: [name, index into c, regionSlug, citySlug, lat, lon, kind]  kind 0 covered, 1 capital, 2 city
 */
export interface PackedPoints {
  c: [string, string][];
  p: [string, number, string, string, number, number, 0 | 1 | 2][];
}

export interface WorldOverview {
  countries: WorldCountry[];
  covered: CoveredCity[];
  packed: PackedPoints;
}

/**
 * /world: every country, the covered cities, and the map points — tier 1–2
 * cities only (capitals and cities above a million, ~930), never the 33k
 * tier-3 stubs. Held in memory for 10 minutes: it changes only on an import.
 */
export async function getWorldOverview(): Promise<WorldOverview> {
  const hit = geoCache.__ftWorld;
  if (hit && Date.now() - hit.at < GEO_TTL_MS) return hit.data;

  const [countryRows, cityRows, covered] = await Promise.all([
    db
      .select({
        id: countries.id,
        slug: countries.slug,
        name: countries.name,
        continent: countries.continent,
        capital: countries.capital,
        covered: coveredCountry,
      })
      .from(countries)
      .orderBy(asc(countries.name)),
    db
      .select({
        name: cities.name,
        citySlug: cities.slug,
        regionSlug: states.slug,
        countrySlug: countries.slug,
        countryName: countries.name,
        lat: cities.lat,
        lon: cities.lon,
        featureCode: cities.featureCode,
        published: sql<boolean>`${cities.state} = ${PUBLISHED}`,
      })
      .from(cities)
      .innerJoin(states, eq(states.id, cities.stateId))
      .innerJoin(countries, eq(countries.id, states.countryId))
      .where(and(or(sql`${cities.tier} <= 2`, eq(cities.state, 'published')), isNotNull(cities.lat), isNotNull(cities.lon)))
      .orderBy(desc(cities.population)),
    getCoveredCities(),
  ]);

  const packed: PackedPoints = { c: [], p: [] };
  const countryIndex = new Map<string, number>();
  for (const c of cityRows) {
    let ci = countryIndex.get(c.countrySlug);
    if (ci === undefined) {
      ci = packed.c.push([c.countrySlug, c.countryName]) - 1;
      countryIndex.set(c.countrySlug, ci);
    }
    packed.p.push([
      c.name, ci, c.regionSlug, c.citySlug,
      Math.round(c.lat! * 100) / 100, Math.round(c.lon! * 100) / 100,
      c.published ? 0 : c.featureCode === 'PPLC' ? 1 : 2,
    ]);
  }

  const data = { countries: countryRows, covered, packed };
  geoCache.__ftWorld = { at: Date.now(), data };
  return data;
}

/** Gazetteer columns of a city, shared by the three place-card reads. */
const stubCityCols = {
  id: cities.id,
  slug: cities.slug,
  name: cities.name,
  asciiName: cities.asciiName,
  lat: cities.lat,
  lon: cities.lon,
  population: cities.population,
  timezone: cities.timezone,
  featureCode: cities.featureCode,
  tier: cities.tier,
  geonamesId: cities.geonamesId,
  published: sql<boolean>`${cities.state} = ${PUBLISHED}`,
};

export type StubCityRow = {
  id: number; slug: string; name: string; asciiName: string | null; lat: number | null; lon: number | null;
  population: number | null; timezone: string | null; featureCode: string | null; tier: number | null;
  geonamesId: number | null; published: boolean;
};

const countryCols = {
  id: countries.id,
  slug: countries.slug,
  name: countries.name,
  iso2: countries.iso2,
  capital: countries.capital,
  currencyCode: countries.currencyCode,
  currencyName: countries.currencyName,
  languages: countries.languages,
  population: countries.population,
  areaKm2: countries.areaKm2,
  continent: countries.continent,
  callingCode: countries.callingCode,
  geonamesId: countries.geonamesId,
};

/** Largest cities of a region or a country, gazetteer columns only. */
async function stubCitiesIn(where: { stateId?: number; countryId?: number }, limit: number) {
  return db
    .select({ ...stubCityCols, regionSlug: states.slug, regionName: states.name })
    .from(cities)
    .innerJoin(states, eq(states.id, cities.stateId))
    .where(where.stateId ? eq(cities.stateId, where.stateId) : eq(states.countryId, where.countryId!))
    .orderBy(sql`${cities.population} DESC NULLS LAST`, asc(cities.name))
    .limit(limit);
}

/** The capital: the country's largest PPLC city, for its time zone and pin. */
async function capitalOf(countryId: number) {
  const [row] = await db
    .select({ ...stubCityCols, regionSlug: states.slug, regionName: states.name })
    .from(cities)
    .innerJoin(states, eq(states.id, cities.stateId))
    .where(and(eq(states.countryId, countryId), eq(cities.featureCode, 'PPLC')))
    .orderBy(sql`${cities.population} DESC NULLS LAST`)
    .limit(1);
  return row ?? null;
}

/**
 * /{country} outside India. A country with no published city is a place card;
 * one with published cities lists them too (`guides`). Either way the page is
 * indexable only when the §6 gate passes (lib/country-publish.ts): until then
 * it is noindex and out of the sitemap. India has its own page at /india.
 */
export async function getCountryStub(slug: string) {
  const [country] = await db
    .select({
      ...countryCols,
      covered: coveredCountry,
    })
    .from(countries)
    .where(eq(countries.slug, slug))
    .limit(1);
  if (!country || slug === INDIA) return null;

  const [regions, topCities, capital] = await Promise.all([
    db
      .select({
        slug: states.slug,
        name: states.name,
        // Literal outer qualifier: a single-table select renders ${states.id}
        // as a bare "id", which would bind to cities.id (CLAUDE.md hard rule 4).
        cityCount: sql<number>`(SELECT COUNT(*)::int FROM cities cc WHERE cc.state_id = states.id)`,
      })
      .from(states)
      .where(eq(states.countryId, country.id))
      .orderBy(asc(states.name)),
    stubCitiesIn({ countryId: country.id }, 24),
    capitalOf(country.id),
  ]);
  const near = await nearestCovered(capital?.lat ?? topCities[0]?.lat ?? null, capital?.lon ?? topCities[0]?.lon ?? null);
  const guides = country.covered ? await getCities({ country: slug, limit: 48 }) : [];
  const gate = countryGate({
    capital: country.capital, currencyCode: country.currencyCode, languages: country.languages,
    timezone: capital?.timezone ?? null, publishedCities: guides.length,
  });
  return {
    country, regions: regions.filter((r) => r.cityCount > 0), topCities, capital,
    near: near.filter((n) => n.countrySlug !== slug), guides, gate,
  };
}

/** Countries outside India whose page passes the §6 gate: the sitemap lists only these. */
export async function getIndexableCountries(): Promise<{ slug: string }[]> {
  const rows = await db
    .select({
      slug: countries.slug,
      capital: countries.capital,
      currencyCode: countries.currencyCode,
      languages: countries.languages,
      n: sql<number>`COUNT(${cities.id})::int`,
      tz: sql<string | null>`MAX(CASE WHEN ${cities.featureCode} = 'PPLC' THEN ${cities.timezone} END)`,
    })
    .from(countries)
    .innerJoin(states, eq(states.countryId, countries.id))
    .innerJoin(cities, and(eq(cities.stateId, states.id), eq(cities.state, 'published')))
    .where(ne(countries.slug, INDIA))
    .groupBy(countries.id);
  return rows
    .filter((r) => countryGate({ capital: r.capital, currencyCode: r.currencyCode, languages: r.languages, timezone: r.tz, publishedCities: r.n }).indexable)
    .map((r) => ({ slug: r.slug }));
}

/** /{country}/{region} for a region with no published content. */
export async function getRegionStub(countrySlug: string, regionSlug: string) {
  const [row] = await db
    .select({
      id: states.id,
      slug: states.slug,
      name: states.name,
      adminCode: states.adminCode,
      geonamesId: states.geonamesId,
      country: countryCols,
    })
    .from(states)
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(eq(countries.slug, countrySlug), eq(states.slug, regionSlug), ne(states.state, 'published')))
    .limit(1);
  if (!row) return null;
  const list = await stubCitiesIn({ stateId: row.id }, 60);
  const first = list[0];
  const near = await nearestCovered(first?.lat ?? null, first?.lon ?? null);
  const total = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(cities)
    .where(eq(cities.stateId, row.id))
    .then((r) => r[0]?.n ?? 0);
  return { region: row, cities: list, cityTotal: total, near };
}

/** /{country}/{region}/{city} for a city with no published content. */
export async function getCityStub(countrySlug: string, regionSlug: string, citySlug: string) {
  const [row] = await db
    .select({
      ...stubCityCols,
      regionId: states.id,
      regionSlug: states.slug,
      regionName: states.name,
      regionPublished: sql<boolean>`${states.state} = ${PUBLISHED}`,
      country: countryCols,
    })
    .from(cities)
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(
      and(
        eq(countries.slug, countrySlug),
        eq(states.slug, regionSlug),
        eq(cities.slug, citySlug),
        ne(cities.state, 'published'),
      ),
    )
    .limit(1);
  if (!row) return null;
  const [others, near, capital] = await Promise.all([
    stubCitiesIn({ stateId: row.regionId }, 9).then((r) => r.filter((c) => c.id !== row.id).slice(0, 8)),
    nearestCovered(row.lat, row.lon),
    row.featureCode === 'PPLC' ? Promise.resolve(null) : capitalOf(row.country.id),
  ]);
  return { city: row, others, near, capital };
}

/* ── Phase 5: the published corpus (Ask, Compare, Plan, MCP) ───────────────
   One snapshot of everything the public site may say: published cities in
   published regions, published entities under them, live facts only (rule 2
   and the §9.2 low-confidence rule), and the sources behind each fact. Held
   in memory for five minutes like the search gazetteer; the Phase 5 modules
   (lib/ask, lib/compare, lib/planner, lib/mcp) are pure functions over it.
   At launch scale this is ~30 entities; at a few thousand it is still a few MB.
   Every pure consumer re-checks expiry against its own clock (liveFacts). */

const CORPUS_TTL_MS = 5 * 60 * 1000;
const corpusCache = globalThis as unknown as { __ftCorpus?: import('@/lib/ask/types').Corpus };

export async function getPublishedCorpus(): Promise<import('@/lib/ask/types').Corpus> {
  const hit = corpusCache.__ftCorpus;
  if (hit && Date.now() - hit.builtAt < CORPUS_TTL_MS) return hit;

  const [cityRows, regionRows] = await Promise.all([
    db
      .select({
        id: cities.id, slug: cities.slug, name: cities.name, aliases: cities.aliases,
        neighbourhoods: cities.neighbourhoods, lat: cities.lat, lon: cities.lon,
        bestMonths: cities.bestMonths, blurb: cities.blurb,
        regionSlug: states.slug, regionName: states.name, bestSeason: states.bestSeason,
        regionPublished: sql<boolean>`${states.state} = ${PUBLISHED}`,
        countrySlug: countries.slug, countryName: countries.name,
      })
      .from(cities)
      .innerJoin(states, eq(states.id, cities.stateId))
      .innerJoin(countries, eq(countries.id, states.countryId))
      .where(eq(cities.state, 'published'))
      .orderBy(desc(cities.sortWeight), asc(cities.name)),
    db
      .select({ slug: states.slug, name: states.name, bestSeason: states.bestSeason, countrySlug: countries.slug })
      .from(states)
      .innerJoin(countries, eq(countries.id, states.countryId))
      .where(eq(states.state, 'published'))
      .orderBy(desc(states.sortWeight), asc(states.name)),
  ]);

  const cityIds = cityRows.map((c) => c.id);
  const entityRows = cityIds.length
    ? await db
        .select({
          id: entities.id, name: entities.name, slug: entities.slug, aliases: entities.aliases,
          category: entities.category, typeKey: entities.typeKey, typeLabel: entities.typeLabel,
          blurb: entities.blurb, lat: entities.lat, lon: entities.lon, popularity: entities.popularity,
          cityId: entities.cityId, lastVerifiedAt: entities.lastVerifiedAt,
        })
        .from(entities)
        .where(and(eq(entities.state, 'published'), inArray(entities.cityId, cityIds)))
        .orderBy(desc(entities.popularity), asc(entities.name))
    : [];

  const entityIds = entityRows.map((e) => e.id);
  const [factMap, entSrcRows] = await Promise.all([
    getFactsFor(entityIds),
    entityIds.length
      ? db
          .select({ entityId: entitySources.entityId, sourceId: entitySources.sourceId, w: entitySources.sortWeight })
          .from(entitySources)
          .where(inArray(entitySources.entityId, entityIds))
      : Promise.resolve([] as { entityId: number; sourceId: number; w: number }[]),
  ]);
  const factIds = [...factMap.values()].flat().map((f) => f.id);
  const factSrcRows = factIds.length
    ? await db
        .select({ factId: factSources.factId, sourceId: factSources.sourceId })
        .from(factSources)
        .where(inArray(factSources.factId, factIds))
    : [];

  const sourceIds = [...new Set([...entSrcRows.map((r) => r.sourceId), ...factSrcRows.map((r) => r.sourceId)])];
  const srcRows = sourceIds.length
    ? await db
        .select({ id: sources.id, title: sources.title, url: sources.url, publisher: sources.publisher, tier: sources.tier })
        .from(sources)
        .where(inArray(sources.id, sourceIds))
    : [];
  const srcById: Record<number, import('@/lib/ask/types').CSource> = {};
  for (const s of srcRows) srcById[s.id] = s;
  const byTier = (a: number, b: number) => (srcById[a]?.tier ?? 9) - (srcById[b]?.tier ?? 9);

  const entSrc = new Map<number, { sourceId: number; w: number }[]>();
  for (const r of entSrcRows) {
    const list = entSrc.get(r.entityId) ?? [];
    list.push(r);
    entSrc.set(r.entityId, list);
  }
  const factSrc = new Map<number, number[]>();
  for (const r of factSrcRows) factSrc.set(r.factId, [...(factSrc.get(r.factId) ?? []), r.sourceId]);

  const cityById = new Map(cityRows.map((c) => [c.id, c]));
  const corpus: import('@/lib/ask/types').Corpus = {
    cities: cityRows.map((c) => ({
      id: c.id, slug: c.slug, name: c.name, aliases: c.aliases, neighbourhoods: c.neighbourhoods,
      regionSlug: c.regionSlug, regionName: c.regionName, countrySlug: c.countrySlug, countryName: c.countryName,
      lat: c.lat, lon: c.lon, bestMonths: c.bestMonths, bestSeason: c.regionPublished ? c.bestSeason : null,
      blurb: c.blurb,
      path: routes.city(c.regionSlug, c.slug, c.countrySlug),
      regionPath: routes.state(c.regionSlug, c.countrySlug),
    })),
    regions: regionRows.map((r) => ({ ...r, path: routes.state(r.slug, r.countrySlug) })),
    entities: entityRows
      .filter((e) => e.cityId != null && cityById.has(e.cityId) && isCategory(e.category))
      .map((e) => {
        const city = cityById.get(e.cityId!)!;
        const own = (entSrc.get(e.id) ?? []).sort((a, b) => a.w - b.w).map((r) => r.sourceId).sort(byTier);
        return {
          id: e.id, name: e.name, slug: e.slug, aliases: e.aliases, category: e.category as Category,
          typeKey: e.typeKey, typeLabel: e.typeLabel, blurb: e.blurb, lat: e.lat, lon: e.lon,
          popularity: e.popularity, cityId: e.cityId!, lastVerifiedAt: e.lastVerifiedAt,
          path: routes.entity(city.regionSlug, city.slug, e.category as Category, e.slug, city.countrySlug),
          sourceIds: own,
          facts: (factMap.get(e.id) ?? []).map((f) => ({
            id: f.id, entityId: e.id, type: f.type, key: f.key, value: f.value, numericValue: f.numericValue,
            verifiedAt: f.verifiedAt, expiresAt: f.expiresAt,
            sourceIds: (factSrc.get(f.id) ?? own).slice().sort(byTier),
          })),
        };
      }),
    sources: srcById,
    builtAt: Date.now(),
  };
  corpusCache.__ftCorpus = corpus;
  return corpus;
}

/** Cards for given entity ids, in the order given (Ask answers, compare headers). */
export async function getEntityCardsByIds(ids: number[]): Promise<EntityCard[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({
      id: entities.id, name: entities.name, slug: entities.slug, category: entities.category,
      typeKey: entities.typeKey, typeLabel: entities.typeLabel, blurb: entities.blurb,
      lastVerifiedAt: entities.lastVerifiedAt, citySlug: cities.slug, cityName: cities.name,
      stateSlug: states.slug, countrySlug: countries.slug,
      sourceCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${entitySources} WHERE ${entitySources.entityId} = ${entities.id}
      )`,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(inArray(entities.id, ids), eq(entities.state, 'published'), eq(cities.state, 'published')));
  const [factMap, imageMap] = await Promise.all([getFactsFor(ids), getCardImagesFor(ids)]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids
    .map((id) => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .map((r) => ({
      ...r,
      category: r.category as Category,
      facts: (factMap.get(r.id) ?? []).slice(0, 3),
      image: imageMap.get(r.id) ?? null,
    }));
}

/** Hero images for cities (compare headers). */
export async function getCityHeroes(cityIds: number[]): Promise<Map<number, ImageRef>> {
  return cityHeroes(cityIds);
}

/* ───────────────────────── cars (Phase 6) ─────────────────────────
   The same rules: only `published` models; only live facts (not expired, not
   low); a draft spec (car_spec_candidates) is never read here at all, since
   only an editor's approval puts a spec into `facts`. Cached 5 min like the
   travel corpus. With no published model this returns an empty corpus, and
   every cars surface (pages, Ask, MCP) shows nothing. */

const carsCache = globalThis as unknown as { __ftCars?: import('@/lib/cars').CarCorpus };

/** After an editor approves a spec or publishes a model (/admin/cars). */
export function invalidateCarsCache(): void {
  carsCache.__ftCars = undefined;
}

export async function getPublishedCars(): Promise<import('@/lib/cars').CarCorpus> {
  const hit = carsCache.__ftCars;
  if (hit && Date.now() - hit.builtAt < CORPUS_TTL_MS) return hit;

  const modelRows = await db
    .select({
      id: carModels.id, slug: carModels.slug, name: carModels.name, aliases: carModels.aliases,
      bodyType: carModels.bodyType, wikidataId: carModels.wikidataId, officialUrl: carModels.officialUrl,
      brandSlug: carBrands.slug, brandName: carBrands.name,
    })
    .from(carModels)
    .innerJoin(carBrands, eq(carBrands.id, carModels.brandId))
    .where(eq(carModels.state, 'published'))
    .orderBy(asc(carBrands.name), asc(carModels.name));

  const ids = modelRows.map((m) => m.id);
  const factRows = ids.length
    ? await db
        .select({
          id: facts.id, modelId: facts.carModelId, variantId: facts.carVariantId, variantName: carVariants.name,
          type: facts.type, key: facts.key, value: facts.value, numericValue: facts.numericValue, unit: facts.unit,
          qualifier: facts.qualifier, verifiedAt: facts.verifiedAt, expiresAt: facts.expiresAt,
        })
        .from(facts)
        .leftJoin(carVariants, eq(carVariants.id, facts.carVariantId))
        .where(and(inArray(facts.carModelId, ids), gt(facts.expiresAt, sql`NOW()`), ne(facts.confidence, 'low')))
        .orderBy(asc(facts.sortWeight), asc(facts.id))
    : [];
  const factIds = factRows.map((f) => f.id);
  const srcRows = factIds.length
    ? await db
        .select({ factId: factSources.factId, title: sources.title, url: sources.url, publisher: sources.publisher, tier: sources.tier })
        .from(factSources)
        .innerJoin(sources, eq(sources.id, factSources.sourceId))
        .where(inArray(factSources.factId, factIds))
        .orderBy(asc(sources.tier))
    : [];
  const availRows = ids.length
    ? await db
        .select({
          modelId: carMarketAvailability.modelId, factId: carMarketAvailability.factId, priceMin: carMarketAvailability.priceMin,
          priceMax: carMarketAvailability.priceMax, currency: carMarketAvailability.currency,
          countrySlug: countries.slug, countryName: countries.name,
        })
        .from(carMarketAvailability)
        .innerJoin(countries, eq(countries.id, carMarketAvailability.countryId))
        .where(inArray(carMarketAvailability.modelId, ids))
    : [];

  const srcByFact = new Map<number, { title: string; url: string | null; publisher: string | null }[]>();
  for (const s of srcRows) srcByFact.set(s.factId, [...(srcByFact.get(s.factId) ?? []), { title: s.title, url: s.url, publisher: s.publisher }]);
  const liveFactIds = new Set(factIds);

  const corpus: import('@/lib/cars').CarCorpus = {
    models: modelRows.map((m) => ({
      id: m.id, slug: m.slug, name: m.name, aliases: m.aliases, brandSlug: m.brandSlug, brandName: m.brandName,
      bodyType: m.bodyType, wikidataId: m.wikidataId, officialUrl: m.officialUrl,
      path: routes.carModel(m.brandSlug, m.slug), key: carKey(m.brandSlug, m.slug),
      facts: factRows
        .filter((f) => f.modelId === m.id)
        .map((f) => ({
          id: f.id, modelId: m.id, variantId: f.variantId, variantName: f.variantName, type: f.type as import('@/lib/facts').CarFactTypeKey,
          key: f.key, value: f.value, numericValue: f.numericValue, unit: f.unit, qualifier: f.qualifier,
          verifiedAt: f.verifiedAt, expiresAt: f.expiresAt, sources: srcByFact.get(f.id) ?? [],
        })),
      // A price row shows only while its price fact is live.
      availability: availRows
        .filter((a) => a.modelId === m.id && a.factId != null && liveFactIds.has(a.factId))
        .map((a) => ({ countrySlug: a.countrySlug, countryName: a.countryName, priceMin: a.priceMin, priceMax: a.priceMax, currency: a.currency, factId: a.factId! })),
    })),
    builtAt: Date.now(),
  };
  carsCache.__ftCars = corpus;
  return corpus;
}

/* ── previews (owner 2026-12-18) ─────────────────────────────────────────── */

/** Draft states a preview may show: discovered or written, never archived. */
const PREVIEW_STATES = ['research', 'ai_draft', 'editor_review', 'approved'] as const;

export interface PreviewPlace {
  id: number;
  name: string;
  typeLabel: string;
  image: ImageRef;
  /** The entry's own URL: a noindex preview until it is published. */
  href: string;
}

export interface PreviewCity {
  id: number;
  name: string;
  slug: string;
  regionSlug: string;
  regionName: string;
  image: ImageRef | null;
  places: PreviewPlace[];
}

/**
 * True when a stored Commons photo is the one Wikidata names for the place.
 * A Commons keyword search can return the wrong building (Wat Arun came back
 * as a Carmelite monastery), so previews show only the place's own photo.
 */
export function isOwnImage(notes: string | null, imageFile: string | null | undefined): boolean {
  if (!notes || !imageFile) return false;
  const m = /File:([^\s]+)/.exec(notes);
  if (!m) return false;
  let file = m[1] ?? '';
  try { file = decodeURIComponent(file); } catch { /* keep raw */ }
  const norm = (x: string) => x.replace(/ /g, '_').normalize('NFC').toLowerCase();
  return norm(file) === norm(imageFile);
}

/** Each entity's own hero photo, keyed by entity id; others are left out. */
async function ownHeroImages(entityIds: number[]): Promise<Map<number, ImageRef>> {
  const out = new Map<number, ImageRef>();
  if (entityIds.length === 0) return out;
  const rows = await db
    .select({
      entityId: entityImages.entityId,
      imageFile: sql<string | null>`${entities.attrs}->'discovery'->>'imageFile'`,
      img: images,
      caption: entityImages.caption,
      alt: entityImages.altText,
    })
    .from(entityImages)
    .innerJoin(images, eq(images.id, entityImages.imageId))
    .innerJoin(entities, eq(entities.id, entityImages.entityId))
    .where(and(inArray(entityImages.entityId, entityIds), eq(entityImages.role, 'hero'), imageCleared))
    .orderBy(asc(entityImages.sortWeight));
  for (const r of rows) {
    if (r.entityId == null || out.has(r.entityId)) continue;
    if (!isOwnImage(r.img.notes, r.imageFile)) continue;
    out.set(r.entityId, toImageRef(r.img, { caption: r.caption, altText: r.alt }));
  }
  return out;
}

/**
 * Places FactTrail is still checking, for the place cards of a country or a
 * city outside India. Only the name, its Wikidata type and the place's own
 * cleared photo are shown; each links to its noindex preview page.
 */
async function previewPlacesFor(cityIds: number[], perCity: number, exclude?: number): Promise<Map<number, PreviewPlace[]>> {
  const out = new Map<number, PreviewPlace[]>();
  if (cityIds.length === 0) return out;
  const rows = await db
    .select({
      id: entities.id, cityId: entities.cityId, name: entities.name, typeLabel: entities.typeLabel,
      category: entities.category, slug: entities.slug,
      citySlug: cities.slug, regionSlug: states.slug, countrySlug: countries.slug,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(inArray(entities.cityId, cityIds), inArray(entities.state, [...PREVIEW_STATES]), ne(countries.slug, INDIA)))
    .orderBy(desc(entities.popularity), asc(entities.name));
  const imgs = await ownHeroImages(rows.map((r) => r.id));
  for (const r of rows) {
    const image = imgs.get(r.id);
    if (r.cityId == null || !image || r.id === exclude || !isCategory(r.category)) continue;
    const list = out.get(r.cityId) ?? [];
    if (list.length >= perCity) continue;
    list.push({
      id: r.id, name: r.name, typeLabel: r.typeLabel, image,
      href: routes.entity(r.regionSlug, r.citySlug, r.category, r.slug, r.countrySlug),
    });
    out.set(r.cityId, list);
  }
  return out;
}

/** The top cities of a country by how many places we are checking there. */
export async function getCountryPreview(countrySlug: string, maxCities = 3, perCity = 3): Promise<PreviewCity[]> {
  if (countrySlug === INDIA) return [];
  const rows = await db
    .select({
      id: cities.id,
      name: cities.name,
      slug: cities.slug,
      regionSlug: states.slug,
      regionName: states.name,
      n: sql<number>`COUNT(${entities.id})::int`,
    })
    .from(cities)
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .innerJoin(entities, eq(entities.cityId, cities.id))
    .where(and(eq(countries.slug, countrySlug), inArray(entities.state, [...PREVIEW_STATES])))
    .groupBy(cities.id, states.slug, states.name)
    .orderBy(desc(sql`COUNT(${entities.id})`), asc(cities.name))
    .limit(maxCities);
  const ids = rows.map((r) => r.id);
  const [places, heroes] = await Promise.all([previewPlacesFor(ids, perCity), cityHeroes(ids)]);
  return rows
    .map((r) => ({
      id: r.id, name: r.name, slug: r.slug, regionSlug: r.regionSlug, regionName: r.regionName,
      image: heroes.get(r.id) ?? null,
      places: places.get(r.id) ?? [],
    }))
    .filter((c) => c.places.length > 0);
}

/** Places we are checking in one city outside India. */
export async function getCityPreview(cityId: number, perCity = 6): Promise<PreviewPlace[]> {
  return (await previewPlacesFor([cityId], perCity)).get(cityId) ?? [];
}

/** One place we are still checking, for its noindex preview page (outside India). */
export async function getEntityPreview(countrySlug: string, regionSlug: string, citySlug: string, category: Category, slug: string) {
  if (countrySlug === INDIA) return null;
  const [row] = await db
    .select({
      id: entities.id, name: entities.name, typeLabel: entities.typeLabel, category: entities.category, slug: entities.slug,
      lat: entities.lat, lon: entities.lon, wikidataId: entities.wikidataId,
      enwiki: sql<string | null>`${entities.attrs}->'discovery'->>'enwiki'`,
      cityId: cities.id, cityName: cities.name, citySlug: cities.slug,
      regionName: states.name, regionSlug: states.slug,
      countryName: countries.name, countrySlug: countries.slug,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(
      eq(countries.slug, countrySlug), eq(states.slug, regionSlug), eq(cities.slug, citySlug),
      eq(entities.category, category), eq(entities.slug, slug), inArray(entities.state, [...PREVIEW_STATES]),
    ))
    .limit(1);
  if (!row) return null;
  const [imgs, others] = await Promise.all([
    ownHeroImages([row.id]),
    previewPlacesFor([row.cityId], 6, row.id),
  ]);
  return { ...row, image: imgs.get(row.id) ?? null, others: others.get(row.cityId) ?? [] };
}

/* ── preview helpers for the place cards and /world (agent C, 2026-12-18) ── */

/** Coordinates of places being checked, for the map on a country or city card. */
export async function getPreviewCoords(entityIds: number[]): Promise<Map<number, { lat: number; lon: number }>> {
  const out = new Map<number, { lat: number; lon: number }>();
  if (entityIds.length === 0) return out;
  const rows = await db
    .select({ id: entities.id, lat: entities.lat, lon: entities.lon })
    .from(entities)
    .where(and(inArray(entities.id, entityIds), inArray(entities.state, [...PREVIEW_STATES]), isNotNull(entities.lat), isNotNull(entities.lon)));
  for (const r of rows) if (r.lat != null && r.lon != null) out.set(r.id, { lat: r.lat, lon: r.lon });
  return out;
}

export interface PreviewCountry {
  slug: string;
  name: string;
  /** Places being checked there (any city). */
  places: number;
  /** Cities that have at least one. */
  cities: number;
  /** The first place's own photo, or null. */
  image: ImageRef | null;
  /** Names of the top cities, most places first. */
  topCities: string[];
}

const previewCountryCache = globalThis as unknown as { __ftPreviewCountries?: { at: number; rows: PreviewCountry[] } };

/** Countries outside India with places being checked: /world's "Being added" list. */
export async function getPreviewCountries(): Promise<PreviewCountry[]> {
  const hit = previewCountryCache.__ftPreviewCountries;
  if (hit && Date.now() - hit.at < GEO_TTL_MS) return hit.rows;
  const rows = await db
    .select({
      slug: countries.slug,
      name: countries.name,
      places: sql<number>`COUNT(${entities.id})::int`,
      cities: sql<number>`COUNT(DISTINCT ${cities.id})::int`,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(inArray(entities.state, [...PREVIEW_STATES]), ne(countries.slug, INDIA)))
    .groupBy(countries.id)
    .orderBy(desc(sql`COUNT(${entities.id})`), asc(countries.name))
    .limit(12);
  const out = await Promise.all(rows.map(async (r) => {
    const preview = await getCountryPreview(r.slug, 3, 1);
    return {
      ...r,
      image: preview[0]?.places[0]?.image ?? null,
      topCities: preview.map((c) => c.name),
    };
  }));
  previewCountryCache.__ftPreviewCountries = { at: Date.now(), rows: out };
  return out;
}
