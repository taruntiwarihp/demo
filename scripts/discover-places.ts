import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {
  buildSparql, classMapFor, parseSparql, WAVE1_EXCLUDE_CLASSES, WAVE1_MAX_PER_TYPE, pickTop, planDiscovery, radiusFor, slugify, uniqueSlug,
  type ExistingEntity, type SparqlJson,
} from '../src/pipeline/discover.ts';
import { fetchWikidata, searchWikidata, wikidataMatches } from '../src/pipeline/collect.ts';

/**
 * Phase 4 wave 0: find notable places for each target city in
 * data/india-wave0.json and store them as DRAFT entries (state `research`).
 *
 *   npx tsx scripts/discover-places.ts --dry                 what it would add, writes nothing
 *   npx tsx scripts/discover-places.ts                       every target city
 *   npx tsx scripts/discover-places.ts --cities agra,kolkata
 *   npx tsx scripts/discover-places.ts --verify-ids [--dry]  check stored Wikidata ids, fix wrong ones
 *   npx tsx scripts/discover-places.ts --file data/wave1.json [--dry]   wave 1 (UAE, Thailand, Singapore, Vietnam)
 *
 * Wikidata Query Service only (CC0), one query per city, a pause between
 * cities, retries with backoff on 429 / 5xx. Idempotent: an item already
 * stored (same Wikidata id, or same name in the city) is never added again,
 * and a published row is never changed by discovery. Each new entry gets a
 * Wikidata source row (tier 4). Nothing here publishes anything.
 */

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const value = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const DRY = flag('dry');
const FILE = value('file') || 'data/india-wave0.json';
const ONLY = value('cities')?.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const UA = process.env.DISCOVERY_USER_AGENT || 'FactTrailBot/0.1 (+https://facttrailfacts.com/about; low-rate research queries)';
const ENDPOINT = 'https://query.wikidata.org/sparql';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface TargetFile { wave?: number; perCity: number; cities: { name: string; geonamesId: number; radiusKm?: number; published?: boolean }[] }
interface CityRow { id: number; name: string; slug: string; state_id: number; lat: number; lon: number; population: number | null; state: string; geonames_id: number }

async function sparql(query: string): Promise<SparqlJson> {
  let last = '';
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ query }),
        signal: AbortSignal.timeout(90_000),
      });
      if (res.ok) return (await res.json()) as SparqlJson;
      last = `HTTP ${res.status}`;
      if (res.status !== 429 && res.status < 500) break;
      const ra = Number(res.headers.get('retry-after'));
      await sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : [5_000, 15_000, 45_000][attempt] ?? 45_000);
    } catch (err) {
      last = (err as Error).message;
      await sleep([5_000, 15_000, 45_000][attempt] ?? 45_000);
    }
  }
  throw new Error(`SPARQL failed: ${last}`);
}

