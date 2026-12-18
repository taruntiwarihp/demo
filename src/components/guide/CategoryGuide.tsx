import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { CityCard } from '@/components/cards';
import { FilteredGrid } from '@/components/FilterChips';
import { SectionHeading, Breadcrumbs, EmptyState, PillLink } from '@/components/primitives';
import { JsonLd, breadcrumbLd, itemListLd, categoryTitle } from '@/lib/structured-data';
import { countVerifiedFacts, getCities, getEntityCards } from '@/lib/queries';
import { CATEGORIES, CATEGORY_META, routes, type Category } from '@/lib/routes';
import type { CityRow } from '@/components/guide/CityGuide';

/**
 * A city × category listing. Shared by /india/[state]/[city]/[category] and
 * /[country]/[region]/[city]/[category] (Phase 4 wave 1).
 */
export function categoryGuideMetadata(city: CityRow, category: Category): Metadata {
  const title = categoryTitle[category](city.name);
  return {
    title,
    description: `${title} — ${CATEGORY_META[category].plural} in ${city.name}, each with a source and a verified date.`,
    alternates: { canonical: routes.category(city.stateSlug, city.slug, category, city.countrySlug) },
    openGraph: { title: `${title} · FactTrail`, type: 'article' },
  };
}

export async function CategoryGuide({ city, category }: { city: CityRow; category: Category }) {
  const [entities, alsoIn, verifiedCount] = await Promise.all([
    getEntityCards({ cityId: city.id, category, limit: 60 }),
    getCities({ stateId: city.stateId, limit: 8, country: city.countrySlug }),
    countVerifiedFacts(),
  ]);
  // A category with no published entries is a crawlable dead end: 404 it.
  if (entities.length === 0) notFound();

  const meta = CATEGORY_META[category];
  const heading = categoryTitle[category](city.name);
  const answer = buildAnswer(category, city.name, entities, city.countrySlug);

  const otherCategories = CATEGORIES.filter((c) => c !== category && city.counts[c] > 0);

  return (
    <SiteFrame accent={category} verifiedCount={verifiedCount}>
      <JsonLd
        data={[
          breadcrumbLd([
            { label: city.countryName, href: routes.country(city.countrySlug) },
            { label: city.stateName, href: routes.state(city.stateSlug, city.countrySlug) },
            { label: city.name, href: routes.city(city.stateSlug, city.slug, city.countrySlug) },
            { label: meta.label, href: routes.category(city.stateSlug, city.slug, category, city.countrySlug) },
          ]),
          itemListLd(
            entities.map((e) => ({
              name: e.name,
              url: routes.entity(e.stateSlug, e.citySlug, e.category, e.slug, e.countrySlug),
            })),
          ),
        ]}
      />

      {/* Tinted band rather than a photo: a listing page should lead with the
          answer, not with another hero the reader has to scroll past. */}
      <section className="relative overflow-hidden border-b border-line bg-accent-50">
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(60% 80% at 82% 0%, rgb(var(--accent-rgb) / 0.22), transparent 70%)',
          }}
        />
        <div className="wg-shell relative py-10 md:py-14">
          <Breadcrumbs
            items={[
              { label: city.countryName, href: routes.country(city.countrySlug) },
              { label: city.regionLabel, href: routes.state(city.stateSlug, city.countrySlug) },
              { label: city.name, href: routes.city(city.stateSlug, city.slug, city.countrySlug) },
              { label: meta.label },
            ]}
          />
          <h1 className="mt-5 font-display text-[32px] font-semibold tracking-[-0.02em] text-accent-900 md:text-[48px]">
            {heading}
          </h1>

          {answer && (
            <div className="mt-6 max-w-[70ch]">
              <div className="rounded-[var(--radius-inner)] border border-line bg-surface p-5 md:p-6">
                <p className="wg-eyebrow text-accent-700">Short answer</p>
                <p className="mt-2.5 text-[17px] leading-[1.6] md:text-[19px]">{answer}</p>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="wg-shell py-10 md:py-14">
        {entities.length === 0 ? (
          <EmptyState
            title={`No ${meta.plural} published for ${city.name} yet`}
            body="This city is live but this category is still in research. We publish an entry only when its facts carry a source and a date, so the shelf fills slowly and honestly."
            action={<PillLink href={routes.city(city.stateSlug, city.slug, city.countrySlug)} variant="outline">Back to {city.name}</PillLink>}
          />
        ) : (
          <FilteredGrid entities={entities} category={category} rupeeFilters={city.countrySlug === 'india'} />
        )}

        {otherCategories.length > 0 && (
          <section className="mt-16">
            <SectionHeading title={`Also in ${city.name}`} />
            <ul className="flex flex-wrap gap-2.5">
              {otherCategories.map((c) => (
                <li key={c}>
                  <PillLink href={routes.category(city.stateSlug, city.slug, c, city.countrySlug)} variant="outline">
                    {CATEGORY_META[c].verb} {city.name} · {city.counts[c]}
                  </PillLink>
                </li>
              ))}
            </ul>
          </section>
        )}

        {alsoIn.filter((c) => c.id !== city.id).length > 0 && (
          <section className="mt-16">
            <SectionHeading title={`Other cities in ${city.stateName}`} />
            <ul className="wg-rail">
              {alsoIn
                .filter((c) => c.id !== city.id)
                .map((c) => (
                  <li key={c.id} className="w-[240px] sm:w-[268px]">
                    <CityCard city={c} />
                  </li>
                ))}
            </ul>
          </section>
        )}
      </div>
    </SiteFrame>
  );
}

/**
 * The listing answer box is assembled from live data rather than written and
 * left to rot: counts, the cheapest verified price and the signature entry all
 * come from facts that are still inside their TTL.
 */
function buildAnswer(
  category: Category,
  cityName: string,
  entities: { name: string; facts: { type: string; numericValue: number | null; value: string }[] }[],
  countrySlug = 'india',
): string | null {
  if (entities.length === 0) return null;

  const names = entities.slice(0, 3).map((e) => e.name);
  const prices = entities
    .flatMap((e) => e.facts.filter((f) => f.type === 'price'))
    .map((f) => f.numericValue)
    .filter((n): n is number => n != null);
  const cheapest = prices.length ? Math.min(...prices) : null;

  // Outside India: no rupee figure and no claim about official sources
  // (wave 1 facts come from research text and Wikidata only).
  if (countrySlug !== 'india') {
    return `We cover ${entities.length} ${CATEGORY_META[category].plural} in ${cityName}, including ${names.join(', ')}. Each carries its sources and the date it was last verified.`;
  }

  if (category === 'food') {
    return `We list ${entities.length} places to eat in ${cityName}, each with a verified price and opening hours${
      cheapest ? `, starting around ₹${cheapest} for two` : ''
    }. Start with ${names.join(', ')}. Every timing below carries the date it was last checked.`;
  }

  if (category === 'places') {
    return `There are ${entities.length} places worth your time in ${cityName}, with entry fees and opening hours checked against official sources. ${names.join(', ')} are the ones most people start with — each entry says how long it actually takes.`;
  }

  return `We cover ${entities.length} ${CATEGORY_META[category].plural} in ${cityName}, including ${names.join(', ')}. Each carries its sources and the date it was last verified.`;
}
