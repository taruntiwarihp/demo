import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { eq, sql } from 'drizzle-orm';
import * as s from '../src/db/schema';
import { SEED_STATES, SEED_THEMES, SEED_SOURCE_REGISTRY, type SeedEntity } from '../src/db/seed-data';
import { FACT_TYPES, expiryFor, parseNumeric } from '../src/lib/facts';
import { hashPassword } from '../src/lib/auth';

/**
 * Idempotent seed. Re-running it updates rows in place rather than duplicating
 * them, so it is safe to run against a database that already has content — the
 * usual case when adding a city.
 *
 * Nothing here invents a fact: every fact row gets its verified date, its TTL
 * from the fact-type table, and its computed expiry, exactly as the CMS would
 * have written it.
 */

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

const pool = new Pool({ connectionString: url, max: 4 });
const db = drizzle(pool, { schema: s });

function daysAgo(n: number): Date {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  d.setUTCHours(9, 0, 0, 0);
  return d;
}

async function main() {
  console.log('[seed] starting');

  /* ── country ─────────────────────────────────────────────────────────── */
  const [india] = await db
    .insert(s.countries)
    .values({
      slug: 'india',
      name: 'India',
      blurb:
        'Twenty-eight states, eight union territories, and more distinct food cultures than any single country has a right to. We are building it city by city.',
    })
    .onConflictDoUpdate({ target: s.countries.slug, set: { name: 'India' } })
    .returning();

  if (!india) throw new Error('country insert failed');

  /* ── themes ──────────────────────────────────────────────────────────── */
  const themeIds = new Map<string, number>();
  for (const t of SEED_THEMES) {
    const [row] = await db
      .insert(s.themes)
      .values({ ...t, published: true })
      .onConflictDoUpdate({
        target: s.themes.slug,
        set: { name: t.name, emoji: t.emoji, blurb: t.blurb, accent: t.accent, sortWeight: t.sortWeight, published: true },
      })
      .returning();
    if (row) themeIds.set(t.slug, row.id);
  }
  console.log(`[seed] themes: ${themeIds.size}`);

  /* ── source registry ─────────────────────────────────────────────────── */
  for (const r of SEED_SOURCE_REGISTRY) {
    const existing = await db.select().from(s.sourceRegistry).where(eq(s.sourceRegistry.url, r.url)).limit(1);
    const values = {
      name: r.name,
      url: r.url,
      type: r.type,
      priority: r.priority,
      hasApi: r.hasApi,
      apiDocsUrl: 'apiDocsUrl' in r ? r.apiDocsUrl : null,
      scrapeAllowed: r.scrapeAllowed,
      license: r.license ?? null,
      attributionRequired: 'attributionRequired' in r ? (r.attributionRequired as boolean) : true,
      rateLimitNote: 'rateLimitNote' in r ? (r.rateLimitNote as string) : null,
      notes: 'notes' in r ? (r.notes as string) : null,
      enabled: 'enabled' in r ? (r.enabled as boolean) : true,
    };
    if (existing[0]) await db.update(s.sourceRegistry).set(values).where(eq(s.sourceRegistry.id, existing[0].id));
    else await db.insert(s.sourceRegistry).values(values);
  }
  console.log(`[seed] source registry: ${SEED_SOURCE_REGISTRY.length}`);

  /* ── geography, entities, facts ──────────────────────────────────────── */
  // slug -> id, so the nearby graph can be wired after every entity exists.
  const entityIds = new Map<string, number>();
  const entityCoords = new Map<string, { lat?: number; lon?: number }>();
  let entityCount = 0;
  let factCount = 0;

  for (const st of SEED_STATES) {
    const [stateRow] = await db
      .insert(s.states)
      .values({
        countryId: india.id,
        slug: st.slug,
        name: st.name,
        regionLabel: st.regionLabel ?? st.name,
        blurb: st.blurb,
        bestSeason: st.bestSeason,
        sortWeight: st.sortWeight ?? 0,
        state: 'published',
      })
      .onConflictDoUpdate({
        target: [s.states.countryId, s.states.slug],
        set: {
          name: st.name,
          regionLabel: st.regionLabel ?? st.name,
          blurb: st.blurb,
          bestSeason: st.bestSeason,
          sortWeight: st.sortWeight ?? 0,
          state: 'published',
        },
      })
      .returning();

    if (!stateRow) continue;

    for (const c of st.cities) {
      const [cityRow] = await db
        .insert(s.cities)
        .values({
          stateId: stateRow.id,
          slug: c.slug,
          name: c.name,
          aliases: c.aliases,
          blurb: c.blurb,
          intro: c.intro,
          lat: c.lat,
          lon: c.lon,
          neighbourhoods: c.neighbourhoods,
          featured: c.featured ?? false,
          sortWeight: c.sortWeight ?? 0,
          wikidataId: c.wikidataId ?? null,
          state: 'published',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [s.cities.stateId, s.cities.slug],
          set: {
            name: c.name,
            aliases: c.aliases,
            blurb: c.blurb,
            intro: c.intro,
            lat: c.lat,
            lon: c.lon,
            neighbourhoods: c.neighbourhoods,
            featured: c.featured ?? false,
            sortWeight: c.sortWeight ?? 0,
            state: 'published',
            updatedAt: new Date(),
          },
        })
        .returning();

      if (!cityRow) continue;

      for (const e of c.entities) {
        const id = await upsertEntity(e, cityRow.id, stateRow.id, themeIds);
        entityIds.set(`${c.slug}/${e.slug}`, id);
        entityCoords.set(`${c.slug}/${e.slug}`, { lat: e.lat, lon: e.lon });
        entityCount += 1;
        factCount += e.facts.length;
      }
    }
  }

  console.log(`[seed] entities: ${entityCount}, facts: ${factCount}`);

  /* ── nearby graph ────────────────────────────────────────────────────── */
  // Deferred to a second pass: a nearby target may be defined after its source.
  let edges = 0;
  for (const st of SEED_STATES) {
    for (const c of st.cities) {
      for (const e of c.entities) {
        const fromId = entityIds.get(`${c.slug}/${e.slug}`);
        if (!fromId || !e.nearby) continue;

        for (const n of e.nearby) {
          const toId = entityIds.get(`${c.slug}/${n.slug}`);
          if (!toId || toId === fromId) continue;

          // Bidirectional: "near" is symmetric, and writing both directions
          // here means the page template never has to query it both ways.
          for (const [a, b] of [[fromId, toId], [toId, fromId]] as const) {
            await db
              .insert(s.entityRelations)
              .values({ fromId: a, toId: b, kind: 'nearby', distanceM: n.distanceM })
              .onConflictDoUpdate({
                target: [s.entityRelations.fromId, s.entityRelations.toId, s.entityRelations.kind],
                set: { distanceM: n.distanceM },
              });
            edges += 1;
          }
        }
      }
    }
  }
  console.log(`[seed] nearby edges: ${edges}`);

  /* ── CMS users ───────────────────────────────────────────────────────── */
  const accounts = [
    { email: 'admin@wandergrid.local', name: 'Admin', role: 'admin' as const, password: 'wandergrid-admin' },
    { email: 'editor@wandergrid.local', name: 'Editor', role: 'editor' as const, password: 'wandergrid-editor' },
  ];

  for (const a of accounts) {
    const hash = await hashPassword(a.password);
    await db
      .insert(s.users)
      .values({ email: a.email, name: a.name, role: a.role, passwordHash: hash })
      // Do not reset a password that someone has already changed.
      .onConflictDoNothing({ target: s.users.email });
  }
  console.log('[seed] users ready (admin@wandergrid.local / wandergrid-admin)');

  await pool.end();
  console.log('[seed] done');
}

