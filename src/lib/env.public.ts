/**
 * Client-safe configuration.
 *
 * Only NEXT_PUBLIC_* values, read as full literal property accesses so Next
 * can statically inline them into the browser bundle. Nothing here throws:
 * a missing value degrades a feature, it never takes a page down.
 *
 * Anything secret, or anything that must exist for the server to work, belongs
 * in `lib/env.ts` — which is marked server-only for that reason.
 */

export const publicEnv = {
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000',
  siteName: process.env.NEXT_PUBLIC_SITE_NAME ?? 'Wandergrid',
  adsenseClient: process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? '',
  adsEnabled: process.env.NEXT_PUBLIC_ADS_ENABLED === '1',
  plausibleDomain: process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN ?? '',
} as const;

/** Ads need both the switch and a client id; either alone is a misconfiguration. */
export const adsEnabled = publicEnv.adsEnabled && publicEnv.adsenseClient.length > 0;
