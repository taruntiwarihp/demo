import type { NextConfig } from 'next';

/**
 * Traffic profile: ad-funded, mobile-majority, crawler-sensitive.
 * Everything here is in service of: cacheable HTML, small JS, and images
 * that never ship at their source resolution.
 */
const config: NextConfig = {
  output: 'standalone',
  // Pin the workspace root. Without it Next walks up looking for a lockfile
  // and can land on one outside the project, which changes what gets traced
  // into the standalone bundle.
  turbopack: { root: import.meta.dirname },
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,

  images: {
    // Provider hotlinks. Unsplash's API terms require serving their returned
    // URLs rather than re-hosting, so they must be remote patterns, not copies.
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'images.pexels.com' },
      // Commons serves originals from upload.* and API-generated thumbnails
      // from thumb.*. Allowing only the first silently 400s every thumbnail at
      // the optimiser — the image markup looks perfect and nothing renders.
      { protocol: 'https', hostname: 'upload.wikimedia.org' },
      { protocol: 'https', hostname: 'thumb.wikimedia.org' },
      { protocol: 'https', hostname: 'commons.wikimedia.org' },
    ],
    // WebP only. AVIF is ~20% smaller but several times slower to encode, and
    // every cold (image, width) pair is encoded on a visitor's request: with
    // AVIF on, a first page view waited ~2.5 s per picture.
    formats: ['image/webp'],
    // Capped at 2048: `images:shrink` keeps originals at or under that width,
    // so a 3200 variant would only be an upscale.
    deviceSizes: [360, 414, 640, 828, 1080, 1280, 1600, 2048],
    imageSizes: [48, 96, 160, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },

  experimental: {
    optimizePackageImports: ['drizzle-orm'],
  },

  async headers() {
    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
      },
    ];
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        // Immutable: filename carries a content hash.
        source: '/_next/static/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },

  async redirects() {
    return [
      // The canonical shape is /india/{state}/{city}/... — anything shorter
      // is a legacy or hand-typed URL and must resolve, not 404.
      { source: '/city/:slug', destination: '/india/search?q=:slug', permanent: true },
    ];
  },
};

export default config;
