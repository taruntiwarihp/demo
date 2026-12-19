import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { CityCard } from '@/components/cards';
import { SectionHeading, Breadcrumbs, ButtonLink } from '@/components/primitives';
import { GuideHero, StatStrip } from '@/components/guide/GuideHero';
import { WorldMap, type MapPoint } from '@/components/map/WorldMap';
import { AdSlot } from '@/components/AdSlot';
import { JsonLd, breadcrumbLd, itemListLd } from '@/lib/structured-data';
import { countVerifiedFacts, getCities, getCoveredCities, getPublishedStates, getThemes } from '@/lib/queries';
import { routes } from '@/lib/routes';
import { pluralise } from '@/lib/format';

export const metadata: Metadata = {
  title: 'India — states, cities and themes',
  description:
    'Every Indian city we cover, by state, with places, food and culture. Sourced, dated and re-checked.',
  alternates: { canonical: '/india' },
};

export const revalidate = 3600;

export default async function IndiaPage() {
  const [states, cities, themes, verifiedCount, covered] = await Promise.all([
    getPublishedStates(),
    getCities({ limit: 100 }),
    getThemes(),
    countVerifiedFacts(),
    getCoveredCities(),
  ]);

  const liveStates = states.filter((s) => cities.some((c) => c.stateSlug === s.slug));
  const lead = cities.find((c) => c.image) ?? null;
  const entries = cities.reduce(
    (n, c) => n + c.counts.places + c.counts.food + c.counts.culture + c.counts.experiences,
    0,
  );
  const stateName = new Map(states.map((s) => [s.slug, s.name]));
  const points: MapPoint[] = covered
    .filter((c) => c.countrySlug === 'india')
    .map((c) => ({
      name: c.name,
      sub: `${stateName.get(c.regionSlug) ?? c.regionLabel}, India`,
      href: routes.city(c.regionSlug, c.citySlug),
      lat: c.lat,
      lon: c.lon,
      kind: 'covered' as const,
    }));

  return (
    <SiteFrame accent="brand" verifiedCount={verifiedCount}>
      <JsonLd
        data={[
          breadcrumbLd([{ label: 'India', href: '/india' }]),
          itemListLd(cities.map((c) => ({ name: c.name, url: routes.city(c.stateSlug, c.slug) }))),
        ]}
      />

      {lead ? (
        <GuideHero
          crumbs={[{ label: 'India' }]}
          kind="Country · Asia"
          title="India, city by city"
          image={lead.image}
          imageOf={lead.name}
          lead="Forts, temples, beaches and street food. Every fact on these pages has a source and a check date."
        />
      ) : (
        <section className="border-b border-line">
          <div className="wg-shell py-10 md:py-16">
            <Breadcrumbs items={[{ label: 'India' }]} />
            <h1 className="mt-6 font-display text-[36px] font-semibold tracking-[-0.025em] md:text-[52px]">
              India, city by city
            </h1>
          </div>
        </section>
      )}

      <StatStrip
        items={[
          { value: cities.length, label: cities.length === 1 ? 'City guide' : 'City guides' },
          { value: liveStates.length, label: liveStates.length === 1 ? 'State' : 'States' },
          { value: entries, label: 'Places, dishes and more' },
          { value: verifiedCount, label: 'Checked facts' },
        ]}
      />

      <div className="wg-shell py-12 md:py-16">
        <section className="mb-16">
          <SectionHeading
            eyebrow="Start here"
            size="lg"
            title="Pick a city"
            meta="We add a city only when its main places and food have sources. More are in research now."
          />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {cities.map((c, i) => (
              <CityCard key={c.id} city={c} priority={i < 4} />
            ))}
          </div>
        </section>

        {points.length > 0 && (
          <section className="mb-16" id="map">
            <SectionHeading title="Our cities on the map" meta="Tap a pin to open the guide." />
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-line">
              <WorldMap
                points={points}
                label="FactTrail city guides in India"
                maxZoom={6}
                className="h-[340px] sm:h-[460px]"
              />
            </div>
          </section>
        )}

        <section className="mb-16">
          <SectionHeading title="By state" meta={pluralise(liveStates.length, 'state')} />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {liveStates.map((s) => {
              const stateCities = cities.filter((c) => c.stateSlug === s.slug);
              return (
                <li key={s.id}>
                  <Link
                    href={routes.state(s.slug)}
                    className="wg-card wg-card-hover flex h-full flex-col gap-2 p-5 md:p-6"
                  >
                    <span className="font-display text-[21px] font-semibold leading-tight tracking-[-0.015em]">
                      {s.name}
                    </span>
                    {s.bestSeason && (
                      <span className="text-[13px] font-medium text-accent-700">
                        Best {s.bestSeason.toLowerCase()}
                      </span>
                    )}
                    {s.blurb && (
                      <span className="line-clamp-3 text-[14px] leading-relaxed text-ink-soft">{s.blurb}</span>
                    )}
                    <span className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px]">
                      <span className="truncate text-ink-soft">{stateCities.map((c) => c.name).join(' · ')}</span>
                      <span aria-hidden className="font-semibold text-accent-700">
                        →
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <AdSlot name="in-article" />

        <section className="mb-4">
          <SectionHeading
            title="Or start from a theme"
            action={
              <ButtonLink href={routes.themes()} variant="secondary" arrow>
                All themes
              </ButtonLink>
            }
          />
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {themes.slice(0, 8).map((t) => (
              <li key={t.id}>
                <Link
                  href={routes.theme(t.slug)}
                  data-accent={t.accent}
                  className="wg-card wg-card-hover flex h-full items-center gap-3 p-4"
                >
                  <span
                    aria-hidden
                    className="grid size-10 flex-none place-items-center rounded-[var(--radius-inner)] bg-accent-50 text-[20px] leading-none"
                  >
                    {t.emoji}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-display text-[16px] font-semibold">{t.name}</span>
                    <span className="block text-[12px] text-ink-soft">{pluralise(t.n, 'place', 'places')}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </SiteFrame>
  );
}
