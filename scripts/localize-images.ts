import 'dotenv/config';
import { createHash } from 'node:crypto';
import { mkdir, writeFile, stat, readdir } from 'node:fs/promises';
import path from 'node:path';
import { eq, isNotNull, isNull, and, or } from 'drizzle-orm';
import { db, pool } from '../src/db';
import { images } from '../src/db/schema';

/**
 * Re-host the assets we are licensed to re-host.
 *
 *   npm run images:localize
 *
 * Why this exists: hotlinking Wikimedia Commons does not survive a real page.
 * An entity page requests a hero, five gallery frames and a related rail at
 * once; Commons rate-limits that burst and returns 429, and Next's optimiser
 * reports it as "upstream response is invalid". The images are fine — the
 * dependency is not. The first visitor and every crawler see broken pictures.
 *
 * CC and public-domain licences permit re-hosting provided attribution travels
 * with the file, which it does: the rights record stays in `images` and is
 * rendered on the page. So we copy those locally and serve them from our own
 * origin.
 *
 * Deliberately excluded: Unsplash. Their API terms require serving the URLs
 * they return, so `mayRehost` was false at acquisition and those rows keep
 * hotlinking. That restriction is encoded here as a provider check rather than
 * a comment, so it cannot be lost.
 */

const REHOSTABLE = ['wikimedia', 'openverse', 'own', 'commissioned'] as const;
const MEDIA_DIR = path.join(process.cwd(), 'public', 'media');
const DRY = process.argv.includes('--dry');
/** FactTrail's share of the shared VM's disk for re-hosted media (owner rule, Phase 4: 8 GB). */
const CAP_BYTES = Number(process.env.FT_MEDIA_CAP_MB || 8192) * 1024 * 1024;

async function dirBytes(dir: string): Promise<number> {
  let total = 0;
  for (const f of await readdir(dir)) total += (await stat(path.join(dir, f))).size;
  return total;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function extensionFor(url: string, contentType: string | null): string {
  const fromType = contentType?.includes('png') ? '.png'
    : contentType?.includes('webp') ? '.webp'
    : contentType?.includes('jpeg') ? '.jpg'
    : null;
  if (fromType) return fromType;
  const clean = (url.split('?')[0] ?? '').toLowerCase();
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp']) if (clean.endsWith(ext)) return ext === '.jpeg' ? '.jpg' : ext;
  return '.jpg';
}

async function main() {
  await mkdir(MEDIA_DIR, { recursive: true });

  const rows = await db
    .select()
    .from(images)
    .where(and(isNotNull(images.clearedAt), isNull(images.localPath)));

  const todo = rows.filter((r) => (REHOSTABLE as readonly string[]).includes(r.provider));
  const skipped = rows.length - todo.length;

  console.log(`[localize] ${todo.length} assets to re-host` + (skipped ? `, ${skipped} must stay hotlinked (provider terms)` : ''));
  if (DRY) { await pool.end(); return; }

  let done = 0, failed = 0, bytes = 0;
  const startBytes = await dirBytes(MEDIA_DIR);
  console.log(`[localize] public/media holds ${(startBytes / 1024 / 1024).toFixed(1)} MB; cap ${(CAP_BYTES / 1024 / 1024).toFixed(0)} MB`);

  for (const img of todo) {
    if (startBytes + bytes >= CAP_BYTES) {
      console.warn(`[localize] media cap reached: ${todo.length - done - failed} assets left hotlink-free but unhosted`);
      break;
    }
    try {
      const res = await fetch(img.originalUrl, {
        headers: { 'User-Agent': process.env.WIKIMEDIA_USER_AGENT ?? 'Wandergrid/0.1' },
      });

      if (res.status === 429) {
        // Back off and retry once; this job is the only place we pull in bulk.
        await sleep(4000);
        const retry = await fetch(img.originalUrl, {
          headers: { 'User-Agent': process.env.WIKIMEDIA_USER_AGENT ?? 'Wandergrid/0.1' },
        });
        if (!retry.ok) throw new Error(`HTTP ${retry.status} after retry`);
        await save(img.id, img.originalUrl, retry);
      } else if (res.ok) {
        await save(img.id, img.originalUrl, res);
      } else {
        throw new Error(`HTTP ${res.status}`);
      }

      done += 1;
      if (done % 10 === 0) console.log(`[localize] ${done}/${todo.length}`);
    } catch (err) {
      failed += 1;
      console.warn(`[localize] image ${img.id} failed: ${(err as Error).message}`);
    }

    // Polite pacing — this is a bulk pull from a donated-bandwidth service.
    await sleep(400);
  }

  async function save(id: number, url: string, res: Response) {
    const buf = Buffer.from(await res.arrayBuffer());
    const ext = extensionFor(url, res.headers.get('content-type'));
    // Content hash in the name: the file can then be cached immutably, and a
    // re-run that fetches identical bytes produces an identical path.
    const hash = createHash('sha1').update(buf).digest('hex').slice(0, 12);
    const filename = `${id}-${hash}${ext}`;
    await writeFile(path.join(MEDIA_DIR, filename), buf);
    bytes += buf.length;
    await db.update(images).set({ localPath: `/media/${filename}` }).where(eq(images.id, id));
  }

  console.log(`[localize] done — ${done} re-hosted (${(bytes / 1024 / 1024).toFixed(1)} MB), ${failed} failed`);
  await pool.end();
}

main().catch(async (err) => {
  console.error('[localize] crashed:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