async function upsertEntity(
  e: SeedEntity,
  cityId: number,
  stateId: number,
  themeIds: Map<string, number>,
): Promise<number> {
  // The most recent verification on any fact is the entity's "last verified".
  const newestVerification = e.facts.reduce<number>(
    (min, f) => Math.min(min, f.verifiedDaysAgo ?? 30),
    Number.POSITIVE_INFINITY,
  );
  const lastVerifiedAt = Number.isFinite(newestVerification) ? daysAgo(newestVerification) : null;

  // The next re-check is driven by whichever fact expires first.
  const soonestExpiry = e.facts.reduce<Date | null>((soonest, f) => {
    const ttl = FACT_TYPES[f.type].ttlDays;
    const exp = expiryFor(daysAgo(f.verifiedDaysAgo ?? 30), ttl);
    return !soonest || exp < soonest ? exp : soonest;
  }, null);

  const values = {
    cityId,
    stateId,
    category: e.category,
    slug: e.slug,
    name: e.name,
    aliases: e.aliases ?? [],
    typeKey: e.typeKey,
    typeLabel: e.typeLabel,
    blurb: e.blurb,
    answer: e.answer,
    address: e.address ?? null,
    lat: e.lat ?? null,
    lon: e.lon ?? null,
    wikidataId: e.wikidataId ?? null,
    popularity: e.popularity ?? 50,
    state: 'published' as const,
    lastVerifiedAt,
    nextRecheckAt: soonestExpiry,
    seoTitle: `${e.name} — ${e.typeLabel}`,
    seoDescription: e.answer.slice(0, 160),
    updatedAt: new Date(),
  };

  const [row] = await db
    .insert(s.entities)
    .values(values)
    .onConflictDoUpdate({
      target: [s.entities.cityId, s.entities.category, s.entities.slug],
      set: values,
    })
    .returning();

  if (!row) throw new Error(`entity upsert failed: ${e.slug}`);
  const entityId = row.id;

  /* facts — replaced wholesale, because a fact that has been removed from the
     source data should disappear rather than linger with an old expiry. */
  await db.delete(s.facts).where(eq(s.facts.entityId, entityId));
  let i = 0;
  for (const f of e.facts) {
    const meta = FACT_TYPES[f.type];
    const verifiedAt = daysAgo(f.verifiedDaysAgo ?? 30);
    await db.insert(s.facts).values({
      entityId,
      type: f.type,
      key: f.key,
      value: f.value,
      numericValue: parseNumeric(f.type, f.value),
      ttlDays: meta.ttlDays,
      confidence: f.confidence ?? 'medium',
      verifiedAt,
      expiresAt: expiryFor(verifiedAt, meta.ttlDays),
      editorialNote: f.note ?? null,
      sortWeight: i++,
    });
  }

  /* prose */
  await db.delete(s.contentBlocks).where(eq(s.contentBlocks.entityId, entityId));
  let bi = 0;
  for (const b of e.sections) {
    await db.insert(s.contentBlocks).values({
      entityId,
      heading: b.h,
      bodyMd: b.body,
      citedFactIds: [],
      sortWeight: bi++,
    });
  }

  await db.delete(s.faqs).where(eq(s.faqs.entityId, entityId));
  let fi = 0;
  for (const q of e.faqs) {
    await db.insert(s.faqs).values({ entityId, question: q.q, answer: q.a, sortWeight: fi++ });
  }

  /* sources */
  await db.delete(s.entitySources).where(eq(s.entitySources.entityId, entityId));
  let si = 0;
  for (const src of e.sources) {
    // Sources are shared across entities: match on url where there is one,
    // otherwise on title, so "Editor visit note" does not become 30 rows.
    const key = src.url ?? src.title;
    const existing = await db
      .select()
      .from(s.sources)
      .where(src.url ? eq(s.sources.url, src.url) : eq(s.sources.title, src.title))
      .limit(1);

    let sourceId = existing[0]?.id;
    if (!sourceId) {
      const [created] = await db
        .insert(s.sources)
        .values({
          title: src.title,
          url: src.url ?? null,
          publisher: src.publisher ?? null,
          type: src.type,
          license: src.license ?? null,
          fetchedAt: daysAgo(20),
          lastVerifiedAt: daysAgo(20),
        })
        .returning();
      sourceId = created?.id;
    }
    if (!sourceId) throw new Error(`source upsert failed: ${key}`);

    await db
      .insert(s.entitySources)
      .values({ entityId, sourceId, sortWeight: si++ })
      .onConflictDoNothing();
  }

  /* themes */
  await db.delete(s.entityThemes).where(eq(s.entityThemes.entityId, entityId));
  for (const t of e.themes ?? []) {
    const themeId = themeIds.get(t);
    if (themeId) await db.insert(s.entityThemes).values({ entityId, themeId }).onConflictDoNothing();
  }

  return entityId;
}

main().catch(async (err) => {
  console.error('[seed] failed:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
