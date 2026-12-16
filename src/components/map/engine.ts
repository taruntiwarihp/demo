'use client';

/**
 * Loaded with a dynamic import only when a map scrolls near the viewport, so
 * MapLibre (~230 KB gzipped) and its CSS never reach pages without a map.
 */
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

// See scripts/copy-vendor.mjs: the worker is served from /vendor, versioned.
maplibregl.setWorkerUrl(`/vendor/maplibre-gl-worker-${maplibregl.getVersion()}.mjs`);

export { maplibregl };

/**
 * OpenFreeMap: free vector tiles, no key, OpenStreetMap data (ODbL). The
 * style's own attribution ("© OpenStreetMap contributors") stays visible.
 * Positron is the muted base the design brief asks for.
 */
export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
