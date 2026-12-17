/**
 * Canonical URL construction. Every internal link is built here.
 *
 * The shape is fixed by the SEO plan: /india/{state}/{city}/{category}/{slug}.
 * Hand-assembling a path anywhere else is how a second URL for the same page
 * appears, which is the one thing the query_route table exists to prevent.
 *
 * The world gazetteer (2.0 roadmap Phase 2) uses the same shape for every
 * country: /{country}/{region}/{city}. India is simply the country whose slug
 * is "india", so routes.place('india', s, c) === routes.city(s, c).
 */

/**
 * First path segments the app owns. A country slug equal to one of these would
 * be shadowed by the app route (or would shadow a future one), so the importer
 * refuses them and every [country] page 404s on them. Add a new top-level route
 * here in the same commit that creates it.
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  // routes that exist today
  'about', 'admin', 'api', 'attributions', 'design', 'india', 'saved', 'search',
  'themes', 'world', 'city',
  // files and framework paths
  '_next', 'vendor', 'media', 'fonts', 'icons', 'images', 'static', 'public',
  'sitemap', 'sitemap.xml', 'robots.txt', 'favicon.ico', 'manifest', 'llms.txt',
  // promised by the roadmap or the footer (§11, Phase 5-6)
  'ask', 'compare', 'plan', 'cars', 'privacy', 'disclosure', 'terms', 'contact',
  'login', 'logout', 'account', 'collections', 'explore', 'map', 'blog', 'news',
  'help', 'feed', 'rss', 'mcp', 'auth', 'en', 'hi',
]);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug.toLowerCase());
}

export const CATEGORIES = ['places', 'food', 'culture', 'experiences'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_META: Record<
  Category,
  { label: string; plural: string; verb: string; question: string; emoji: string }
> = {
  places: {
    label: 'Places',
    plural: 'places',
    verb: 'What to see in',
    question: 'Where should I go in',
    emoji: '⛰',
  },
  food: {
    label: 'Food',
    plural: 'food',
    verb: 'Where to eat in',
    question: 'What should I eat in',
    emoji: '🍽',
  },
  culture: {
    label: 'Culture',
    plural: 'culture',
    verb: 'The culture of',
    question: 'What is the culture of',
    emoji: '🪔',
  },
  experiences: {
    label: 'Experiences',
    plural: 'experiences',
    verb: 'Things to do in',
    question: 'What can I do in',
    emoji: '🎪',
  },
};

export function isCategory(v: string): v is Category {
  return (CATEGORIES as readonly string[]).includes(v);
}

export const routes = {
  home: () => '/',
  india: () => '/india',
  state: (state: string) => `/india/${state}`,
  city: (state: string, city: string) => `/india/${state}/${city}`,
  category: (state: string, city: string, category: Category) =>
    `/india/${state}/${city}/${category}`,
  entity: (state: string, city: string, category: Category, slug: string) =>
    `/india/${state}/${city}/${category}/${slug}`,
  world: () => '/world',
  /** Any country. India's is the existing /india. */
  country: (country: string) => `/${country}`,
  /** A first-level division: an Indian state, a Thai province. */
  region: (country: string, region: string) => `/${country}/${region}`,
  /** A city of any country, covered or not. */
  place: (country: string, region: string, city: string) => `/${country}/${region}/${city}`,
  themes: () => '/themes',
  theme: (slug: string) => `/themes/${slug}`,
  search: (q: string) => `/search?q=${encodeURIComponent(q)}`,
  about: () => '/about',
  attributions: () => '/attributions',
  saved: () => '/saved',
  privacy: () => '/privacy',
  disclosure: () => '/disclosure',
  admin: {
    root: () => '/admin',
    login: () => '/admin/login',
    entities: () => '/admin/entities',
    entity: (id: number | 'new') => `/admin/entities/${id}`,
    cities: () => '/admin/cities',
    media: () => '/admin/media',
    sources: () => '/admin/sources',
    queue: () => '/admin/queue',
    search: () => '/admin/search',
    pipeline: () => '/admin/pipeline',
  },
} as const;

/** Convenience for rows that already carry their geography. */
export interface PathParts {
  stateSlug: string;
  citySlug: string;
  category: Category;
  slug: string;
}

export function entityPath(p: PathParts): string {
  return routes.entity(p.stateSlug, p.citySlug, p.category, p.slug);
}

export function absoluteUrl(path: string, base: string): string {
  return new URL(path, base).toString();
}
