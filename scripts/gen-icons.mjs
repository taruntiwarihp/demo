// Regenerates the site icons from the FactTrail mark (orange tile, trail dots
// into an ink check). Run: node scripts/gen-icons.mjs
// Cloudflare caches a fixed filename for 24 h, so when the mark changes, bump
// the -vN suffix here AND in src/app/layout.tsx and src/app/manifest.ts.
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const V = 'v2';
const ORANGE = '#FF8A1F';
const INK = '#1A1410';

// The glyph inside the tile, on a 32-unit grid.
const glyph = `<circle cx="6.6" cy="25.4" r="1.5" fill="${INK}" opacity=".45"/><circle cx="10.2" cy="22.6" r="1.8" fill="${INK}" opacity=".7"/><path d="M13 17.6l3.9 3.9 8.6-10.2" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`;

// Rounded tile: browser tabs.
const tile = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${ORANGE}"/>${glyph}</svg>`;
// Full-bleed square: iOS and Android round the corners themselves. The glyph
// sits inside the 80% safe zone so a maskable crop never cuts it.
const bleed = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${ORANGE}"/><g transform="translate(16 16) scale(0.78) translate(-16 -16)">${glyph}</g></svg>`;

writeFileSync(`public/favicon-${V}.svg`, tile + '\n');
const png = (svg, size, file) => sharp(Buffer.from(svg), { density: 72 * (size / 32) * 2 }).resize(size, size).png({ compressionLevel: 9 }).toFile(file);
await png(tile, 32, `public/favicon-${V}.png`);
await png(bleed, 180, `public/apple-icon-${V}.png`);
await png(bleed, 192, `public/icon-192-${V}.png`);
await png(bleed, 512, `public/icon-512-${V}.png`);
console.log('icons written');
