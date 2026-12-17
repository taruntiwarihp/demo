/**
 * Canonical URL construction. Every internal link is built here.
 *
 * The shape is fixed by the SEO plan: /india/{state}/{city}/{category}/{slug}.
 * Hand-assembling a path anywhere else is how a second URL for the same page
 * appears, which is the one thing the query_route table exists to prevent.
 */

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
