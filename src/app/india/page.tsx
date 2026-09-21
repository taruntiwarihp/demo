import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { CityCard } from '@/components/cards';
import { SectionHeading, Breadcrumbs } from '@/components/primitives';
import { AdSlot } from '@/components/AdSlot';
import { JsonLd, breadcrumbLd, itemListLd } from '@/lib/structured-data';
import { countVerifiedFacts, getCities, getPublishedStates, getThemes } from '@/lib/queries';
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
  const [states, cities, themes, verifiedCount] = await Promise.all([
    getPublishedStates(),
    getCities({ limit: 100 }),
    getThemes(),
    countVerifiedFacts(),
  ]);

  const byState = new Map(states.map((s) => [s.slug, cities.filter((c) => c.stateSlug === s.slug)]));

  return (
    <SiteFrame accent="brand" verifiedCount={verifiedCount}>
      <JsonLd
        data={[
          breadcrumbLd([{ label: 'India', href: '/india' }]),
          itemListLd(cities.map((c) => ({ name: c.name, url: routes.city(c.stateSlug, c.slug) }))),
        ]}
      />

      <section className="border-b border-line bg-accent-50/50">
        <div className="wg-shell py-10 md:py-16">
          <Breadcrumbs items={[{ label: 'India' }]} />
          <h1 className="mt-5 font-display text-[36px] font-semibold tracking-[-0.02em] md:text-[48px]">
            India, city by city
          </h1>
          <p className="mt-4 max-w-[62ch] text-[16px] leading-relaxed text-ink-soft md:text-[18px]">
            We publish a city only once its core places and food carry sources and dates. That is
            slower than a directory and it is the whole point —{' '}
            {pluralise(cities.length, 'city', 'cities')} live across{' '}
            {pluralise(states.length, 'state')}, with the rest in research.
          </p>
        </div>
      </section>

      <div className="wg-shell py-12 md:py-16">
        {states.map((state) => {
          const stateCities = byState.get(state.slug) ?? [];
          if (stateCities.length === 0) return null;

          return (
            <section key={state.id} className="mb-14 md:mb-20">
              <SectionHeading
                title={
                  <Link href={routes.state(state.slug)} className="hover:text-accent-700">
                    {state.name}
                  </Link>
                }
                meta={[state.bestSeason && `Best ${state.bestSeason.toLowerCase()}`, pluralise(stateCities.length, 'city', 'cities')]
                  .filter(Boolean)
                  .join(' · ')}
              />
              {state.blurb && (
                <p className="mb-7 max-w-[68ch] text-[15px] leading-relaxed text-ink-soft md:text-[17px]">
                  {state.blurb}
                </p>
              )}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {stateCities.map((c) => (
                  <CityCard key={c.id} city={c} />
                ))}
              </div>
            </section>
          );
        })}

        <AdSlot name="in-article" />

        <section>
          <SectionHeading title="Or start from a theme" />
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {themes.map((t) => (
              <li key={t.id}>
                <Link
                  href={routes.theme(t.slug)}
                  className="wg-card wg-card-hover flex h-full items-start gap-3 p-5"
                >
                  <span aria-hidden className="text-[22px] leading-none">
                    {t.emoji}
                  </span>
                  <span>
                    <span className="block font-display text-[18px] font-semibold">{t.name}</span>
                    {t.blurb && <span className="mt-1 block text-[13px] text-ink-soft">{t.blurb}</span>}
                    <span className="mt-2 block text-[12px] text-muted">{pluralise(t.n, 'entry', 'entries')}</span>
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
