import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin',
          '/api/',
          // Parameterised views are the same inventory, narrowed. Letting a
          // crawler into them manufactures near-duplicates and spends crawl
          // budget that belongs on entity pages.
          '/search',
          '/*?q=',
          '/*?filter=',
        ],
      },
    ],
    sitemap: new URL('/sitemap.xml', env.NEXT_PUBLIC_SITE_URL).toString(),
    host: env.NEXT_PUBLIC_SITE_URL,
  };
}
