import type { MetadataRoute } from 'next';
import { getAllPublishedPaths, getIndexableCountries, getPublishedCorpus } from '@/lib/queries';
import { indexableComparePairs } from '@/lib/compare';
import { env } from '@/lib/env';
import { routes, type Category } from '@/lib/routes';

/**
 * One sitemap, generated from published rows only.
 *
 * `lastModified` is the row's own updatedAt rather than the build time — a
 * sitemap where every URL changed at once tells a crawler nothing, and gets
 * treated accordingly.
 *
 * When this passes ~10k URLs it must be split by entity type (Next supports
 * `generateSitemaps`); at launch volume a single file is correct and simpler.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = env.NEXT_PUBLIC_SITE_URL;
  const [{ cityRows, entityRows, themeRows, stateRows }, countryRows, corpus] = await Promise.all([
    getAllPublishedPaths(),
    // Outside India a country page is listed only once it passes the §6 gate
    // (lib/country-publish.ts); until then it is noindex and absent here.
    getIndexableCountries(),
    getPublishedCorpus(),
  ]);
  // Phase 5: compare pages only when they pass the index rule (10+ rows of
  // facts on both sides); /ask and /plan as plain entry pages.
  const comparePairs = indexableComparePairs(corpus);
  const now = new Date();

  const abs = (p: string) => new URL(p, base).toString();

  return [
    { url: abs('/'), lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: abs(routes.india()), lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: abs(routes.themes()), lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: abs(routes.about()), lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: abs(routes.attributions()), lastModified: now, changeFrequency: 'monthly', priority: 0.3 },

    ...countryRows.map((c) => ({
      url: abs(routes.country(c.slug)),
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),

    ...stateRows.map((s) => ({
      url: abs(routes.state(s.slug, s.countrySlug)),
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),

    ...cityRows.map((c) => ({
      url: abs(routes.city(c.stateSlug, c.citySlug, c.countrySlug)),
      lastModified: c.updatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),

    // Category pages are derived, so they inherit the newest entity beneath
    // them rather than claiming a date of their own.
    ...dedupeCategories(entityRows).map((c) => ({
      url: abs(routes.category(c.stateSlug, c.citySlug, c.category, c.countrySlug)),
      lastModified: c.lastModified,
      changeFrequency: 'weekly' as const,
      priority: 0.75,
    })),

    ...entityRows.map((e) => ({
      url: abs(routes.entity(e.stateSlug, e.citySlug, e.category as Category, e.slug, e.countrySlug)),
      lastModified: e.updatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    })),

    { url: abs('/ask'), lastModified: now, changeFrequency: 'weekly' as const, priority: 0.5 },
    { url: abs('/plan'), lastModified: now, changeFrequency: 'weekly' as const, priority: 0.5 },
    ...comparePairs.map((slug) => ({
      url: abs(`/compare/${slug}`),
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.5,
    })),

    ...themeRows.map((t) => ({
      url: abs(routes.theme(t.slug)),
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ];
}

function dedupeCategories(
  rows: { countrySlug: string; stateSlug: string; citySlug: string; category: string; updatedAt: Date }[],
) {
  const map = new Map<string, { countrySlug: string; stateSlug: string; citySlug: string; category: Category; lastModified: Date }>();
  for (const r of rows) {
    const key = `${r.countrySlug}/${r.stateSlug}/${r.citySlug}/${r.category}`;
    const existing = map.get(key);
    if (!existing || r.updatedAt > existing.lastModified) {
      map.set(key, {
        countrySlug: r.countrySlug,
        stateSlug: r.stateSlug,
        citySlug: r.citySlug,
        category: r.category as Category,
        lastModified: r.updatedAt,
      });
    }
  }
  return [...map.values()];
}
