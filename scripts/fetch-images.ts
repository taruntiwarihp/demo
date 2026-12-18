import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, pool } from '../src/db';
import { cities, countries, entities, entityImages, images, states } from '../src/db/schema';
import { searchImages, storeImage, attachImage, availableProviders } from '../src/lib/images/acquire';
import { wikimediaFile } from '../src/lib/images/providers/wikimedia';

/**
 * Populate hero and gallery imagery for everything that has none.
 *
 * Usage:
 *   npm run images:fetch                 # everything missing
 *   npm run images:fetch -- --city jaipur
 *   npm run images:fetch -- --gallery    # also fill galleries, not just heroes
 *   npm run images:fetch -- --dry
 *   npm run images:fetch -- --wave0      wave 0 (Phase 4): the target cities in data/india-wave0.json
 *                                        and their draft places too; a place's own Wikidata image
 *                                        (P18) is tried before a search
 *   npm run images:fetch -- --wave1      wave 1: the UAE, Thailand, Singapore and Vietnam cities in
 *                                        data/wave1.json, the same way (searches name the country)
 *
 * Dry-run by default is deliberate for anything that writes; here the default
 * is live because the job only ever *adds* assets and never replaces a cleared
 * one — but --dry is available to see what it would pick.
 *
 * Auto-clearing is limited to Wikimedia and Pexels, whose licences the adapter
 * verifies programmatically. Unsplash and Openverse assets are stored unclear
 * and wait for an editor, which means they will not render until someone has
 * actually looked at them.
 */

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const DRY = flag('dry');
const DO_GALLERY = flag('gallery');
const ONLY_CITY = value('city');
const LIMIT = Number(value('limit') ?? '0') || Infinity;
const WAVE1 = flag('wave1');
/** Either wave: the target cities of the file and their draft places. */
const WAVE0 = flag('wave0') || WAVE1;
/** Unpublished entries that may get a hero in wave 0 (G6 needs one before an editor sees the page). */
const WAVE0_STATES = ['published', 'research', 'draft', 'ai_draft', 'editor_review', 'approved'] as const;
const WAVE0_GEONAMES: number[] = WAVE0
  ? (JSON.parse(readFileSync(path.join(process.cwd(), 'data', WAVE1 ? 'wave1.json' : 'india-wave0.json'), 'utf8')) as { cities: { geonamesId: number }[] })
      .cities.map((c) => c.geonamesId)
  : [];

/** Rate-limit guard. Pexels allows 200/hour; this keeps us far under. */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Rewrite stored Wikimedia originals to CDN thumbnails.
 *
 * Commons originals are routinely 5,000px / 15MB. The thumbnail path is
 * deterministic:
 *   /commons/5/51/Name.jpg  ->  /commons/thumb/5/51/Name.jpg/2400px-Name.jpg
 * so existing rows can be corrected without re-running a search, which would
 * risk picking a different photograph.
 */
async function rethumb() {
  const rows = await db.select().from(images).where(eq(images.provider, 'wikimedia'));
  let fixed = 0;

  for (const img of rows) {
    // Strip the tracking query first. Commons appends utm parameters to the
    // URLs it returns, and carrying them into the path segment produces a
    // URL that looks plausible and 400s.
    let path = img.originalUrl.split('?')[0] ?? '';

    // Work in path segments rather than one big pattern. A stored URL may be
    // an original, a correct thumb, or a previous bad rewrite, and all three
    // reduce to the same three parts: hash digit, hash pair, filename.
    const BASE = 'https://upload.wikimedia.org/wikipedia/commons';
    if (!path.startsWith(`${BASE}/`)) continue;

    let rest = path.slice(BASE.length + 1);
    if (rest.startsWith('thumb/')) rest = rest.slice('thumb/'.length);

    const [d1, d2, file] = rest.split('/');
    if (!d1 || !d2 || !file) continue;
    if (!/^[0-9a-f]$/.test(d1) || !/^[0-9a-f]{2}$/.test(d2)) continue;

    const thumb = `${BASE}/thumb/${d1}/${d2}/${file}/1920px-${file}`;
    if (thumb === img.originalUrl) continue;

    if (DRY) {
      console.log(`[images] would rethumb ${img.id}: ${thumb}`);
    } else {
      await db.update(images).set({ originalUrl: thumb }).where(eq(images.id, img.id));
    }
    fixed += 1;
  }

  console.log(`[images] rethumbed ${fixed} Wikimedia assets`);
}

