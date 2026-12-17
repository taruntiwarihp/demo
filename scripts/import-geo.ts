/**
 * World gazetteer import (2.0 roadmap Phase 2, §13–§14).
 *
 *   scripts/import-geo.sh --db <name> [--dry-run]     (the wrapper; use it)
 *
 * Reads three GeoNames files (CC BY 4.0) and one OurAirports file (public
 * domain) from --dir, and writes:
 *   - countries   one row per countryInfo.txt line (252)
 *   - states      one row per admin1CodesASCII.txt line, plus one region per
 *                 country for cities GeoNames gives no first-level division
 *   - cities      one row per cities15000.txt line (every city above 15,000)
 *   - geo_names   the search keys, rebuilt in full every run
 *   - source_registry  GeoNames and OurAirports, so /attributions credits them
 *
 * Idempotent: a second run changes nothing but refreshed figures. Rows are
 * matched by GeoNames ID first, so a re-run never duplicates.
 *
 * Existing FactTrail rows (India's states and cities) are MATCHED, never
 * replaced: the import writes only the gazetteer columns on them (GeoNames
 * ID, population, time zone, tier...). Slugs, names, copy, coordinates,
 * editorial state and updated_at are never touched. The run checks that
 * itself: it snapshots every published row first and aborts (rolls back) if
 * any of them changed.
 *
 * Every row the import creates is a stub: editorial state `draft`, so no
 * listing, the sitemap or the published-content search stage ever sees it.
 *
 * Runs in one transaction. --dry-run does all the work and rolls back.
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { normaliseQuery, slugify } from '../src/lib/format.ts';
import { isReservedSlug } from '../src/lib/routes.ts';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1]! : fallback;
};

const DIR = opt('dir', '/geo');
const DRY = flag('dry-run');
const EXPECT_DB = opt('db', '');

/** Owner's country order (roadmap §23): India first, then UAE, Thailand,
 *  Singapore, Vietnam. Used only to break ties between same-name places. */
const COUNTRY_WEIGHT: Record<string, number> = { IN: 5, AE: 3, TH: 3, SG: 3, VN: 3 };

/** Short names people type that GeoNames does not list as a country name. */
const COUNTRY_ALIASES: Record<string, string[]> = {
  AE: ['uae', 'emirates'],
  US: ['usa', 'united states of america', 'america'],
  GB: ['uk', 'britain', 'great britain'],
  VN: ['viet nam'],
};

const T2_POPULATION = 1_000_000;
const T2_REGIONAL_SEAT_POPULATION = 500_000;

/* ── parsing ─────────────────────────────────────────────────────────────── */

interface GeoCountry {
  iso2: string; iso3: string; name: string; capital: string; areaKm2: number | null;
  population: number; continent: string; currencyCode: string; currencyName: string;
  callingCode: string; languages: string; geonamesId: number | null;
}
interface GeoRegion { code: string; cc: string; name: string; ascii: string; geonamesId: number }
interface GeoCity {
  geonamesId: number; name: string; ascii: string; alts: string[]; lat: number; lon: number;
  featureCode: string; cc: string; admin1: string; population: number; timezone: string;
}

function readLines(file: string): string[] {
  const p = path.join(DIR, file);
  if (!fs.existsSync(p)) throw new Error(`missing ${p} (scripts/import-geo.sh downloads it)`);
  return fs.readFileSync(p, 'utf8').split('\n').filter((l) => l.length > 0 && !l.startsWith('#'));
}

const num = (s: string | undefined) => (s && s.trim() !== '' && Number.isFinite(Number(s)) ? Number(s) : null);

function parseCountries(): GeoCountry[] {
  return readLines('countryInfo.txt').map((l) => {
    const f = l.split('\t');
    return {
      iso2: f[0]!, iso3: f[1]!, name: f[4]!.trim(), capital: f[5]!.trim(), areaKm2: num(f[6]),
      population: num(f[7]) ?? 0, continent: f[8]!, currencyCode: f[10]!, currencyName: f[11]!,
      callingCode: f[12]!, languages: f[15]!, geonamesId: num(f[16]),
    };
  });
}

