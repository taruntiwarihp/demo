import type { MetadataRoute } from 'next';

/** Web app manifest. Icons come from scripts/gen-icons.mjs (-v2 = the 2026-12-18 mark). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'FactTrail',
    short_name: 'FactTrail',
    description: 'Places, food and culture in India and beyond. Every fact has a source and a date.',
    start_url: '/',
    display: 'browser',
    background_color: '#fffaf2',
    theme_color: '#fffaf2',
    icons: [
      { src: '/icon-192-v2.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
