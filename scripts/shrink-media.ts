import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

/**
 * Cap every re-hosted original at 2048px wide.
 *
 *   npm run images:shrink
 *
 * Commons hands back originals up to 5 MB. The optimiser has to decode the
 * whole file for every width it is asked for, so a 5 MB source made the first
 * request for each size take seconds. Nothing on the site renders wider than
 * 2048 (see deviceSizes in next.config.ts), so the extra pixels are pure cost.
 *
 * Files over 700 KB are re-encoded at quality 82 even when narrow enough.
 *
 * In place and idempotent: a file already within both caps is left untouched.
 * Run after `images:localize`.
 */

const MEDIA_DIR = path.join(process.cwd(), 'public', 'media');
const MAX_W = 2048;
// Commons originals are often saved near quality 100; above this size a
// re-encode at 82 is visually identical and several times smaller.
const MAX_BYTES = 700 * 1024;

async function main() {
  const files = (await readdir(MEDIA_DIR)).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  let shrunk = 0;
  let before = 0;
  let after = 0;
  for (const f of files) {
    const p = path.join(MEDIA_DIR, f);
    const buf = await readFile(p);
    before += buf.length;
    const meta = await sharp(buf).metadata();
    if (!meta.width || (meta.width <= MAX_W && buf.length <= MAX_BYTES)) { after += buf.length; continue; }
    let img = sharp(buf).rotate().resize({ width: MAX_W, withoutEnlargement: true });
    img = /\.png$/i.test(f) ? img.png({ compressionLevel: 9 })
      : /\.webp$/i.test(f) ? img.webp({ quality: 82 })
      : img.jpeg({ quality: 82, mozjpeg: true });
    const out = await img.toBuffer();
    // A file this script already encoded can still sit above MAX_BYTES; a second
    // pass would only stack JPEG generations. Keep it unless the gain is real.
    if (meta.width <= MAX_W && out.length > buf.length * 0.9) { after += buf.length; continue; }
    await writeFile(p, out);
    after += out.length;
    shrunk++;
  }
  const mb = (n: number) => (n / 1048576).toFixed(1);
  console.log(`[shrink] ${shrunk}/${files.length} re-encoded (<=${MAX_W}px, q82) — ${mb(before)} MB -> ${mb(after)} MB`);
}

main().catch((e) => { console.error(e); process.exit(1); });
