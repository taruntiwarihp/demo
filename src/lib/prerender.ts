/**
 * Build-time pre-rendering switch for the dynamic routes (2.0 roadmap §17).
 *
 * Until 2026-12 every city, category, entity and theme page was rendered
 * during `next build`. That is fine for 84 pages and impossible for the tens of
 * thousands the world rollout adds: the build time grows with the database.
 *
 * Default now: generateStaticParams returns [] and every such page renders on
 * its first request, then is served from the ISR cache for the route's
 * `revalidate` window. Unknown paths still 404, because every page calls
 * notFound() when the row is missing. scripts/prewarm-images.sh visits the
 * pages after a deploy, so the first real visitor gets a cached page.
 *
 * PRERENDER_ALL=1 at build time restores the old behaviour (all pages built).
 */
export async function buildTimeParams<T>(load: () => Promise<T[]>): Promise<T[]> {
  if (process.env.PRERENDER_ALL === '1') return load();
  return [];
}