function parseRegions(): GeoRegion[] {
  return readLines('admin1CodesASCII.txt').map((l) => {
    const f = l.split('\t');
    return { code: f[0]!, cc: f[0]!.split('.')[0]!, name: f[1]!.trim(), ascii: f[2]!.trim(), geonamesId: Number(f[3]) };
  });
}

function parseCities(): GeoCity[] {
  return readLines('cities15000.txt').map((l) => {
    const f = l.split('\t');
    return {
      geonamesId: Number(f[0]), name: f[1]!.trim(), ascii: f[2]!.trim(),
      alts: f[3] ? f[3].split(',') : [], lat: Number(f[4]), lon: Number(f[5]),
      featureCode: f[7]!, cc: f[8]!, admin1: f[10] ?? '', population: num(f[14]) ?? 0,
      timezone: f[17]!,
    };
  });
}

/** RFC 4180 CSV, enough for airports.csv (quoted fields, embedded commas). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

interface Airport { iata: string; cc: string; municipality: string; lat: number; lon: number }

function parseAirports(): Airport[] {
  const p = path.join(DIR, 'airports.csv');
  if (!fs.existsSync(p)) {
    console.warn('[geo] airports.csv missing: airport codes skipped');
    return [];
  }
  const rows = parseCsv(fs.readFileSync(p, 'utf8'));
  const head = rows.shift() ?? [];
  const col = (n: string) => head.indexOf(n);
  const [cType, cLat, cLon, cCc, cMun, cSched, cIata] = [
    'type', 'latitude_deg', 'longitude_deg', 'iso_country', 'municipality', 'scheduled_service', 'iata_code',
  ].map(col) as [number, number, number, number, number, number, number];
  return rows
    .filter((r) => (r[cType] === 'large_airport' || r[cType] === 'medium_airport') && r[cSched] === 'yes' && /^[A-Z]{3}$/.test(r[cIata] ?? ''))
    .map((r) => ({ iata: r[cIata]!, cc: r[cCc]!, municipality: r[cMun] ?? '', lat: Number(r[cLat]), lon: Number(r[cLon]) }));
}

/* ── helpers ─────────────────────────────────────────────────────────────── */

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Latin script only: "Bombay", "München", "Đà Nẵng" pass; Cyrillic, Thai,
 *  Arabic, CJK spellings are dropped (they normalise to nothing useful). */
