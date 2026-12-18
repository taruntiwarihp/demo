import { env } from '@/lib/env';
import type { EntityDetail } from '@/lib/queries';
import { routes, type Category } from '@/lib/routes';

/**
 * Structured data.
 *
 * One rule governs all of it: never mark up something that is not on the page.
 * The FAQ entries here are the same rows the accordion renders, and the
 * `Place` fields come from live facts — so an expired price disappears from
 * the markup at the same moment it disappears from the chip row.
 */

const SITE = env.NEXT_PUBLIC_SITE_URL;

function abs(path: string): string {
  return new URL(path, SITE).toString();
}

export function organisationLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'FactTrail',
    url: SITE,
    description:
      'India destination knowledge platform. Every claim carries a source and an expiry date.',
  };
}

export function websiteLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'FactTrail',
    url: SITE,
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${SITE}/search?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function breadcrumbLd(items: { label: string; href: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.label,
      item: abs(item.href),
    })),
  };
}

/**
 * Entity markup. The type is chosen from the category because a dish is not a
 * Place — marking a recipe-less dish page as a TouristAttraction would be
 * wrong, and Google is increasingly literal about this.
 */
export function entityLd(entity: EntityDetail) {
  const path = routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug, entity.countrySlug);
  const iso2 = entity.countryIso2 ?? 'IN';
  const inIndia = entity.countrySlug === 'india';
  const price = entity.facts.find((f) => f.type === 'price');
  const hours = entity.facts.find((f) => f.type === 'opening_hours');

  const base: Record<string, unknown> = {
    '@context': 'https://schema.org',
    name: entity.name,
    description: entity.answer ?? entity.blurb ?? undefined,
    url: abs(path),
  };

  if (entity.category === 'food' && entity.typeKey === 'dish') {
    return { ...base, '@type': 'Thing', additionalType: 'https://schema.org/MenuItem' };
  }

  if (entity.category === 'food') {
    return {
      ...base,
      '@type': 'Restaurant',
      address: entity.address
        ? { '@type': 'PostalAddress', streetAddress: entity.address, addressCountry: iso2 }
        : undefined,
      geo: entity.lat && entity.lon ? { '@type': 'GeoCoordinates', latitude: entity.lat, longitude: entity.lon } : undefined,
      openingHours: hours?.value,
      servesCuisine: inIndia ? 'Indian' : undefined,
      priceRange: price?.value,
    };
  }

  if (entity.category === 'culture') {
    return { ...base, '@type': 'Event', location: { '@type': 'Place', name: entity.cityName } };
  }

  return {
    ...base,
    '@type': 'TouristAttraction',
    address: entity.address
      ? { '@type': 'PostalAddress', streetAddress: entity.address, addressCountry: iso2 }
      : undefined,
    geo: entity.lat && entity.lon ? { '@type': 'GeoCoordinates', latitude: entity.lat, longitude: entity.lon } : undefined,
    openingHours: hours?.value,
    isAccessibleForFree: price?.value?.toLowerCase().includes('free') ?? undefined,
  };
}

export function faqLd(items: { question: string; answer: string }[]) {
  if (items.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  };
}

export function cityLd(city: {
  name: string; blurb: string | null; stateSlug: string; slug: string; lat: number | null; lon: number | null;
  countrySlug?: string; countryName?: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'City',
    name: city.name,
    description: city.blurb ?? undefined,
    url: abs(routes.city(city.stateSlug, city.slug, city.countrySlug ?? 'india')),
    geo: city.lat && city.lon ? { '@type': 'GeoCoordinates', latitude: city.lat, longitude: city.lon } : undefined,
    containedInPlace: { '@type': 'Country', name: city.countryName ?? 'India' },
  };
}

export function itemListLd(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      url: abs(item.url),
    })),
  };
}

/** Renders one or more JSON-LD blocks. */
export function JsonLd({ data }: { data: unknown | unknown[] }) {
  const blocks = Array.isArray(data) ? data : [data];
  return (
    <>
      {blocks.filter(Boolean).map((block, i) => (
        <script
          key={i}
          type="application/ld+json"
          // JSON.stringify output is data we produced, not user input; the
          // replace guards the one sequence that can break out of a script tag.
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(block).replace(/</g, '\\u003c'),
          }}
        />
      ))}
    </>
  );
}

export const categoryTitle: Record<Category, (city: string) => string> = {
  places: (city) => `What to see in ${city}`,
  food: (city) => `Where to eat in ${city}`,
  culture: (city) => `The culture of ${city}`,
  experiences: (city) => `Things to do in ${city}`,
};
