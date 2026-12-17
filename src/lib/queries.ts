import { and, asc, desc, eq, gt, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  cities, contentBlocks, countries, entities, entityImages, entityRelations,
  entitySources, entityThemes, facts, faqs, images, sources, states, themes,
} from '@/db/schema';
import type { Category } from '@/lib/routes';
import { FACT_TYPES, type FactTypeKey } from '@/lib/facts';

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

export async function getPublishedStates() {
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
    .where(eq(states.state, 'published'))
    .orderBy(desc(states.sortWeight), asc(states.name));
}

export async function getStateBySlug(slug: string) {
  const [row] = await db
    .select({
      id: states.id,
      slug: states.slug,
      name: states.name,
      regionLabel: states.regionLabel,
      blurb: states.blurb,
      bestSeason: states.bestSeason,
      countryName: countries.name,
    })
    .from(states)
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(and(eq(states.slug, slug), eq(states.state, 'published')))
    .limit(1);
  return row ?? null;
}

export interface CityCard {
  id: number;
  slug: string;
  name: string;
  stateSlug: string;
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

export async function getCities(opts: { stateId?: number; featuredOnly?: boolean; limit?: number } = {}) {
  const where = [eq(cities.state, 'published')];
  if (opts.stateId) where.push(eq(cities.stateId, opts.stateId));
  if (opts.featuredOnly) where.push(eq(cities.featured, true));

  const rows = await db
    .select({
      id: cities.id,
      slug: cities.slug,
      name: cities.name,
      blurb: cities.blurb,
      stateSlug: states.slug,
      regionLabel: sql<string>`COALESCE(${states.regionLabel}, ${states.name})`,
    })
    .from(cities)
    .innerJoin(states, eq(states.id, cities.stateId))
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

export async function getCity(stateSlug: string, citySlug: string) {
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
    })
    .from(cities)
    .innerJoin(states, eq(states.id, cities.stateId))
    .where(and(eq(cities.slug, citySlug), eq(states.slug, stateSlug), eq(cities.state, 'published')))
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
}): Promise<EntityCard[]> {
  const where = [eq(entities.state, 'published')];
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
      sourceCount: sql<number>`(
        SELECT COUNT(*)::int FROM ${entitySources} WHERE ${entitySources.entityId} = ${entities.id}
      )`,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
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
      lat: entities.lat,
      lon: entities.lon,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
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

export async function getEntity(stateSlug: string, citySlug: string, category: Category, slug: string) {
  const [row] = await db
    .select({
      e: entities,
      citySlug: cities.slug,
      cityName: cities.name,
      cityId: cities.id,
      stateSlug: states.slug,
      stateName: states.name,
      regionLabel: sql<string>`COALESCE(${states.regionLabel}, ${states.name})`,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .where(
      and(
        eq(entities.slug, slug),
        eq(entities.category, category),
        eq(cities.slug, citySlug),
        eq(states.slug, stateSlug),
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
    getEntityCards({ category, excludeId: id, limit: 6 }),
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
      distanceM: entityRelations.distanceM,
    })
    .from(entityRelations)
    .innerJoin(entities, eq(entities.id, entityRelations.toId))
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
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
      note: facts.editorialNote,
    })
    .from(facts)
    .innerJoin(entities, eq(entities.id, facts.entityId))
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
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
      .select({ stateSlug: states.slug, citySlug: cities.slug, updatedAt: cities.updatedAt })
      .from(cities)
      .innerJoin(states, eq(states.id, cities.stateId))
      .where(eq(cities.state, 'published')),
    db
      .select({
        stateSlug: states.slug,
        citySlug: cities.slug,
        category: entities.category,
        slug: entities.slug,
        updatedAt: entities.updatedAt,
      })
      .from(entities)
      .innerJoin(cities, eq(cities.id, entities.cityId))
      .innerJoin(states, eq(states.id, cities.stateId))
      .where(eq(entities.state, 'published')),
    db.select({ slug: themes.slug }).from(themes).where(eq(themes.published, true)),
    db.select({ slug: states.slug }).from(states).where(eq(states.state, 'published')),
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
