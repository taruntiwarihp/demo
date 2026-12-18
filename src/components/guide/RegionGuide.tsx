import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { CityCard, RailCard } from '@/components/cards';
import { SectionHeading, Breadcrumbs, AnswerBox } from '@/components/primitives';
import { AdSlot } from '@/components/AdSlot';
import { JsonLd, breadcrumbLd, itemListLd } from '@/lib/structured-data';
import { countVerifiedFacts, getCities, getEntityCards, type getStateBySlug } from '@/lib/queries';
import { routes } from '@/lib/routes';
import { pluralise } from '@/lib/format';

/**
 * A published region's guide page (an Indian state, a Thai province). Shared
 * by /india/[state] and /[country]/[region] (Phase 4 wave 1), so both render
 * the same page; for India every URL and label is what it was before.
 */
export type RegionRow = NonNullable<Awaited<ReturnType<typeof getStateBySlug>>>;

export function regionGuideMetadata(state: RegionRow): Metadata {
  return {
    title: `${state.name} — cities, places and food`,
    description:
      state.blurb ??
      `Cities, places and food across ${state.name}, each claim sourced and dated.`,
    alternates: { canonical: routes.state(state.slug, state.countrySlug) },
    openGraph: { title: `${state.name} · FactTrail`, description: state.blurb ?? undefined },
  };
}

export async function RegionGuide({ state }: { state: RegionRow }) {
  const [cities, topPlaces, topFood, verifiedCount] = await Promise.all([
    getCities({ stateId: state.id, country: state.countrySlug }),
    getEntityCards({ stateId: state.id, category: 'places', limit: 8 }),
    getEntityCards({ stateId: state.id, category: 'food', limit: 8 }),
    countVerifiedFacts(),
  ]);

  const totalEntries = cities.reduce(
    (n, c) => n + c.counts.places + c.counts.food + c.counts.culture + c.counts.experiences,
    0,
  );

  return (
    <SiteFrame accent="brand" verifiedCount={verifiedCount}>
      <JsonLd
        data={[
          breadcrumbLd([
            { label: state.countryName, href: routes.country(state.countrySlug) },
            { label: state.name, href: routes.state(state.slug, state.countrySlug) },
          ]),
          itemListLd(cities.map((c) => ({ name: c.name, url: routes.city(c.stateSlug, c.slug, c.countrySlug) }))),
        ]}
      />

      <section className="border-b border-line bg-accent-50/50">
        <div className="wg-shell py-10 md:py-16">
          <Breadcrumbs
            items={[{ label: state.countryName, href: routes.country(state.countrySlug) }, { label: state.name }]}
          />
          <h1 className="mt-5 font-display text-[36px] font-semibold tracking-[-0.02em] md:text-[48px]">
            {state.name}
          </h1>
          <p className="mt-3 text-[14px] text-ink-soft">
            {pluralise(cities.length, 'city', 'cities')} · {pluralise(totalEntries, 'entry', 'entries')}
            {state.bestSeason ? ` · best ${state.bestSeason.toLowerCase()}` : ''}
          </p>

          {state.blurb && (
            <div className="mt-6 max-w-[70ch]">
              <AnswerBox eyebrow="In short">{state.blurb}</AnswerBox>
            </div>
          )}
        </div>
      </section>

      <div className="wg-shell py-12 md:py-16">
        <section className="mb-14">
          <SectionHeading title={`Cities in ${state.name}`} />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {cities.map((c, i) => (
              <CityCard key={c.id} city={c} priority={i < 4} />
            ))}
          </div>
        </section>

        {topPlaces.length > 0 && (
          <section className="mb-14">
            <SectionHeading title="Key places" meta="Across every city in the state" />
            <ul className="wg-rail">
              {topPlaces.map((e) => (
                <li key={e.id}>
                  <RailCard entity={e} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <AdSlot name="in-article" />

        {topFood.length > 0 && (
          <section className="mb-14">
            <SectionHeading title="What to eat" meta="Dishes and kitchens worth the detour" />
            <ul className="wg-rail">
              {topFood.map((e) => (
                <li key={e.id}>
                  <RailCard entity={e} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </SiteFrame>
  );
}
