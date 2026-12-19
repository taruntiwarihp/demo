import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { CityCard, RailCard } from '@/components/cards';
import { SectionHeading, Breadcrumbs, AnswerBox } from '@/components/primitives';
import { GuideHero, StatStrip } from '@/components/guide/GuideHero';
import { WorldMap, type MapPoint } from '@/components/map/WorldMap';
import { AdSlot } from '@/components/AdSlot';
import { JsonLd, breadcrumbLd, itemListLd } from '@/lib/structured-data';
import { countVerifiedFacts, getCities, getCoveredCities, getEntityCards, type getStateBySlug } from '@/lib/queries';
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
  const [cities, topPlaces, topFood, verifiedCount, covered] = await Promise.all([
    getCities({ stateId: state.id, country: state.countrySlug }),
    getEntityCards({ stateId: state.id, category: 'places', limit: 8 }),
    getEntityCards({ stateId: state.id, category: 'food', limit: 8 }),
    countVerifiedFacts(),
    getCoveredCities(),
  ]);
  const lead = cities.find((c) => c.image) ?? null;
  const points: MapPoint[] = covered
    .filter((c) => c.countrySlug === state.countrySlug && c.regionSlug === state.slug)
    .map((c) => ({
      name: c.name,
      sub: `${state.name}, ${state.countryName}`,
      href: routes.city(c.regionSlug, c.citySlug, c.countrySlug),
      lat: c.lat,
      lon: c.lon,
      kind: 'covered' as const,
    }));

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

      {lead ? (
        <GuideHero
          crumbs={[{ label: state.countryName, href: routes.country(state.countrySlug) }, { label: state.name }]}
          kind={`Travel guide · ${state.countryName}`}
          title={state.name}
          image={lead.image}
          imageOf={lead.name}
        />
      ) : (
        <section className="border-b border-line">
          <div className="wg-shell py-10 md:py-16">
            <Breadcrumbs items={[{ label: state.countryName, href: routes.country(state.countrySlug) }, { label: state.name }]} />
            <h1 className="mt-5 font-display text-[36px] font-semibold tracking-[-0.02em] md:text-[52px]">
              {state.name}
            </h1>
          </div>
        </section>
      )}

      <StatStrip
        items={[
          { value: cities.length, label: cities.length === 1 ? 'City guide' : 'City guides' },
          { value: totalEntries, label: 'Places, dishes and more' },
          ...(state.bestSeason ? [{ value: state.bestSeason, label: 'Best time' }] : []),
        ]}
      />

      <div className="wg-shell py-12 md:py-16">
        {state.blurb && (
          <div className="mb-14 max-w-[70ch]">
            <AnswerBox eyebrow="In short">{state.blurb}</AnswerBox>
          </div>
        )}

        <section className="mb-14">
          <SectionHeading title={`Cities in ${state.name}`} />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {cities.map((c, i) => (
              <CityCard key={c.id} city={c} priority={i < 4} />
            ))}
          </div>
        </section>

        {points.length > 1 && (
          <section className="mb-14" id="map">
            <SectionHeading title={`${state.name} on the map`} meta="Tap a pin to open the guide." />
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-line">
              <WorldMap points={points} label={`FactTrail city guides in ${state.name}`} maxZoom={8} className="h-[320px] sm:h-[420px]" />
            </div>
          </section>
        )}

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