const LATIN = /^[\p{Script=Latin}\p{M}\d\s'’.,()\-]+$/u;

function slugOf(...candidates: string[]): string {
  for (const c of candidates) {
    const s = slugify(c).slice(0, 64).replace(/-+$/, '');
    if (s) return s;
  }
  return '';
}

function tierOf(c: GeoCity, published: boolean): number {
  if (published || c.featureCode === 'PPLC') return 1;
  if (c.population >= T2_POPULATION) return 2;
  if (c.featureCode === 'PPLA' && c.population >= T2_REGIONAL_SEAT_POPULATION) return 2;
  return 3;
}

const weight = (cc: string) => COUNTRY_WEIGHT[cc] ?? 1;

/* ── main ────────────────────────────────────────────────────────────────── */

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const dbName = new URL(url).pathname.replace(/^\//, '');
  // Guard against the .env fallback pointing a test run at the live database.
  if (!EXPECT_DB || EXPECT_DB !== dbName) {
    throw new Error(`--db must name the target database explicitly (DATABASE_URL points at "${dbName}")`);
  }

  const gCountries = parseCountries();
  const gRegions = parseRegions();
  const gCities = parseCities();
  const airports = parseAirports();
  console.log(`[geo] files: ${gCountries.length} countries, ${gRegions.length} regions, ${gCities.length} cities, ${airports.length} airports`);

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  const q = <T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values?: unknown[]) =>
    client.query<T>(text, values);

  await q('BEGIN');
  try {
    await q(`SET LOCAL lock_timeout = '5s'`);
    await q(`SET LOCAL statement_timeout = '300s'`);

    const before = await snapshotPublished(q);

    /* ── countries ───────────────────────────────────────────────────── */
    const existingCountries = (await q<{ id: number; slug: string; name: string; iso2: string | null }>(
      'SELECT id, slug, name, iso2 FROM countries',
    )).rows;
    const countrySlugs = new Set(existingCountries.map((c) => c.slug));
    const countryId = new Map<string, number>(); // iso2 -> id
    const countryInfo = new Map<string, GeoCountry & { id: number; slug: string }>();
    let countriesMatched = 0;
    let countriesNew = 0;

    for (const g of gCountries) {
      const hit =
        existingCountries.find((c) => c.iso2 === g.iso2) ??
        existingCountries.find((c) => !c.iso2 && normaliseQuery(c.name) === normaliseQuery(g.name));
      const values = [
        g.iso2, g.iso3, g.geonamesId, g.capital || null, g.currencyCode || null, g.currencyName || null,
        g.languages || null, g.population, g.areaKm2, g.continent || null, g.callingCode || null,
      ];
      let id: number;
      let slug: string;
      if (hit) {
        await q(
          `UPDATE countries SET iso2=$1, iso3=$2, geonames_id=$3, capital=$4, currency_code=$5,
             currency_name=$6, languages=$7, population=$8, area_km2=$9, continent=$10, calling_code=$11
           WHERE id=$12`,
          [...values, hit.id],
        );
        id = hit.id;
        slug = hit.slug;
        countriesMatched++;
      } else {
        slug = slugOf(g.name) || g.iso2.toLowerCase();
        if (isReservedSlug(slug) || countrySlugs.has(slug)) slug = `${slug}-${g.iso2.toLowerCase()}`;
        countrySlugs.add(slug);
        const r = await q<{ id: number }>(
          `INSERT INTO countries (slug, name, iso2, iso3, geonames_id, capital, currency_code, currency_name,
             languages, population, area_km2, continent, calling_code)
           VALUES ($12, $13, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
          [...values, slug, g.name],
        );
        id = r.rows[0]!.id;
        countriesNew++;
      }
      countryId.set(g.iso2, id);
      countryInfo.set(g.iso2, { ...g, id, slug });
    }
    console.log(`[geo] countries: ${countriesMatched} matched existing, ${countriesNew} new`);

    /* ── regions ─────────────────────────────────────────────────────── */
    const existingStates = (await q<{
      id: number; country_id: number; slug: string; name: string; admin_code: string | null; geonames_id: number | null;
    }>('SELECT id, country_id, slug, name, admin_code, geonames_id FROM states')).rows;
    const stateSlugs = new Map<number, Set<string>>(); // country id -> slugs
    for (const s of existingStates) {
      if (!stateSlugs.has(s.country_id)) stateSlugs.set(s.country_id, new Set());
      stateSlugs.get(s.country_id)!.add(s.slug);
    }
    const regionId = new Map<string, number>(); // admin code -> id
    const regionMatched: string[] = [];
    let regionsNew = 0;
    let regionsSkipped = 0;

    const uniqueRegionSlug = (cId: number, base: string, suffix: string) => {
      const taken = stateSlugs.get(cId) ?? new Set<string>();
      stateSlugs.set(cId, taken);
      let slug = base || `region-${suffix}`;
      if (taken.has(slug)) slug = `${slug}-${suffix}`.slice(0, 64);
      taken.add(slug);
      return slug;
    };

    for (const g of gRegions) {
      const cId = countryId.get(g.cc);
      if (!cId) { regionsSkipped++; continue; }
      const hit =
        existingStates.find((s) => s.admin_code === g.code) ??
        existingStates.find((s) => s.geonames_id === g.geonamesId) ??
        existingStates.find(
          (s) => s.country_id === cId && !s.admin_code &&
            [normaliseQuery(g.name), normaliseQuery(g.ascii)].includes(normaliseQuery(s.name)),
        );
      if (hit) {
        await q('UPDATE states SET geonames_id=$1, admin_code=$2 WHERE id=$3', [g.geonamesId, g.code, hit.id]);
        hit.admin_code = g.code;
        regionId.set(g.code, hit.id);
        regionMatched.push(`${g.code} ${g.name} -> ${hit.slug}`);
      } else {
        const slug = uniqueRegionSlug(cId, slugOf(g.ascii, g.name), g.code.split('.')[1]!.toLowerCase());
        const r = await q<{ id: number }>(
          `INSERT INTO states (country_id, slug, name, region_label, geonames_id, admin_code)
           VALUES ($1, $2, $3, $3, $4, $5) RETURNING id`,
          [cId, slug, g.name, g.geonamesId, g.code],
        );
        regionId.set(g.code, r.rows[0]!.id);
        regionsNew++;
      }
    }

    // Cities with no first-level division in GeoNames (all of Singapore, Hong
    // Kong, Macau...) go in one region per country, named after the country.
    let syntheticRegions = 0;
    const syntheticId = new Map<string, number>();
    for (const c of gCities) {
      if (regionId.has(`${c.cc}.${c.admin1}`) || syntheticId.has(c.cc)) continue;
      const info = countryInfo.get(c.cc);
      if (!info) continue;
      const code = `${c.cc}._`;
      const found = existingStates.find((s) => s.admin_code === code);
      if (found) { syntheticId.set(c.cc, found.id); continue; }
      const slug = uniqueRegionSlug(info.id, slugOf(info.name), 'all');
      const r = await q<{ id: number }>(
        `INSERT INTO states (country_id, slug, name, region_label, admin_code) VALUES ($1, $2, $3, $3, $4) RETURNING id`,
        [info.id, slug, info.name, code],
      );
      syntheticId.set(c.cc, r.rows[0]!.id);
      syntheticRegions++;
    }
    console.log(
      `[geo] regions: ${regionMatched.length} matched existing, ${regionsNew} new, ${syntheticRegions} country-wide, ${regionsSkipped} skipped (unknown country)`,
    );
    for (const m of regionMatched.filter((m) => m.startsWith('IN.'))) console.log(`        ${m}`);

    /* ── cities ──────────────────────────────────────────────────────── */
    const existingCities = (await q<{
      id: number; state_id: number; slug: string; name: string; aliases: string[]; lat: number | null; lon: number | null;
      state: string; geonames_id: number | null; iso2: string | null;
    }>(`SELECT c.id, c.state_id, c.slug, c.name, c.aliases, c.lat, c.lon, c.state::text AS state,
               c.geonames_id, co.iso2
          FROM cities c JOIN states s ON s.id = c.state_id JOIN countries co ON co.id = s.country_id`)).rows;

    const byGeoId = new Map<number, (typeof existingCities)[number]>();
    for (const c of existingCities) if (c.geonames_id) byGeoId.set(c.geonames_id, c);

    // Match FactTrail cities that have no GeoNames ID yet: same country, within
    // 50 km, the city's own name before one of its aliases, then the largest.
    const namesOf = (g: GeoCity) => new Set([g.name, g.ascii, ...g.alts].map(normaliseQuery).filter(Boolean));
    const cityMatches: string[] = [];
    for (const e of existingCities) {
      if (e.geonames_id || !e.iso2) continue;
      const own = normaliseQuery(e.name);
      const aliases = (e.aliases ?? []).map(normaliseQuery);
      let best: { g: GeoCity; rank: number } | null = null;
      for (const g of gCities) {
        if (g.cc !== e.iso2 || byGeoId.has(g.geonamesId)) continue;
        if (e.lat != null && e.lon != null && km({ lat: e.lat, lon: e.lon }, g) > 50) continue;
        const names = namesOf(g);
        const rank = names.has(own) ? 0 : aliases.some((a) => names.has(a)) ? 1 : -1;
        if (rank < 0) continue;
        if (!best || rank < best.rank || (rank === best.rank && g.population > best.g.population)) best = { g, rank };
      }
      if (best) {
        e.geonames_id = best.g.geonamesId;
        byGeoId.set(best.g.geonamesId, e);
        cityMatches.push(`${e.slug} -> ${best.g.name} (${best.g.geonamesId}, ${best.rank === 0 ? 'name' : 'alias'})`);
      } else {
        cityMatches.push(`${e.slug} -> NO MATCH (kept as is)`);
      }
    }

    const citySlugs = new Map<number, Set<string>>(); // state id -> slugs
    for (const c of existingCities) {
      if (!citySlugs.has(c.state_id)) citySlugs.set(c.state_id, new Set());
      citySlugs.get(c.state_id)!.add(c.slug);
    }

    const upd: { id: number; g: GeoCity; tier: number; fillLatLon: boolean }[] = [];
    const ins: { stateId: number; slug: string; g: GeoCity; tier: number }[] = [];
    let citiesSkipped = 0;

    // Largest first, so the largest of two same-name cities in one region keeps
    // the plain slug and the other gets "-{geonames id}".
    const ordered = [...gCities].sort((a, b) => b.population - a.population || a.geonamesId - b.geonamesId);
    for (const g of ordered) {
      const known = byGeoId.get(g.geonamesId);
      if (known) {
        upd.push({ id: known.id, g, tier: tierOf(g, known.state === 'published'), fillLatLon: known.lat == null && known.state !== 'published' });
        continue;
      }
      const stateId = regionId.get(`${g.cc}.${g.admin1}`) ?? syntheticId.get(g.cc);
      if (!stateId) { citiesSkipped++; continue; }
      const taken = citySlugs.get(stateId) ?? new Set<string>();
      citySlugs.set(stateId, taken);
      let slug = slugOf(g.ascii, g.name) || `city-${g.geonamesId}`;
      if (taken.has(slug)) slug = `${slug.slice(0, 50)}-${g.geonamesId}`;
      taken.add(slug);
      ins.push({ stateId, slug, g, tier: tierOf(g, false) });
    }

    // Gazetteer columns only. No slug, name, copy, state or updated_at.
    for (let i = 0; i < upd.length; i += 5000) {
      const b = upd.slice(i, i + 5000);
      await q(
        `UPDATE cities c SET geonames_id = u.gid, ascii_name = u.ascii, population = u.pop,
                timezone = u.tz, feature_code = u.fc, tier = u.tier,
                lat = CASE WHEN u.fill THEN u.lat ELSE c.lat END,
                lon = CASE WHEN u.fill THEN u.lon ELSE c.lon END
           FROM unnest($1::int[], $2::int[], $3::text[], $4::int[], $5::text[], $6::text[], $7::smallint[],
                       $8::bool[], $9::float8[], $10::float8[])
                AS u(id, gid, ascii, pop, tz, fc, tier, fill, lat, lon)
          WHERE c.id = u.id`,
        [
          b.map((x) => x.id), b.map((x) => x.g.geonamesId), b.map((x) => x.g.ascii), b.map((x) => x.g.population),
          b.map((x) => x.g.timezone), b.map((x) => x.g.featureCode), b.map((x) => x.tier),
          b.map((x) => x.fillLatLon), b.map((x) => x.g.lat), b.map((x) => x.g.lon),
        ],
      );
    }
    for (let i = 0; i < ins.length; i += 5000) {
      const b = ins.slice(i, i + 5000);
      await q(
        `INSERT INTO cities (state_id, slug, name, lat, lon, geonames_id, ascii_name, population, timezone, feature_code, tier)
         SELECT * FROM unnest($1::int[], $2::text[], $3::text[], $4::float8[], $5::float8[], $6::int[], $7::text[],
                              $8::int[], $9::text[], $10::text[], $11::smallint[])`,
        [
          b.map((x) => x.stateId), b.map((x) => x.slug), b.map((x) => x.g.name.slice(0, 128)), b.map((x) => x.g.lat),
          b.map((x) => x.g.lon), b.map((x) => x.g.geonamesId), b.map((x) => x.g.ascii.slice(0, 128)),
          b.map((x) => x.g.population), b.map((x) => x.g.timezone), b.map((x) => x.g.featureCode), b.map((x) => x.tier),
        ],
      );
    }
    console.log(`[geo] cities: ${upd.length} updated (matched or seen before), ${ins.length} new, ${citiesSkipped} skipped`);
    for (const m of cityMatches) console.log(`        ${m}`);

    /* ── airports -> city ────────────────────────────────────────────── */
    const geoById = new Map(gCities.map((g) => [g.geonamesId, g]));
    const byCountry = new Map<string, GeoCity[]>();
    for (const g of gCities) {
      if (!byCountry.has(g.cc)) byCountry.set(g.cc, []);
      byCountry.get(g.cc)!.push(g);
    }
    const codesFor = new Map<number, Set<string>>(); // geonames id -> codes
    let airportsMapped = 0;
    for (const a of airports) {
      const mun = normaliseQuery(a.municipality);
      let named: GeoCity | null = null;
      let near: GeoCity | null = null;
      for (const g of byCountry.get(a.cc) ?? []) {
        const d = km(a, g);
        if (d > 60) continue;
        if (mun && (normaliseQuery(g.name) === mun || normaliseQuery(g.ascii) === mun)) {
          if (!named || g.population > named.population) named = g;
        }
        if (d <= 30 && (!near || g.population > near.population)) near = g;
      }
      const city = named ?? near;
      if (!city) continue;
      if (!codesFor.has(city.geonamesId)) codesFor.set(city.geonamesId, new Set());
      codesFor.get(city.geonamesId)!.add(a.iata.toLowerCase());
      airportsMapped++;
    }
    console.log(`[geo] airports: ${airportsMapped} of ${airports.length} codes mapped to a city`);

    /* ── geo_names (search keys), rebuilt in full ────────────────────── */
    // One number decides between same-spelling places: population, weighted
    // by the owner's country order, by what the place is (a region's figure is
    // the sum of its cities, so it is damped: "dubai" means the city) and by
    // how the spelling relates to it (an official name beats an alternate one,
    // which beats an airport code). Checked against the examples in
    // tests/e2e: dubai, hanoi, new york -> city; mexico, georgia -> country.
    const TYPE_MULT: Record<string, number> = { city: 1, country: 1, region: 0.1 };
    const KIND_MULT = [1, 0.5, 0.3];
    const keys: { type: string; id: number; norm: string; kind: number; score: number }[] = [];
    const add = (type: string, id: number, seen: Map<string, number>, raw: string, kind: number, base: number) => {
      const norm = normaliseQuery(raw).slice(0, 200);
      if (norm.length < 2 || /^\d+$/.test(norm)) return;
      const prev = seen.get(norm);
      if (prev !== undefined && prev <= kind) return;
      seen.set(norm, kind);
      keys.push({ type, id, norm, kind, score: Math.round(base * TYPE_MULT[type]! * KIND_MULT[kind]!) });
    };

    const cityRows = (await q<{ id: number; gid: number | null; name: string; ascii: string | null; pop: number | null; iso2: string; state_id: number }>(
      `SELECT c.id, c.geonames_id AS gid, c.name, c.ascii_name AS ascii, c.population AS pop, co.iso2, c.state_id
         FROM cities c JOIN states s ON s.id = c.state_id JOIN countries co ON co.id = s.country_id
        WHERE co.iso2 IS NOT NULL`,
    )).rows;
    const regionPop = new Map<number, number>();
    for (const c of cityRows) {
      regionPop.set(c.state_id, (regionPop.get(c.state_id) ?? 0) + (c.pop ?? 0));
      const g = c.gid ? geoById.get(c.gid) : undefined;
      const score = (c.pop ?? 0) * weight(c.iso2);
      const seen = new Map<string, number>();
      add('city', c.id, seen, c.name, 0, score);
      if (c.ascii) add('city', c.id, seen, c.ascii, 0, score);
      for (const alt of g?.alts ?? []) {
        if (!LATIN.test(alt)) continue;
        add('city', c.id, seen, alt, /^[A-Z]{3}$/.test(alt) ? 2 : 1, score);
      }
      for (const code of (c.gid && codesFor.get(c.gid)) || []) add('city', c.id, seen, code, 2, score);
    }

    const regionRows = (await q<{ id: number; name: string; admin_code: string; iso2: string }>(
      `SELECT s.id, s.name, s.admin_code, co.iso2 FROM states s JOIN countries co ON co.id = s.country_id
        WHERE s.admin_code IS NOT NULL AND right(s.admin_code, 2) <> '._'`,
    )).rows;
    const asciiByCode = new Map(gRegions.map((r) => [r.code, r.ascii]));
    for (const r of regionRows) {
      const seen = new Map<string, number>();
      const score = (regionPop.get(r.id) ?? 0) * weight(r.iso2);
      add('region', r.id, seen, r.name, 0, score);
      add('region', r.id, seen, asciiByCode.get(r.admin_code) ?? '', 0, score);
    }

    for (const [iso2, c] of countryInfo) {
      const seen = new Map<string, number>();
      const score = c.population * weight(iso2);
      const row = existingCountries.find((e) => e.id === c.id);
      add('country', c.id, seen, row?.name ?? c.name, 0, score);
      add('country', c.id, seen, c.name, 0, score);
      for (const a of COUNTRY_ALIASES[iso2] ?? []) add('country', c.id, seen, a, 1, score);
    }

    await q('DELETE FROM geo_names');
    for (let i = 0; i < keys.length; i += 20000) {
      const b = keys.slice(i, i + 20000);
      await q(
        `INSERT INTO geo_names (place_type, place_id, name_norm, name_kind, score)
         SELECT * FROM unnest($1::text[], $2::int[], $3::text[], $4::smallint[], $5::bigint[])`,
        [b.map((k) => k.type), b.map((k) => k.id), b.map((k) => k.norm), b.map((k) => k.kind), b.map((k) => k.score)],
      );
    }
    const kinds = [0, 1, 2].map((k) => keys.filter((x) => x.kind === k).length);
    console.log(`[geo] geo_names: ${keys.length} keys (${kinds[0]} names, ${kinds[1]} alternate, ${kinds[2]} codes)`);

    /* ── attribution ─────────────────────────────────────────────────── */
    await upsertRegistry(q, {
      name: 'GeoNames', url: 'https://www.geonames.org/', type: 'geonames', priority: 'B', hasApi: true,
      license: 'CC BY 4.0',
      notes: 'World gazetteer: countries, first-level regions and every city above 15,000 people (cities15000) — names, population, time zones and coordinates. Used for search and for the pages of places we do not cover yet.',
    });
    await upsertRegistry(q, {
      name: 'OurAirports', url: 'https://ourairports.com/data/', type: 'other', priority: 'C', hasApi: false,
      license: 'Public domain',
      notes: 'Airport IATA codes, used only so a search for a code such as "BKK" finds its city.',
    });

    /* ── checks ──────────────────────────────────────────────────────── */
    const after = await snapshotPublished(q);
    if (after !== before) throw new Error('a published row changed: aborting, nothing written');

    const counts = (await q<{ countries: number; regions: number; synthetic: number; cities: number; stubs: number; published: number; t1: number; t2: number; t3: number }>(
      `SELECT (SELECT COUNT(*)::int FROM countries WHERE iso2 IS NOT NULL) AS countries,
              (SELECT COUNT(*)::int FROM states WHERE admin_code IS NOT NULL AND right(admin_code, 2) <> '._') AS regions,
              (SELECT COUNT(*)::int FROM states WHERE right(admin_code, 2) = '._') AS synthetic,
              (SELECT COUNT(*)::int FROM cities WHERE geonames_id IS NOT NULL) AS cities,
              (SELECT COUNT(*)::int FROM cities WHERE state <> 'published') AS stubs,
              (SELECT COUNT(*)::int FROM cities WHERE state = 'published') AS published,
              (SELECT COUNT(*)::int FROM cities WHERE tier = 1) AS t1,
              (SELECT COUNT(*)::int FROM cities WHERE tier = 2) AS t2,
              (SELECT COUNT(*)::int FROM cities WHERE tier = 3) AS t3`,
    )).rows[0]!;
    console.log(`[geo] totals: ${JSON.stringify(counts)}`);
    const expectRegions = gRegions.filter((r) => countryId.has(r.cc)).length;
    const expectCities = gCities.length - citiesSkipped;
    if (counts.countries !== gCountries.length) throw new Error(`countries ${counts.countries} != file ${gCountries.length}`);
    if (counts.regions !== expectRegions) throw new Error(`regions ${counts.regions} != file ${expectRegions}`);
    if (counts.cities !== expectCities) throw new Error(`cities ${counts.cities} != file ${expectCities}`);
    console.log('[geo] counts match the files; published rows unchanged');

    // Fresh planner statistics: without them the first lookups after a big
    // import plan as sequential scans (seen: 5 s for one query).
    await q('ANALYZE geo_names, cities, states, countries');

    if (DRY) {
      await q('ROLLBACK');
      console.log('[geo] dry run: rolled back');
    } else {
      await q('COMMIT');
      console.log('[geo] committed');
    }
  } catch (err) {
    await q('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

type Q = <T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values?: unknown[]) => Promise<pg.QueryResult<T>>;

/** Everything a reader sees on a published page, as one string. */
async function snapshotPublished(q: Q): Promise<string> {
  const r = await q<{ s: string }>(`
    SELECT md5(string_agg(x, '|' ORDER BY x)) AS s FROM (
      SELECT concat_ws('~', 'country', id, slug, name, blurb, hero_image_id) AS x FROM countries
       WHERE id IN (SELECT country_id FROM states WHERE state = 'published')
      UNION ALL
      SELECT concat_ws('~', 'state', id, country_id, slug, name, region_label, blurb, best_season, state, sort_weight)
        FROM states WHERE state = 'published'
      UNION ALL
      SELECT concat_ws('~', 'city', id, state_id, slug, name, aliases::text, blurb, intro, lat, lon,
                       neighbourhoods::text, best_months::text, state, featured, sort_weight, updated_at)
        FROM cities WHERE state = 'published'
    ) t`);
  return r.rows[0]?.s ?? '';
}

async function upsertRegistry(
  q: Q,
  s: { name: string; url: string; type: string; priority: string; hasApi: boolean; license: string; notes: string },
) {
  const found = await q<{ id: number }>('SELECT id FROM source_registry WHERE name = $1', [s.name]);
  if (found.rows[0]) {
    await q('UPDATE source_registry SET url=$2, license=$3, notes=$4 WHERE id=$1', [found.rows[0].id, s.url, s.license, s.notes]);
  } else {
    await q(
      `INSERT INTO source_registry (name, url, type, priority, has_api, scrape_allowed, license, attribution_required, notes, enabled)
       VALUES ($1, $2, $3, $4, $5, false, $6, true, $7, true)`,
      [s.name, s.url, s.type, s.priority, s.hasApi, s.license, s.notes],
    );
  }
}

main().catch((err) => {
  console.error('[geo] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