async function main() {
  console.log('[images] providers:', availableProviders().map((p) => `${p.name}${p.configured ? '' : ' (no key)'}`).join(', '));
  if (DRY) console.log('[images] DRY RUN — nothing will be written');

  if (flag('rethumb')) {
    await rethumb();
    await pool.end();
    return;
  }

  /* ── city heroes ───────────────────────────────────────────────────── */
  // "Lacking a CLEARED hero" — not "lacking a hero row". An uncleared hero
  // cannot render, so a row that exists but is blocked leaves the page looking
  // exactly as broken as no row at all, and must be retried.
  const cityRows = await db
    .select({ id: cities.id, name: cities.name, slug: cities.slug, stateName: states.name, countryName: countries.name })
    .from(cities)
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(
      and(
        WAVE0 ? inArray(cities.geonamesId, WAVE0_GEONAMES) : eq(cities.state, 'published'),
        sql`NOT EXISTS (
          SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
          WHERE ei.city_id = ${cities.id} AND ei.role = 'hero' AND i.cleared_at IS NOT NULL
        )`,
        ONLY_CITY ? eq(cities.slug, ONLY_CITY) : sql`TRUE`,
      ),
    );

  console.log(`[images] cities without a renderable hero: ${cityRows.length}`);

  let done = 0;
  for (const city of cityRows) {
    if (done >= LIMIT) break;
    // City name plus state disambiguates: "Panaji" alone is thin, and
    // "Jodhpur India" avoids the American town of the same name.
    // Wave 1: the country is named instead of India (and a city-state is not named twice).
    const land = city.countryName;
    const region = city.stateName === city.name ? '' : ` ${city.stateName}`;
    const queries = [
      `${city.name}${land === 'India' ? ` ${city.stateName}` : region} ${land} cityscape`,
      `${city.name} ${land} city`,
      `${city.name} ${city.stateName}`,
    ];
    // One bad record (an odd credit line, a provider hiccup) must not end the whole run.
    try {
      await acquireFor(queries, { cityId: city.id, label: `city:${city.slug}`, alt: `${city.name}, ${city.stateName}` });
    } catch (err) {
      console.warn(`[images] city:${city.slug}: failed (${(err as Error).message.slice(0, 200)})`);
    }
    done += 1;
    await sleep(1200);
  }

  /* ── entity heroes ─────────────────────────────────────────────────── */
  const entityRows = await db
    .select({
      id: entities.id,
      name: entities.name,
      slug: entities.slug,
      typeLabel: entities.typeLabel,
      category: entities.category,
      cityName: cities.name,
      citySlug: cities.slug,
      countryName: countries.name,
      hasHero: sql<boolean>`EXISTS (
        SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
        WHERE ei.entity_id = ${entities.id} AND ei.role = 'hero' AND i.cleared_at IS NOT NULL
      )`,
      // The signature dish is already a verified fact; reuse it rather than
      // inventing a second source of "what does this place look like".
      imageFile: sql<string | null>`(${entities.attrs}->'discovery'->>'imageFile')`,
      signature: sql<string | null>`(
        SELECT f.value FROM facts f
        WHERE f.entity_id = ${entities.id} AND f.type = 'signature'
        ORDER BY f.sort_weight LIMIT 1
      )`,
    })
    .from(entities)
    .innerJoin(cities, eq(cities.id, entities.cityId))
    .innerJoin(states, eq(states.id, cities.stateId))
    .innerJoin(countries, eq(countries.id, states.countryId))
    .where(
      and(
        WAVE0
          ? and(inArray(entities.state, [...WAVE0_STATES]), inArray(cities.geonamesId, WAVE0_GEONAMES))
          : eq(entities.state, 'published'),
        // Needs a hero, or — when filling galleries — has fewer than three
        // renderable gallery frames. Without the second clause a --gallery run
        // does nothing once every hero is in place.
        DO_GALLERY
          ? sql`(
              NOT EXISTS (
                SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
                WHERE ei.entity_id = ${entities.id} AND ei.role = 'hero' AND i.cleared_at IS NOT NULL
              )
              OR (
                SELECT COUNT(*) FROM entity_images ei JOIN images i ON i.id = ei.image_id
                WHERE ei.entity_id = ${entities.id} AND ei.role = 'gallery' AND i.cleared_at IS NOT NULL
              ) < 3
            )`
          : sql`NOT EXISTS (
              SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
              WHERE ei.entity_id = ${entities.id} AND ei.role = 'hero' AND i.cleared_at IS NOT NULL
            )`,
        ONLY_CITY ? eq(cities.slug, ONLY_CITY) : sql`TRUE`,
      ),
    )
    .orderBy(sql`${entities.popularity} DESC`);

  console.log(`[images] entities without a renderable hero: ${entityRows.length}`);

  done = 0;
  for (const e of entityRows) {
    if (done >= LIMIT) break;

    // A named monument searches better by its own name; a dish or a generic
    // type needs the city to avoid landing on the wrong continent.
    const india = e.countryName === 'India';
    const primary =
      e.category === 'food' && e.typeLabel === 'Dish'
        ? `${e.name} ${india ? 'Indian' : e.countryName} food`
        : `${e.name} ${e.cityName}`;

    const queries = [primary];
    // Fall back to the signature dish, then to the category in that city.
    if (e.signature) queries.push(`${e.signature} ${india ? 'Indian' : e.countryName} food`);
    if (e.category === 'food') queries.push(`${e.cityName} street food ${e.countryName}`);
    else queries.push(`${e.typeLabel} ${e.cityName} ${e.countryName}`);

    try {
      await acquireFor(queries, {
        entityId: e.id,
        label: `${e.citySlug}/${e.slug}`,
        alt: `${e.name}, ${e.cityName}`,
        gallery: DO_GALLERY,
        hasHero: e.hasHero,
        ownFile: e.imageFile,
      });
    } catch (err) {
      console.warn(`[images] ${e.citySlug}/${e.slug}: failed (${(err as Error).message.slice(0, 200)})`);
    }
    done += 1;
    await sleep(1200);
  }

  await pool.end();
  console.log('[images] done');
}

