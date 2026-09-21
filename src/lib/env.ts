// Importing this module from a client component is a build error, not a
// runtime surprise. It validates DATABASE_URL and SESSION_SECRET, neither of
// which exists in the browser — so a client import used to throw
// "Invalid environment configuration" during hydration and take the whole page
// down. That is exactly how every category page broke: a client component
// imported AdSlot, which imported this file.
import 'server-only';
import { z } from 'zod';

/**
 * Fail at boot, not at the first request that needs a missing key.
 *
 * Optional keys are genuinely optional — the site must render fully without
 * any image-provider credential, because the provider adapters are additive
 * and a missing key should degrade the acquisition tool, never the pages.
 */
const schema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url().optional(),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 chars'),
  NEXT_PUBLIC_SITE_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_SITE_NAME: z.string().default('Wandergrid'),

  PEXELS_API_KEY: z.string().optional(),
  UNSPLASH_ACCESS_KEY: z.string().optional(),
  WIKIMEDIA_USER_AGENT: z.string().default('Wandergrid/0.1'),

  NEXT_PUBLIC_ADSENSE_CLIENT: z.string().optional(),
  NEXT_PUBLIC_ADS_ENABLED: z.string().optional(),
  NEXT_PUBLIC_PLAUSIBLE_DOMAIN: z.string().optional(),

  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}\n\nCopy .env.example to .env.local and fill it in.`);
  }
  return parsed.data;
}

export const env = load();

export const isProd = env.NODE_ENV === 'production';
export const adsEnabled = env.NEXT_PUBLIC_ADS_ENABLED === '1' && Boolean(env.NEXT_PUBLIC_ADSENSE_CLIENT);
