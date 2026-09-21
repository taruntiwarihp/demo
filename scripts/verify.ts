import 'dotenv/config';
import path from 'node:path';
import { stat } from 'node:fs/promises';
import { isNotNull, sql } from 'drizzle-orm';
import { db, pool } from '../src/db';
import { images } from '../src/db/schema';

/**
 * Pre-flight check. Run before a deploy, and after any image acquisition.
 *
 *   npm run verify
 *
 * It exists because of a specific failure mode: image markup can be perfectly
 * formed, the page can return 200, the database can look healthy — and every
 * photograph can still be broken, because the optimiser rejects a host that is
 * not in next.config.ts. Nothing upstream notices. So this checks the things
 * that are true only at runtime:
 *
 *   1. Every cleared image is served from a host Next is allowed to optimise.
 *   2. A sample of image URLs actually return bytes.
 *   3. Every published entity and city has a renderable hero.
 *   4. No published entity is left with zero live facts.
 *
 * Exits non-zero on any failure so it can gate a deploy.
 */

// Must match `images.remotePatterns` in next.config.ts. Duplication is
// deliberate — the config is not importable from a plain Node script, and a
// drift between the two is exactly what this check is for.
const ALLOWED_HOSTS = new Set([
  'images.unsplash.com',
  'images.pexels.com',
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'commons.wikimedia.org',
]);

const SAMPLE_SIZE = Number(process.env.VERIFY_SAMPLE ?? 20);

let failures = 0;
const fail = (msg: string) => { failures += 1; console.error(`  FAIL  ${msg}`); };
const pass = (msg: string) => console.log(`  ok    ${msg}`);

function hostOf(url: string): string {
  try { return new URL(url).host; } catch { return ''; }
}

async function main() {
  console.log('\nWandergrid pre-flight\n');

  /* 1 — hosts the optimiser will accept ------------------------------------ */
  console.log('Image hosts');
  const cleared = await db.select().from(images).where(isNotNull(images.clearedAt));
  const badHosts = new Map<string, number>();

  for (const img of cleared) {
    // A re-hosted asset is served locally and bypasses remotePatterns.
    if (img.localPath) continue;
    const host = hostOf(img.originalUrl);
    if (!ALLOWED_HOSTS.has(host)) badHosts.set(host, (badHosts.get(host) ?? 0) + 1);
  }

  if (badHosts.size === 0) {
    pass(`${cleared.length} cleared images, all on allowed hosts`);
  } else {
    for (const [host, n] of badHosts) {
      fail(`${n} cleared image(s) on "${host}" — not in next.config.ts remotePatterns, these render as broken`);
    }
  }

  /* 2a — re-hosted files actually exist on disk ---------------------------- */
  console.log('\nSelf-hosted files');
  const local = cleared.filter((i) => i.localPath);
  let missingLocal = 0;

  for (const img of local) {
    // public/<localPath>. A row pointing at a file that is not there renders
    // a broken image and nothing upstream notices — this is the check that
    // catches a public/media wiped by a fresh clone or a bad deploy.
    const abs = path.join(process.cwd(), 'public', img.localPath!.replace(/^\//, ''));
    try {
      const s = await stat(abs);
      if (s.size === 0) { missingLocal += 1; fail(`empty file — image ${img.id} ${img.localPath}`); }
    } catch {
      missingLocal += 1;
      fail(`missing file — image ${img.id} expected ${img.localPath} (run: npm run images:localize)`);
    }
  }

  if (local.length === 0) console.warn('  warn  no self-hosted assets; everything is hotlinked');
  else if (missingLocal === 0) pass(`${local.length} self-hosted files present on disk`);

  /* 2b — remaining hotlinks still resolve ---------------------------------- */
  console.log('\nHotlinked image reachability (sample)');
  const sample = cleared
    .filter((i) => !i.localPath)
    .sort(() => Math.random() - 0.5)
    .slice(0, SAMPLE_SIZE);

  if (sample.length === 0) pass('nothing hotlinked — all cleared assets are served locally');

  // Sequential, with pacing. Firing these in parallel rate-limits us and
  // reports healthy images as broken — the check then fails for a reason that
  // has nothing to do with the site.
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let broken = 0;
  let throttled = 0;

  for (const img of sample) {
    let status = 0;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetch(img.originalUrl, {
          headers: { 'User-Agent': process.env.WIKIMEDIA_USER_AGENT ?? 'Wandergrid/0.1' },
        });
        status = res.status;
        await res.arrayBuffer().catch(() => undefined);
        if (res.status !== 429) break;
        await sleep(2500);
      } catch (err) {
        status = -1;
        fail(`unreachable — image ${img.id}: ${(err as Error).message}`);
        break;
      }
    }

    if (status === 429) {
      // Still throttled after a retry: the host is limiting us, which says
      // nothing about whether the asset exists. Report it, do not fail on it.
      throttled += 1;
    } else if (status >= 400) {
      broken += 1;
      fail(`HTTP ${status} — image ${img.id} ${img.originalUrl.slice(0, 90)}`);
    }

    await sleep(350);
  }

  if (sample.length > 0 && broken === 0) {
    pass(`${sample.length - throttled} sampled images return 200`);
    if (throttled > 0) {
      console.warn(`  warn  ${throttled} sampled image(s) rate-limited by the host; not treated as broken`);
    }
  }

  /* 3 — renderable heroes --------------------------------------------------- */
  console.log('\nHero coverage');
  const [heroRow] = await db.execute<{ missing_entities: number; missing_cities: number }>(sql`
    SELECT
      (SELECT COUNT(*)::int FROM entities e
        WHERE e.state = 'published' AND NOT EXISTS (
          SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
          WHERE ei.entity_id = e.id AND ei.role = 'hero' AND i.cleared_at IS NOT NULL)) AS missing_entities,
      (SELECT COUNT(*)::int FROM cities c
        WHERE c.state = 'published' AND NOT EXISTS (
          SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
          WHERE ei.city_id = c.id AND ei.role = 'hero' AND i.cleared_at IS NOT NULL)) AS missing_cities
  `).then((r) => r.rows);

  const missingE = heroRow?.missing_entities ?? 0;
  const missingC = heroRow?.missing_cities ?? 0;
  // A placeholder is a designed state, not a crash — so this warns rather
  // than fails. It is still the number to watch before a launch.
  if (missingE === 0 && missingC === 0) pass('every published entity and city has a renderable hero');
  else console.warn(`  warn  ${missingE} entities and ${missingC} cities render a placeholder`);

  /* 4 — published pages with no live facts ---------------------------------- */
  console.log('\nFact coverage');
  const [factRow] = await db.execute<{ n: number }>(sql`
    SELECT COUNT(*)::int AS n FROM entities e
    WHERE e.state = 'published'
      AND NOT EXISTS (SELECT 1 FROM facts f WHERE f.entity_id = e.id AND f.expires_at > NOW())
  `).then((r) => r.rows);

  const factless = factRow?.n ?? 0;
  if (factless === 0) pass('every published entity has at least one live fact');
  else fail(`${factless} published entities have no unexpired facts — they publish a claim-free page`);

  /* summary ----------------------------------------------------------------- */
  console.log('');
  if (failures === 0) {
    console.log('PASS — nothing blocking\n');
  } else {
    console.error(`FAILED — ${failures} problem(s)\n`);
  }

  await pool.end();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (err) => {
  console.error('verify crashed:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