async function acquireFor(
  queries: string | string[],
  opts: { entityId?: number; cityId?: number; label: string; alt: string; gallery?: boolean; hasHero?: boolean; ownFile?: string | null },
) {
  // The place's own image on Wikidata (P18) is the right photograph by definition;
  // it still passes the Commons licence gate and the width floor.
  if (opts.ownFile && !opts.hasHero && !opts.gallery) {
    try {
      const own = await wikimediaFile(opts.ownFile);
      if (own) {
        if (DRY) { console.log(`[images] ${opts.label}: would use its Wikidata image ${own.providerId} — ${own.license}`); return; }
        const imageId = await storeImage(own, { autoClear: true });
        await attachImage({ imageId, entityId: opts.entityId, cityId: opts.cityId, role: 'hero', altText: opts.alt });
        console.log(`[images] ${opts.label}: hero ← its Wikidata image (${own.license})`);
        return;
      }
      console.log(`[images] ${opts.label}: its Wikidata image is unusable (licence or size); searching`);
    } catch (err) {
      console.log(`[images] ${opts.label}: Wikidata image lookup failed (${(err as Error).message}); searching`);
    }
  }
  // Try each query in turn. A small restaurant usually has no photograph filed
  // under its own name, but its signature dish does — and a plate of mirchi
  // vada is a far better illustration of Shahi Samosa than a placeholder.
  const attempts = Array.isArray(queries) ? queries : [queries];
  let candidates: Awaited<ReturnType<typeof searchImages>>['candidates'] = [];
  let errors: string[] = [];
  let usedQuery = attempts[0] ?? '';

  for (const q of attempts) {
    const result = await searchImages(q, { limit: opts.gallery ? 6 : 2 });
    errors = result.errors;
    if (result.candidates.length > 0) {
      candidates = result.candidates;
      usedQuery = q;
      break;
    }
    if (attempts.length > 1) await sleep(800);
  }

  if (candidates.length === 0) {
    console.log(`[images] ${opts.label}: no usable candidate (tried ${attempts.length})${errors.length ? ` (${errors.length} provider errors)` : ''}`);
    return;
  }

  if (usedQuery !== attempts[0]) {
    console.log(`[images] ${opts.label}: fell back to "${usedQuery}"`);
  }

  // Prefer a hero that will auto-clear. An Openverse or Unsplash asset is a
  // perfectly good photograph, but it cannot render until an editor has
  // reviewed it — so choosing one for the hero slot means shipping a
  // placeholder today in exchange for a better picture later. For the hero
  // specifically, renderable beats marginally-better.
  const autoClearable = candidates.find((c) => c.provider === 'wikimedia' || c.provider === 'pexels');
  const hero = autoClearable ?? candidates[0];
  if (!hero) return;
  if (!autoClearable) {
    console.log(`[images] ${opts.label}: only review-required candidates — hero will need clearing`);
  }

  if (DRY) {
    console.log(`[images] ${opts.label}: would use ${hero.provider}/${hero.providerId} — ${hero.license} — ${hero.attributionText}`);
    return;
  }

  if (opts.hasHero) {
    console.log(`[images] ${opts.label}: hero kept, filling gallery only`);
  } else {
    const imageId = await storeImage(hero, { autoClear: true });
    await attachImage({ imageId, entityId: opts.entityId, cityId: opts.cityId, role: 'hero', altText: opts.alt });
    console.log(`[images] ${opts.label}: hero ← ${hero.provider} (${hero.license})`);
  }

  if (opts.gallery) {
    let i = 0;
    for (const c of candidates.slice(opts.hasHero ? 0 : 1, 6)) {
      const id = await storeImage(c, { autoClear: true });
      await attachImage({
        imageId: id,
        entityId: opts.entityId,
        cityId: opts.cityId,
        role: 'gallery',
        altText: opts.alt,
        caption: c.title ?? null,
        sortWeight: i++,
      });
    }
    if (i > 0) console.log(`[images] ${opts.label}: +${i} gallery`);
  }
}

main().catch(async (err) => {
  console.error('[images] failed:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