async function verifyIds(pool: pg.Pool) {
  const rows = (await pool.query<{ id: number; name: string; aliases: string[]; lat: number | null; lon: number | null; wikidata_id: string }>(
    `SELECT id, name, aliases, lat, lon, wikidata_id FROM entities WHERE wikidata_id IS NOT NULL ORDER BY id`)).rows;
  let fixed = 0;
  for (const e of rows) {
    const wd = await fetchWikidata(e.wikidata_id);
    const m = wikidataMatches(wd, e);
    await sleep(500);
    if (m.ok) { console.log(`[ids] ${e.id} ${e.name}: ${e.wikidata_id} ok (${m.why})`); continue; }
    const found = await searchWikidata(e);
    await sleep(500);
    if (!found) { console.log(`[ids] ${e.id} ${e.name}: ${e.wikidata_id} WRONG (${m.why}); no verified replacement found`); continue; }
    console.log(`[ids] ${e.id} ${e.name}: ${e.wikidata_id} WRONG (${m.why}) -> ${found}${DRY ? ' (dry run)' : ''}`);
    if (DRY) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE entities SET wikidata_id = $2 WHERE id = $1', [e.id, found]);
      // The seeded citation pointed at the wrong item too; fix it where no other entry shares it.
      await client.query(
        `UPDATE sources s SET url = $3, title = $4
          WHERE s.type = 'wikidata' AND s.url = $2
            AND EXISTS (SELECT 1 FROM entity_sources es WHERE es.source_id = s.id AND es.entity_id = $1)
            AND NOT EXISTS (SELECT 1 FROM entity_sources es WHERE es.source_id = s.id AND es.entity_id <> $1)`,
        [e.id, `https://www.wikidata.org/wiki/${e.wikidata_id}`, `https://www.wikidata.org/wiki/${found}`, `Wikidata ${found}`]);
      await client.query(
        `INSERT INTO audit_log (action, target_table, target_id, before, after, note)
         VALUES ('entity.wikidata_fix', 'entities', $1, $2::jsonb, $3::jsonb, 'scripts/discover-places.ts --verify-ids')`,
        [e.id, JSON.stringify({ wikidataId: e.wikidata_id }), JSON.stringify({ wikidataId: found })]);
      await client.query('COMMIT');
      fixed++;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  console.log(`[ids] checked ${rows.length}, fixed ${fixed}${DRY ? ' (dry run: nothing written)' : ''}`);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  try {
    if (flag('verify-ids')) { await verifyIds(pool); return; }

    const file = JSON.parse(readFileSync(path.resolve(process.cwd(), FILE), 'utf8')) as TargetFile;
    const classMap = classMapFor(file.wave);
    const wave1 = (file.wave ?? 0) >= 1;
    const exclude = wave1 ? WAVE1_EXCLUDE_CLASSES : [];
    const perCity = Number(value('per-city') || file.perCity || 12);
    const targets = file.cities.filter((c) => !ONLY || ONLY.includes(c.name.toLowerCase()) || ONLY.includes(slugify(c.name)));
    const cityRows = (await pool.query<CityRow>(
      `SELECT id, name, slug, state_id, lat, lon, population, state::text AS state, geonames_id FROM cities WHERE geonames_id = ANY($1::int[])`,
      [targets.map((t) => t.geonamesId)])).rows;
    const byGeo = new Map(cityRows.map((c) => [c.geonames_id, c]));
    const summary: { city: string; found: number; created: number; linked: number; skipped: number; error?: string }[] = [];

    for (const [i, t] of targets.entries()) {
      const city = byGeo.get(t.geonamesId);
      if (!city || city.lat == null || city.lon == null) {
        summary.push({ city: t.name, found: 0, created: 0, linked: 0, skipped: 0, error: 'not in the imported GeoNames rows' });
        continue;
      }
      if (i > 0) await sleep(2_000);
      const radius = radiusFor(city.population, t.radiusKm);
      const center = { lat: city.lat, lon: city.lon };
      let items;
      try {
        items = pickTop(parseSparql(await sparql(buildSparql(center, radius, 300, classMap, exclude)), classMap), center, radius, perCity,
          wave1 ? { maxPerType: WAVE1_MAX_PER_TYPE, cityName: city.name } : {});
      } catch (err) {
        summary.push({ city: t.name, found: 0, created: 0, linked: 0, skipped: 0, error: (err as Error).message });
        continue;
      }
      const existing = (await pool.query<{ id: number; city_id: number | null; name: string; aliases: string[]; wikidata_id: string | null; state: string; lat: number | null; lon: number | null }>(
        `SELECT id, city_id, name, aliases, wikidata_id, state::text AS state, lat, lon FROM entities WHERE wikidata_id IS NOT NULL OR city_id = $1`,
        [city.id])).rows.map((r): ExistingEntity => ({
          id: r.id, cityId: r.city_id, name: r.name, aliases: r.aliases, wikidataId: r.wikidata_id, state: r.state, lat: r.lat, lon: r.lon }));
      const plan = planDiscovery(items, city.id, existing);
      const created = plan.filter((p) => p.kind === 'create').length;
      const linked = plan.filter((p) => p.kind === 'link').length;
      summary.push({ city: t.name, found: items.length, created, linked, skipped: plan.length - created - linked });
      for (const p of plan) {
        console.log(`[discover] ${city.slug}: ${p.kind.padEnd(6)} ${p.item.qid} ${p.item.info.category}/${p.item.info.typeLabel} ${p.item.name} (${p.item.sitelinks} links)`
          + (p.kind === 'skip' ? ` — exists as entity ${p.entityId} (${p.why})` : ''));
      }
      if (DRY) continue;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const taken = new Map<string, Set<string>>();
        for (const r of (await client.query<{ category: string; slug: string }>(
          'SELECT category::text AS category, slug FROM entities WHERE city_id = $1', [city.id])).rows) {
          if (!taken.has(r.category)) taken.set(r.category, new Set());
          taken.get(r.category)!.add(r.slug);
        }
        for (const p of plan) {
          if (p.kind === 'skip') continue;
          const it = p.item;
          let entityId: number;
          if (p.kind === 'link') {
            // Only ever an unpublished row (planDiscovery checks); the WHERE makes sure.
            await client.query(`UPDATE entities SET wikidata_id = $2, updated_at = NOW() WHERE id = $1 AND state <> 'published' AND wikidata_id IS NULL`, [p.entityId, it.qid]);
            entityId = p.entityId;
          } else {
            const set = taken.get(it.info.category) ?? new Set<string>();
            taken.set(it.info.category, set);
            const slug = uniqueSlug(slugify(it.name), set);
            set.add(slug);
            const attrs = { discovery: { source: 'wikidata', wave: file.wave ?? 0, sitelinks: it.sitelinks, enwiki: it.enwiki, imageFile: it.imageFile, radiusKm: radius, at: new Date().toISOString() } };
            entityId = (await client.query<{ id: number }>(
              `INSERT INTO entities (city_id, state_id, category, slug, name, type_key, type_label, lat, lon, wikidata_id, state, popularity, attrs)
               VALUES ($1, $2, $3::category_slug, $4, $5, $6, $7, $8, $9, $10, 'research', $11, $12::jsonb)
               ON CONFLICT (city_id, category, slug) DO NOTHING RETURNING id`,
              [city.id, city.state_id, it.info.category, slug, it.name.slice(0, 192), it.info.typeKey, it.info.typeLabel,
                it.lat, it.lon, it.qid, it.sitelinks, JSON.stringify(attrs)])).rows[0]?.id ?? 0;
            if (!entityId) continue;
          }
          const srcUrl = `https://www.wikidata.org/wiki/${it.qid}`;
          const sourceId = (await client.query<{ id: number }>('SELECT id FROM sources WHERE url = $1 ORDER BY id LIMIT 1', [srcUrl])).rows[0]?.id
            ?? (await client.query<{ id: number }>(
              `INSERT INTO sources (title, url, publisher, type, license, tier, last_checked_at)
               VALUES ($1, $2, 'Wikidata', 'wikidata', 'CC0', 4, NOW()) RETURNING id`, [`Wikidata ${it.qid}`, srcUrl])).rows[0]!.id;
          await client.query('INSERT INTO entity_sources (entity_id, source_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [entityId, sourceId]);
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        summary[summary.length - 1]!.error = (err as Error).message;
      } finally {
        client.release();
      }
    }
    console.log(JSON.stringify({ dry: DRY, perCity, cities: summary,
      totals: { found: summary.reduce((a, s) => a + s.found, 0), created: summary.reduce((a, s) => a + s.created, 0),
        errors: summary.filter((s) => s.error).length } }, null, 1));
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[discover] failed:', err);
  process.exit(1);
});
