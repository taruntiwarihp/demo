import {
  pgTable, pgEnum, serial, integer, text, varchar, boolean, timestamp,
  doublePrecision, jsonb, index, uniqueIndex, primaryKey, smallint, bigint, check,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

/* ───────────────────────── enums ─────────────────────────
   Editorial state is the spine of the whole CMS: nothing reaches the public
   site except `published`, and `needs_recheck` is produced by a job, never a
   human, so a stale page cannot quietly stay live. */

export const editorialState = pgEnum('editorial_state', [
  'draft', 'research', 'ai_draft', 'editor_review',
  'approved', 'published', 'needs_recheck', 'archived',
]);

export const categorySlug = pgEnum('category_slug', [
  'places', 'food', 'culture', 'experiences', 'shopping',
]);

/** Fact types carry their own TTL and colour treatment. Adding one here is the
 *  only place a new chip type may be introduced — see lib/facts.ts. */
export const factType = pgEnum('fact_type', [
  'price', 'opening_hours', 'duration', 'veg_status', 'signature',
  'crowd', 'transit', 'season', 'accessibility', 'contact',
  // Phase 6 (cars): specs of a car model or variant, never of an entity.
  'range_km', 'battery_kwh', 'charge_dc_kw', 'charge_ac_kw', 'power_kw', 'torque_nm',
  'seats', 'boot_l', 'safety_rating', 'warranty', 'price_range',
]);

export const confidence = pgEnum('confidence', ['high', 'medium', 'low']);

export const sourceType = pgEnum('source_type', [
  'government', 'tourism_board', 'unesco', 'asi', 'wikidata', 'wikimedia',
  'openstreetmap', 'openverse', 'press', 'official_site', 'first_hand', 'other',
  'geonames',
]);

export const imageProvider = pgEnum('image_provider', [
  'own', 'commissioned', 'pexels', 'unsplash', 'wikimedia', 'openverse', 'paid_stock',
]);

export const imageRole = pgEnum('image_role', ['hero', 'card', 'gallery', 'tile']);

export const userRole = pgEnum('user_role', ['researcher', 'writer', 'editor', 'admin']);

export const relationKind = pgEnum('relation_kind', ['nearby', 'related', 'pairs_with']);

/* ───────────────────────── geography ─────────────────────────
   Countries, regions (the `states` table: an Indian state, a Thai province, a
   German Land) and cities. Rows with FactTrail content are `published`; every
   other row comes from the GeoNames world gazetteer (scripts/import-geo.ts) and
   is a stub: searchable, rendered from its gazetteer columns only, never
   indexed and never in the sitemap. The gazetteer columns are written by the
   import alone; slugs, names and copy are never touched by it. */

export const countries = pgTable('countries', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  blurb: text('blurb'),
  heroImageId: integer('hero_image_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // ── GeoNames countryInfo.txt (CC BY 4.0) ──
  iso2: varchar('iso2', { length: 2 }).unique(),
  iso3: varchar('iso3', { length: 3 }),
  geonamesId: integer('geonames_id').unique(),
  capital: varchar('capital', { length: 128 }),
  currencyCode: varchar('currency_code', { length: 3 }),
  currencyName: varchar('currency_name', { length: 64 }),
  /** GeoNames language tags as published, e.g. "th,en". */
  languages: varchar('languages', { length: 200 }),
  population: bigint('population', { mode: 'number' }),
  areaKm2: doublePrecision('area_km2'),
  /** Two-letter continent code: AF AN AS EU NA OC SA. */
  continent: varchar('continent', { length: 2 }),
  callingCode: varchar('calling_code', { length: 32 }),
});

export const states = pgTable('states', {
  id: serial('id').primaryKey(),
  countryId: integer('country_id').notNull().references(() => countries.id, { onDelete: 'cascade' }),
  slug: varchar('slug', { length: 64 }).notNull(),
  name: varchar('name', { length: 128 }).notNull(),
  /** "Rajasthan" vs "Delhi NCT" — what the card prints under a city name. */
  regionLabel: varchar('region_label', { length: 128 }),
  blurb: text('blurb'),
  bestSeason: varchar('best_season', { length: 128 }),
  heroImageId: integer('hero_image_id'),
  state: editorialState('state').notNull().default('draft'),
  sortWeight: integer('sort_weight').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  // ── GeoNames admin1CodesASCII.txt ──
  geonamesId: integer('geonames_id').unique(),
  /** "IN.24" for Rajasthan. "SG._" marks the one region the import makes for a
   *  country's cities that GeoNames gives no first-level division. */
  adminCode: varchar('admin_code', { length: 24 }).unique(),
}, (t) => [uniqueIndex('states_country_slug_uq').on(t.countryId, t.slug)]);

export const cities = pgTable('cities', {
  id: serial('id').primaryKey(),
  stateId: integer('state_id').notNull().references(() => states.id, { onDelete: 'cascade' }),
  slug: varchar('slug', { length: 64 }).notNull(),
  name: varchar('name', { length: 128 }).notNull(),
  /** Aliases are the gazetteer stage: bombay to Mumbai, pink city to Jaipur. */
  aliases: jsonb('aliases').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  blurb: text('blurb'),
  intro: text('intro'),
  lat: doublePrecision('lat'),
  lon: doublePrecision('lon'),
  neighbourhoods: jsonb('neighbourhoods').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  bestMonths: jsonb('best_months').$type<number[]>().notNull().default(sql`'[]'::jsonb`),
  heroImageId: integer('hero_image_id'),
  wikidataId: varchar('wikidata_id', { length: 32 }),
  osmId: varchar('osm_id', { length: 32 }),
  state: editorialState('state').notNull().default('draft'),
  featured: boolean('featured').notNull().default(false),
  sortWeight: integer('sort_weight').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  // ── GeoNames cities15000 (CC BY 4.0) ──
  geonamesId: integer('geonames_id').unique(),
  asciiName: varchar('ascii_name', { length: 128 }),
  population: integer('population'),
  /** IANA zone, e.g. "Asia/Bangkok". */
  timezone: varchar('timezone', { length: 48 }),
  /** GeoNames feature code: PPLC = national capital, PPLA = regional seat. */
  featureCode: varchar('feature_code', { length: 10 }),
  /** Roadmap §13: 1 = capital or covered, 2 = notable, 3 = every other city. */
  tier: smallint('tier'),
}, (t) => [
  uniqueIndex('cities_state_slug_uq').on(t.stateId, t.slug),
  index('cities_state_idx').on(t.state),
  index('cities_tier_idx').on(t.tier),
]);

/* ───────────────────────── cars (roadmap §7, Phase 6: India EVs) ─────────────────────────
   Identity lives here (brand, model, variant; Wikidata ids, CC0). Every spec is
   a row in `facts` (car_model_id / car_variant_id set, entity_id null), so
   sources, verification dates and expiry work exactly as for travel facts.

   Drafts never touch `facts`: the night pipeline reads the manufacturer's own
   page into car_documents, the model extracts claims with a verbatim quote
   into car_spec_candidates, code verifies them, and only an editor's approval
   in /admin/cars copies one into `facts`. A model renders publicly only when
   it is `published` (lib/queries.ts getPublishedCars). */

export const carBrands = pgTable('car_brands', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  wikidataId: varchar('wikidata_id', { length: 32 }),
  state: editorialState('state').notNull().default('draft'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const carModels = pgTable('car_models', {
  id: serial('id').primaryKey(),
  brandId: integer('brand_id').notNull().references(() => carBrands.id, { onDelete: 'cascade' }),
  slug: varchar('slug', { length: 96 }).notNull(),
  name: varchar('name', { length: 160 }).notNull(),
  aliases: jsonb('aliases').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  wikidataId: varchar('wikidata_id', { length: 32 }),
  /** The manufacturer's own model page: the only place specs are read from. */
  officialUrl: text('official_url').notNull(),
  /** hatchback | sedan | suv | mpv | coupe | roadster — set by an editor, never guessed. */
  bodyType: varchar('body_type', { length: 24 }),
  powertrain: varchar('powertrain', { length: 8 }).notNull().default('ev'),
  /** Country the catalogue entry is for (India first). */
  marketCountryId: integer('market_country_id').references(() => countries.id, { onDelete: 'set null' }),
  state: editorialState('state').notNull().default('draft'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  lastCollectedAt: timestamp('last_collected_at', { withTimezone: true }),
  /** Why the last collect read nothing (blocked, robots.txt, JavaScript-only page). */
  lastCollectNote: text('last_collect_note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('car_models_brand_slug_uq').on(t.brandId, t.slug),
  index('car_models_state_idx').on(t.state),
]);

export const carVariants = pgTable('car_variants', {
  id: serial('id').primaryKey(),
  modelId: integer('model_id').notNull().references(() => carModels.id, { onDelete: 'cascade' }),
  slug: varchar('slug', { length: 96 }).notNull(),
  /** As the manufacturer names it: "Long Range 45 kWh". */
  name: varchar('name', { length: 160 }).notNull(),
  state: editorialState('state').notNull().default('draft'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('car_variants_model_slug_uq').on(t.modelId, t.slug)]);

/** Where a model (or one variant) is sold and its ex-showroom price range.
 *  The price itself is a `price_range` fact (30-day TTL): this row points at
 *  it, so an expired price disappears with its fact. */
export const carMarketAvailability = pgTable('car_market_availability', {
  id: serial('id').primaryKey(),
  modelId: integer('model_id').notNull().references(() => carModels.id, { onDelete: 'cascade' }),
  variantId: integer('variant_id').references(() => carVariants.id, { onDelete: 'cascade' }),
  countryId: integer('country_id').notNull().references(() => countries.id, { onDelete: 'cascade' }),
  priceMin: doublePrecision('price_min'),
  priceMax: doublePrecision('price_max'),
  currency: varchar('currency', { length: 3 }).notNull(),
  factId: integer('fact_id').references(() => facts.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('car_market_fact_uq').on(t.factId),
  index('car_market_model_idx').on(t.modelId, t.countryId),
]);

/** Text fetched from the manufacturer's own pages (or Bharat NCAP). */
export const carDocuments = pgTable('car_documents', {
  id: serial('id').primaryKey(),
  modelId: integer('model_id').notNull().references(() => carModels.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  title: varchar('title', { length: 256 }),
  publisher: varchar('publisher', { length: 192 }),
  /** 1 = Bharat NCAP (government), 2 = the manufacturer. */
  tier: smallint('tier').notNull().default(2),
  text: text('text').notNull(),
  contentHash: varchar('content_hash', { length: 64 }).notNull(),
  retrievedAt: timestamp('retrieved_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('car_documents_model_url_hash_uq').on(t.modelId, t.url, t.contentHash),
  index('car_documents_model_idx').on(t.modelId),
]);

/** One extracted spec claim with its verbatim quote. Never public: approval
 *  copies it into `facts` (fact_id) and only then can it render. */
export const carSpecCandidates = pgTable('car_spec_candidates', {
  id: serial('id').primaryKey(),
  modelId: integer('model_id').notNull().references(() => carModels.id, { onDelete: 'cascade' }),
  documentId: integer('document_id').notNull().references(() => carDocuments.id, { onDelete: 'cascade' }),
  /** As the document names it; empty = the whole model. */
  variantName: varchar('variant_name', { length: 160 }).notNull().default(''),
  /** A car fact type from lib/facts.ts (range_km … price_range). */
  type: varchar('type', { length: 32 }).notNull(),
  key: varchar('key', { length: 64 }).notNull(),
  value: text('value').notNull(),
  valueNorm: text('value_norm').notNull(),
  numericValue: doublePrecision('numeric_value'),
  unit: varchar('unit', { length: 24 }),
  /** Range test cycle (ARAI, MIDC, WLTP) or the safety programme and year. */
  qualifier: varchar('qualifier', { length: 64 }),
  quote: text('quote').notNull(),
  tier: smallint('tier').notNull(),
  /** extracted | verified | held | rejected | approved | dismissed */
  status: varchar('status', { length: 16 }).notNull().default('extracted'),
  reasons: jsonb('reasons').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  extractedBy: varchar('extracted_by', { length: 64 }).notNull(),
  factId: integer('fact_id').references(() => facts.id, { onDelete: 'set null' }),
  reviewedBy: integer('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewNote: text('review_note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('car_spec_candidates_uq').on(t.modelId, t.variantName, t.key, t.valueNorm, t.documentId),
  index('car_spec_candidates_model_idx').on(t.modelId, t.status),
]);

/* ───────────────────────── entities ─────────────────────────
   One table for places, dishes, festivals and experiences. They differ in
   `category` and in which facts they carry, not in shape — which is what lets
   one card component, one page template and one search index serve all of
   them. Category-specific fields live in `attrs`. */

export const entities = pgTable('entities', {
  id: serial('id').primaryKey(),
  cityId: integer('city_id').references(() => cities.id, { onDelete: 'set null' }),
  /** Dishes belong to a region more than a city; both may be set. */
  stateId: integer('state_id').references(() => states.id, { onDelete: 'set null' }),
  category: categorySlug('category').notNull(),
  slug: varchar('slug', { length: 96 }).notNull(),
  name: varchar('name', { length: 192 }).notNull(),
  aliases: jsonb('aliases').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  /** Free-text subtype: Fort, Street food, Cafe, Festival. Drives the badge on
   *  the card and the filter chips, so it is data and not an enum. */
  typeKey: varchar('type_key', { length: 48 }).notNull(),
  typeLabel: varchar('type_label', { length: 64 }).notNull(),
  blurb: text('blurb'),
  /** The GEO surface: 40-60 words, self-contained and quotable. */
  answer: text('answer'),
  address: text('address'),
  lat: doublePrecision('lat'),
  lon: doublePrecision('lon'),
  attrs: jsonb('attrs').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  wikidataId: varchar('wikidata_id', { length: 32 }),
  osmId: varchar('osm_id', { length: 32 }),
  unescoId: varchar('unesco_id', { length: 32 }),
  heroImageId: integer('hero_image_id'),
  state: editorialState('state').notNull().default('draft'),
  lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
  nextRecheckAt: timestamp('next_recheck_at', { withTimezone: true }),
  popularity: integer('popularity').notNull().default(0),
  seoTitle: varchar('seo_title', { length: 200 }),
  seoDescription: text('seo_description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('entities_city_cat_slug_uq').on(t.cityId, t.category, t.slug),
  index('entities_state_idx').on(t.state),
  index('entities_category_idx').on(t.category),
  index('entities_city_idx').on(t.cityId),
  index('entities_recheck_idx').on(t.nextRecheckAt),
]);

/* ───────────────────────── facts & provenance ─────────────────────────
   The architecture rule from the plan: facts and their evidence live apart
   from the prose, so copy can be rewritten without losing the evidence. */

export const facts = pgTable('facts', {
  id: serial('id').primaryKey(),
  /** The entry a travel fact belongs to. Null only for a car fact (Phase 6),
   *  which carries car_model_id instead (CHECK facts_owner_ck). */
  entityId: integer('entity_id').references(() => entities.id, { onDelete: 'cascade' }),
  carModelId: integer('car_model_id').references(() => carModels.id, { onDelete: 'cascade' }),
  carVariantId: integer('car_variant_id').references(() => carVariants.id, { onDelete: 'cascade' }),
  /** Car facts: the range test cycle (MIDC, ARAI, WLTP) or the safety programme and year. */
  qualifier: varchar('qualifier', { length: 64 }),
  type: factType('type').notNull(),
  /** Machine key, e.g. price_for_two. Unique per entity. */
  key: varchar('key', { length: 64 }).notNull(),
  /** Display string exactly as it appears in the chip: "450 for two". */
  value: text('value').notNull(),
  /** Parsed numeric form where one exists - drives the "Under 300" filter. */
  numericValue: doublePrecision('numeric_value'),
  unit: varchar('unit', { length: 24 }),
  ttlDays: integer('ttl_days').notNull(),
  confidence: confidence('confidence').notNull().default('medium'),
  verifiedAt: timestamp('verified_at', { withTimezone: true }).notNull().defaultNow(),
  /** Written on save, read on render: an expired chip stops rendering itself. */
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  editorialNote: text('editorial_note'),
  sortWeight: integer('sort_weight').notNull().default(0),
  /** Independent sources agreeing (roadmap §9.2). Set by the pipeline when it
   *  promotes a claim; null on hand-entered facts. */
  corroborationCount: integer('corroboration_count'),
}, (t) => [
  check('facts_owner_ck', sql`${t.entityId} IS NOT NULL OR ${t.carModelId} IS NOT NULL`),
  uniqueIndex('facts_car_key_uq').on(t.carModelId, sql`COALESCE(${t.carVariantId}, 0)`, t.key).where(sql`${t.carModelId} IS NOT NULL`),
  index('facts_car_model_idx').on(t.carModelId),
  uniqueIndex('facts_entity_key_uq').on(t.entityId, t.key),
  index('facts_expiry_idx').on(t.expiresAt),
  index('facts_entity_idx').on(t.entityId),
]);

export const sources = pgTable('sources', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 256 }).notNull(),
  url: text('url'),
  publisher: varchar('publisher', { length: 192 }),
  type: sourceType('type').notNull(),
  license: varchar('license', { length: 96 }),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
  contentHash: varchar('content_hash', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** Roadmap §9.1: 1 government/official authority … 6 other secondary.
   *  Backfilled from `type` by the migration; drives fact confidence. */
  tier: smallint('tier').notNull().default(6),
  /** ok | changed | gone — set by the re-check job. */
  status: varchar('status', { length: 12 }).notNull().default('ok'),
  lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
}, (t) => [index('sources_url_idx').on(t.url)]);

/** Claim-level citation. claimScope records what the source supports, so an
 *  editor reviewing a fact sees the exact sentence it came from. */
export const factSources = pgTable('fact_sources', {
  factId: integer('fact_id').notNull().references(() => facts.id, { onDelete: 'cascade' }),
  sourceId: integer('source_id').notNull().references(() => sources.id, { onDelete: 'cascade' }),
  claimScope: text('claim_scope'),
  /** The exact supporting text, as retrieved. */
  quote: text('quote'),
  retrievedAt: timestamp('retrieved_at', { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.factId, t.sourceId] })]);

export const entitySources = pgTable('entity_sources', {
  entityId: integer('entity_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
  sourceId: integer('source_id').notNull().references(() => sources.id, { onDelete: 'cascade' }),
  sortWeight: integer('sort_weight').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.entityId, t.sourceId] })]);

/* ───────────────────────── media ─────────────────────────
   No image renders without clearedAt. That is enforced in the query layer
   (lib/queries.ts), not by convention. */

export const images = pgTable('images', {
  id: serial('id').primaryKey(),
  provider: imageProvider('provider').notNull(),
  providerId: varchar('provider_id', { length: 128 }),
  /** The provider own URL. Unsplash requires we serve this, not a copy. */
  originalUrl: text('original_url').notNull(),
  /** Set only for assets we are permitted to re-host (own, Wikimedia, CC0). */
  localPath: text('local_path'),
  author: varchar('author', { length: 192 }),
  authorUrl: text('author_url'),
  license: varchar('license', { length: 96 }).notNull(),
  licenseUrl: text('license_url'),
  attributionText: text('attribution_text').notNull(),
  width: integer('width'),
  height: integer('height'),
  /** 0-1 focal point so one photo crops safely at every breakpoint. */
  focalX: doublePrecision('focal_x').notNull().default(0.5),
  focalY: doublePrecision('focal_y').notNull().default(0.5),
  blurhash: varchar('blurhash', { length: 64 }),
  dominantColor: varchar('dominant_color', { length: 9 }),
  /** Perceptual hash - dedupe, and "have we used this on another page?". */
  phash: varchar('phash', { length: 64 }),
  allowedUse: varchar('allowed_use', { length: 64 }).notNull().default('editorial'),
  /** The gate. Null means it never renders. */
  clearedAt: timestamp('cleared_at', { withTimezone: true }),
  clearedBy: integer('cleared_by'),
  acquiredAt: timestamp('acquired_at', { withTimezone: true }).notNull().defaultNow(),
  notes: text('notes'),
}, (t) => [
  index('images_phash_idx').on(t.phash),
  index('images_provider_idx').on(t.provider, t.providerId),
  index('images_cleared_idx').on(t.clearedAt),
]);

export const entityImages = pgTable('entity_images', {
  id: serial('id').primaryKey(),
  entityId: integer('entity_id').references(() => entities.id, { onDelete: 'cascade' }),
  cityId: integer('city_id').references(() => cities.id, { onDelete: 'cascade' }),
  stateId: integer('state_id').references(() => states.id, { onDelete: 'cascade' }),
  imageId: integer('image_id').notNull().references(() => images.id, { onDelete: 'cascade' }),
  role: imageRole('role').notNull().default('gallery'),
  caption: text('caption'),
  altText: text('alt_text'),
  sortWeight: integer('sort_weight').notNull().default(0),
}, (t) => [
  index('entity_images_entity_idx').on(t.entityId, t.role),
  index('entity_images_city_idx').on(t.cityId, t.role),
]);

/* ───────────────────────── prose ───────────────────────── */

export const contentBlocks = pgTable('content_blocks', {
  id: serial('id').primaryKey(),
  entityId: integer('entity_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
  heading: varchar('heading', { length: 192 }).notNull(),
  bodyMd: text('body_md').notNull(),
  /** Which facts this paragraph rests on. Rendered in admin preview only. */
  citedFactIds: jsonb('cited_fact_ids').$type<number[]>().notNull().default(sql`'[]'::jsonb`),
  sortWeight: integer('sort_weight').notNull().default(0),
});

export const faqs = pgTable('faqs', {
  id: serial('id').primaryKey(),
  entityId: integer('entity_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  sortWeight: integer('sort_weight').notNull().default(0),
});

/* ───────────────────────── graph ───────────────────────── */

export const entityRelations = pgTable('entity_relations', {
  fromId: integer('from_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
  toId: integer('to_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
  kind: relationKind('kind').notNull(),
  /** Metres, for nearby. Rendered as "700 m" / "2.1 km". */
  distanceM: integer('distance_m'),
  sortWeight: integer('sort_weight').notNull().default(0),
}, (t) => [primaryKey({ columns: [t.fromId, t.toId, t.kind] })]);

export const themes = pgTable('themes', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  emoji: varchar('emoji', { length: 8 }),
  blurb: text('blurb'),
  accent: categorySlug('accent').notNull().default('places'),
  sortWeight: integer('sort_weight').notNull().default(0),
  published: boolean('published').notNull().default(false),
});

export const entityThemes = pgTable('entity_themes', {
  entityId: integer('entity_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
  themeId: integer('theme_id').notNull().references(() => themes.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.entityId, t.themeId] })]);

/* ───────────────────────── search ─────────────────────────
   query_route is the canonical-URL guarantee: every phrasing of a query
   resolves to one URL, never a page per variant. */

export const queryRoutes = pgTable('query_routes', {
  id: serial('id').primaryKey(),
  /** Normalised query text - lowercased, punctuation stripped. */
  queryNorm: varchar('query_norm', { length: 256 }).notNull().unique(),
  destination: text('destination').notNull(),
  intent: jsonb('intent').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  hits: integer('hits').notNull().default(0),
  /** Which resolver stage first answered it - 1 gazetteer to 4 model. */
  promotedFromStage: smallint('promoted_from_stage'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const searchLog = pgTable('search_log', {
  id: serial('id').primaryKey(),
  q: text('q').notNull(),
  qNorm: varchar('q_norm', { length: 256 }).notNull(),
  stage: smallint('stage'),
  resolved: boolean('resolved').notNull().default(false),
  destination: text('destination'),
  latencyMs: integer('latency_ms'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('search_log_norm_idx').on(t.qNorm),
  index('search_log_created_idx').on(t.createdAt),
]);

/** World gazetteer search keys (roadmap §14, stage 1). One row per spelling a
 *  reader may type: the GeoNames name, its ASCII form, Latin-script alternate
 *  names ("Bombay", "Muenchen") and airport codes ("BKK"). `name_norm` is
 *  lib/format normaliseQuery() output, so accents are already folded and an
 *  equality lookup is enough. Rebuilt in full by scripts/import-geo.ts. */
export const geoNames = pgTable('geo_names', {
  id: serial('id').primaryKey(),
  /** 'country' | 'region' | 'city' — which table `place_id` points into. */
  placeType: varchar('place_type', { length: 8 }).notNull(),
  placeId: integer('place_id').notNull(),
  nameNorm: varchar('name_norm', { length: 200 }).notNull(),
  /** 0 = official name, 1 = alternate name, 2 = code (IATA). Lower wins. */
  nameKind: smallint('name_kind').notNull(),
  /** Population weighted by the owner's country order; higher wins a tie. */
  score: bigint('score', { mode: 'number' }).notNull().default(0),
}, (t) => [
  // varchar_pattern_ops serves both `=` and the `LIKE 'pre%'` of autocomplete.
  index('geo_names_norm_idx').on(t.nameNorm.op('varchar_pattern_ops')),
  index('geo_names_trgm_idx')
    .using('gin', t.nameNorm.op('gin_trgm_ops'))
    .where(sql`name_kind = 0`),
  index('geo_names_place_idx').on(t.placeType, t.placeId),
]);

/* ───────────────────────── source registry ─────────────────────────
   The ingestion pipeline may only read from rows in this table. A source with
   scrapeAllowed=false and no API is research-only, never automated. */

export const sourceRegistry = pgTable('source_registry', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 192 }).notNull(),
  url: text('url').notNull(),
  type: sourceType('type').notNull(),
  priority: varchar('priority', { length: 2 }).notNull().default('B'),
  hasApi: boolean('has_api').notNull().default(false),
  apiDocsUrl: text('api_docs_url'),
  scrapeAllowed: boolean('scrape_allowed').notNull().default(false),
  robotsCheckedAt: timestamp('robots_checked_at', { withTimezone: true }),
  license: varchar('license', { length: 96 }),
  attributionRequired: boolean('attribution_required').notNull().default(true),
  rateLimitNote: text('rate_limit_note'),
  notes: text('notes'),
  enabled: boolean('enabled').notNull().default(true),
  lastFetchAt: timestamp('last_fetch_at', { withTimezone: true }),
  lastFetchOk: boolean('last_fetch_ok'),
});

/* ───────────────────────── people & audit ───────────────────────── */

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: varchar('email', { length: 256 }).notNull().unique(),
  name: varchar('name', { length: 128 }).notNull(),
  /** scrypt, salt-prefixed. See lib/auth.ts. */
  passwordHash: text('password_hash').notNull(),
  role: userRole('role').notNull().default('researcher'),
  active: boolean('active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable('audit_log', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  action: varchar('action', { length: 64 }).notNull(),
  targetTable: varchar('target_table', { length: 64 }),
  targetId: integer('target_id'),
  before: jsonb('before'),
  after: jsonb('after'),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('audit_created_idx').on(t.createdAt)]);

/* ───────────────────────── reader error reports ─────────────────────────
   "Report an error" on public pages (2.0 roadmap Phase 1). No account and no
   raw IP: `ipHash` is a salted hash, kept only to rate-limit abuse. Each row is
   an editor task; nothing here changes a page by itself. */

export const errorReports = pgTable('error_reports', {
  id: serial('id').primaryKey(),
  entityId: integer('entity_id').references(() => entities.id, { onDelete: 'set null' }),
  pagePath: varchar('page_path', { length: 512 }).notNull(),
  message: text('message').notNull(),
  contact: varchar('contact', { length: 200 }),
  status: varchar('status', { length: 16 }).notNull().default('new'), // new | fixed | rejected
  ipHash: varchar('ip_hash', { length: 64 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
}, (t) => [
  index('error_reports_status_idx').on(t.status, t.createdAt),
  index('error_reports_ip_idx').on(t.ipHash, t.createdAt),
]);

/* ───────────────────────── Ask FactTrail log (Phase 5) ─────────────────────────
   One row per answered question: what was asked, how the rule parser read it,
   which facts the answer used and how long it took. No IP, no cookie, no user
   id: nothing here identifies a person. Smoke requests (cookie ft_smoke=1) are
   not logged. `source` is page | panel | mcp. */

export const askLog = pgTable('ask_log', {
  id: serial('id').primaryKey(),
  question: varchar('question', { length: 300 }).notNull(),
  qNorm: varchar('q_norm', { length: 300 }).notNull(),
  kind: varchar('kind', { length: 24 }).notNull(),
  intent: jsonb('intent').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  factIds: jsonb('fact_ids').$type<number[]>().notNull().default(sql`'[]'::jsonb`),
  coverage: boolean('coverage').notNull().default(false),
  latencyMs: integer('latency_ms'),
  source: varchar('source', { length: 12 }).notNull().default('page'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('ask_log_created_idx').on(t.createdAt), index('ask_log_kind_idx').on(t.kind, t.createdAt)]);

/* ───────────────────────── content pipeline ───────────────────────── */

export * from './schema-pipeline';

/* ───────────────────────── relations ───────────────────────── */

export const statesRelations = relations(states, ({ one, many }) => ({
  country: one(countries, { fields: [states.countryId], references: [countries.id] }),
  cities: many(cities),
}));

export const citiesRelations = relations(cities, ({ one, many }) => ({
  state: one(states, { fields: [cities.stateId], references: [states.id] }),
  entities: many(entities),
}));

export const entitiesRelations = relations(entities, ({ one, many }) => ({
  city: one(cities, { fields: [entities.cityId], references: [cities.id] }),
  facts: many(facts),
  blocks: many(contentBlocks),
  faqs: many(faqs),
}));

export const factsRelations = relations(facts, ({ one, many }) => ({
  entity: one(entities, { fields: [facts.entityId], references: [entities.id] }),
  citations: many(factSources),
}));
