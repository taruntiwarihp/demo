// Runs before `next build` (npm "prebuild"). MapLibre 6 loads its tile worker
// from a separate file next to its own module; once bundled, that file is not
// there, so the map never draws ("Worker failed to load"). Serve the worker
// from /vendor with the version in the name: a stable name behind Cloudflare
// would keep serving old bytes after an upgrade.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';

const { version } = JSON.parse(readFileSync('node_modules/maplibre-gl/package.json', 'utf8'));
const dir = 'public/vendor';
mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (f.startsWith('maplibre-gl-worker-')) rmSync(`${dir}/${f}`);
copyFileSync('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', `${dir}/maplibre-gl-worker-${version}.mjs`);
console.log(`[vendor] maplibre-gl-worker-${version}.mjs`);
