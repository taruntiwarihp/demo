/**
 * Seed the car catalogue (Phase 6) from data/cars-india-ev.json: brands and
 * models as DRAFTS, identity only (name, official page, Wikidata id). No spec,
 * price or rating is written here; the night pipeline reads those from the
 * manufacturer's page and an editor approves each one in /admin/cars.
 *
 *   node --experimental-strip-types src/pipeline/cars-seed.ts <file> [--dry]
 *
 * Idempotent: an existing brand or model is matched by slug; a draft gets its
 * URL / Wikidata id refreshed, a published row is never changed.
 */
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { carSlug } from './cars-verify.ts';
import { BLOCKED_CAR_HOSTS } from './cars-stages.ts';

interface SeedFile {
  country: string;
  brands: Record<string, { wikidata: string | null }>;
  models: { brand: string; model: string; url: string; wikidata: string | null }[];
}

export function validateSeed(d: SeedFile): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  for (const m of d.models) {
    const where = `${m.brand} ${m.model}`;
    if (!d.brands[m.brand]) errs.push(`${where}: brand not in "brands"`);
    let u: URL | null = null;
    try { u = new URL(m.url); } catch { errs.push(`${where}: bad URL`); }
    if (u && u.protocol !== 'https:') errs.push(`${where}: URL must be https`);
    if (u && BLOCKED_CAR_HOSTS.test(u.hostname)) errs.push(`${where}: ${u.hostname} is not an official source`);
    if (m.wikidata != null && !/^Q\d+$/.test(m.wikidata)) errs.push(`${where}: bad Wikidata id`);
    const k = `${carSlug(m.brand)}/${carSlug(m.model)}`;
    if (seen.has(k)) errs.push(`${where}: duplicate`);
    seen.add(k);
    if (Object.keys(m).some((x) => !['brand', 'model', 'url', 'wikidata'].includes(x))) errs.push(`${where}: only brand, model, url, wikidata are allowed`);
  }
  return errs;
}

async function main() {
  const file = process.argv[2];
  const dry = process.argv.includes('--dry');
  if (!file) throw new Error('usage: cars-seed.ts <file> [--dry]');
  const d = JSON.parse(readFileSync(file, 'utf8')) as SeedFile;
  const errs = validateSeed(d);
  if (errs.length) throw new Error(`seed file refused:\n  ${errs.join('\n  ')}`);
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const c = await pool.connect();
  let brands = 0, models = 0, refreshed = 0;
  try {
    await c.query('BEGIN');
    const [country] = (await c.query<{ id: number }>('SELECT id FROM countries WHERE slug = $1', [d.country])).rows;
    if (!country) throw new Error(`country ${d.country} not found`);
    const brandId = new Map<string, number>();
    for (const [name, b] of Object.entries(d.brands)) {
      const r = await c.query<{ id: number; inserted: boolean }>(
        `INSERT INTO car_brands (slug, name, wikidata_id) VALUES ($1, $2, $3)
         ON CONFLICT (slug) DO UPDATE SET wikidata_id = COALESCE(car_brands.wikidata_id, EXCLUDED.wikidata_id)
         RETURNING id, (xmax = 0) AS inserted`, [carSlug(name), name, b.wikidata]);
      brandId.set(name, r.rows[0]!.id);
      if (r.rows[0]!.inserted) brands++;
    }
    for (const m of d.models) {
      const r = await c.query<{ id: number; inserted: boolean }>(
        `INSERT INTO car_models (brand_id, slug, name, wikidata_id, official_url, market_country_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (brand_id, slug) DO UPDATE
           SET official_url = EXCLUDED.official_url, wikidata_id = EXCLUDED.wikidata_id, updated_at = NOW()
           WHERE car_models.state <> 'published'
         RETURNING id, (xmax = 0) AS inserted`,
        [brandId.get(m.brand), carSlug(m.model), m.model, m.wikidata, m.url, country.id]);
      if (r.rows[0]?.inserted) models++;
      else if (r.rows[0]) refreshed++;
    }
    const [tot] = (await c.query<{ n: number; pub: number }>(
      `SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE state = 'published')::int AS pub FROM car_models`)).rows;
    await c.query(dry ? 'ROLLBACK' : 'COMMIT');
    console.log(JSON.stringify({ dry, newBrands: brands, newModels: models, refreshedDrafts: refreshed, modelsInTable: tot!.n, published: tot!.pub }));
  } catch (err) {
    await c.query('ROLLBACK');
    throw err;
  } finally {
    c.release();
    await pool.end();
  }
}

if (process.argv[1]?.endsWith('cars-seed.ts')) {
  main().catch((err) => { console.error('[cars-seed]', err instanceof Error ? err.message : err); process.exit(1); });
}
