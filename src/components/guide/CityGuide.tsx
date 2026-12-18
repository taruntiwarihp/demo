import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { SmartImage } from '@/components/SmartImage';
import { EntityCard, CityCard } from '@/components/cards';
import { AskPanel } from '@/components/ask/AskPanel';
import { SectionHeading, HeroBreadcrumbs, AnswerBox, EmptyState, PillLink } from '@/components/primitives';
import { AdSlot } from '@/components/AdSlot';
import { JsonLd, breadcrumbLd, cityLd } from '@/lib/structured-data';
import { countVerifiedFacts, getCities, getEntityCards, getMapPoints, type getCity } from '@/lib/queries';
import { PlacesMap } from '@/components/map/PlacesMap';
import { InPageTabs } from '@/components/InPageTabs';
import { CATEGORY_META, routes, type Category } from '@/lib/routes';
import { pluralise } from '@/lib/format';
import { utcOffset } from '@/lib/geo-format';

/**
 * A published city's guide page. Shared by /india/[state]/[city] and
 * /[country]/[region]/[city] (Phase 4 wave 1); for India every URL and label
 * is what it was before. A city outside India also shows its local currency
 * and time zone (GeoNames), so no page there reads as if prices were in rupees.
 */
export type CityRow = NonNullable<Awaited<ReturnType<typeof getCity>>>;

export function cityGuideMetadata(city: CityRow): Metadata {
  return {
    title: `${city.name} travel guide — places, food and culture`,
    description: city.blurb ?? `What to see and where to eat in ${city.name}, sourced and dated.`,
    alternates: { canonical: routes.city(city.stateSlug, city.slug, city.countrySlug) },
    openGraph: {
      title: `${city.name} · FactTrail`,
      description: city.blurb ?? undefined,
      type: 'article',
    },
  };
}

export async function CityGuide({ city }: { city: CityRow }) {
  const [top, alsoIn, verifiedCount, mapPoints] = await Promise.all([
    getEntityCards({ cityId: city.id, limit: 8 }),
    getCities({ stateId: city.stateId, limit: 6, country: city.countrySlug }),
    countVerifiedFacts(),
    getMapPoints({ cityId: city.id }),
  ]);

  const liveCategories = (Object.keys(CATEGORY_META) as Category[]).filter(
    (c) => city.counts[c] > 0,
  );

  return (
    <SiteFrame accent="brand" verifiedCount={verifiedCount}>
      <JsonLd
        data={[
          breadcrumbLd([
            { label: city.countryName, href: routes.country(city.countrySlug) },
            { label: city.stateName, href: routes.state(city.stateSlug, city.countrySlug) },
            { label: city.name, href: routes.city(city.stateSlug, city.slug, city.countrySlug) },
          ]),
          cityLd(city),
        ]}
      />

      {/* ── hero ────────────────────────────────────────────────────────── */}
      <section className="relative min-h-[340px] overflow-hidden md:min-h-[440px]">
        <div className="absolute inset-0">
          <SmartImage
            image={city.image}
            alt={city.name}
            placeholderLabel={`${city.name} — city hero`}
            sizes="100vw"
            priority
            duotone={false}
            className="size-full"
          />
        </div>
        <div className="wg-mesh" aria-hidden />
        <div className="wg-scrim" aria-hidden />

        <div className="wg-shell relative flex min-h-[340px] flex-col justify-end pb-10 pt-24 md:min-h-[440px] md:pb-14">
          <HeroBreadcrumbs
            items={[
              { label: city.countryName, href: routes.country(city.countrySlug) },
              { label: city.regionLabel, href: routes.state(city.stateSlug, city.countrySlug) },
              { label: city.name },
            ]}
          />
          <h1 className="mt-4 font-display text-[36px] font-semibold tracking-[-0.02em] text-canvas md:text-[56px]">
            {city.name}
          </h1>
          {city.blurb && (
            <p className="mt-3 max-w-[64ch] text-[16px] leading-relaxed text-canvas/85 md:text-[18px]">
              {city.blurb}
            </p>
          )}
        </div>
      </section>

      <InPageTabs
        label={`Sections of the ${city.name} guide`}
        items={[
          { id: 'cover', label: 'Overview', show: liveCategories.length > 0 },
          { id: 'top-picks', label: 'Top picks', show: top.length > 0 },
          { id: 'map', label: 'Map', show: mapPoints.length > 1 },
          { id: 'neighbourhoods', label: 'Neighbourhoods', show: city.neighbourhoods.length > 0 },
          { id: 'nearby-cities', label: `More in ${city.stateName}`, show: alsoIn.some((c) => c.id !== city.id) },
        ]}
      />

      <div className="wg-shell py-12 md:py-16">
        {city.intro && (
          <div className="mb-12 max-w-[72ch]">
            <AnswerBox>{city.intro}</AnswerBox>
          </div>
        )}

        <div className="mb-12 flex max-w-[72ch] flex-wrap items-center gap-3">
          <div className="w-full sm:w-auto">
            <AskPanel
              ctx={`c:${city.id}`}
              subject={city.name}
              suggestions={[`What to see in ${city.name}`, `Vegetarian food in ${city.name}`, `Best time to visit ${city.name}`, `Plan 2 days in ${city.name}`]}
            />
          </div>
          <Link href={`/plan?d=${city.slug}`} className="text-[14px] font-medium text-ink-soft underline underline-offset-2 hover:text-accent-700">
            Plan a trip to {city.name}
          </Link>
        </div>

        {city.countrySlug !== 'india' && <LocalBasics city={city} />}

        {/* ── category cards ────────────────────────────────────────────── */}
        {liveCategories.length > 0 ? (
          <section id="cover" className="mb-14 scroll-mt-32">
            <SectionHeading title={`What we cover in ${city.name}`} />
            <div className="grid gap-4 sm:grid-cols-2">
              {liveCategories.map((cat) => (
                <CategoryPanel
                  key={cat}
                  category={cat}
                  count={city.counts[cat]}
                  cityName={city.name}
                  href={routes.category(city.stateSlug, city.slug, cat, city.countrySlug)}
                />
              ))}
            </div>
          </section>
        ) : (
          <EmptyState
            title={`${city.name} is still in research`}
            body="We have the city in the pipeline but nothing is published yet — an entry appears only once its facts carry a source and a date."
            action={<PillLink href={routes.country(city.countrySlug)} variant="outline">Browse live cities</PillLink>}
          />
        )}

        {/* ── top picks ─────────────────────────────────────────────────── */}
        {top.length > 0 && (
          <section id="top-picks" className="mb-14 scroll-mt-32">
            <SectionHeading
              title="Top picks"
              meta={`${pluralise(top.length, 'entry', 'entries')}, ranked by how often people look for them`}
            />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {top.map((e, i) => (
                <EntityCard key={e.id} entity={e} priority={i < 4} />
              ))}
            </div>
          </section>
        )}

        {/* ── on the map ────────────────────────────────────────────────── */}
        {mapPoints.length > 1 && (
          <section id="map" className="mb-14 scroll-mt-32">
            <SectionHeading title="On the map" meta={`Every place we cover in ${city.name}`} />
            <PlacesMap points={mapPoints} label={city.name} />
          </section>
        )}

        <AdSlot name="in-article" />

        {/* ── neighbourhoods ────────────────────────────────────────────── */}
        {city.neighbourhoods.length > 0 && (
          <section id="neighbourhoods" className="mb-14 scroll-mt-32">
            <SectionHeading title="Neighbourhoods" meta="Where the entries above actually are" />
            <ul className="flex flex-wrap gap-2">
              {city.neighbourhoods.map((n) => (
                <li key={n}>
                  <Link href={routes.search(`${n} ${city.name}`)} className="wg-chip hover:border-accent-500">
                    {n}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ── also in state ─────────────────────────────────────────────── */}
        {alsoIn.filter((c) => c.id !== city.id).length > 0 && (
          <section id="nearby-cities" className="scroll-mt-32">
            <SectionHeading title={`Also in ${city.stateName}`} />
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

/** Currency and local time for a city outside India, from the gazetteer (cited). */
function LocalBasics({ city }: { city: CityRow }) {
  const items = [
    city.currencyCode ? { label: 'Local currency', value: `${city.currencyCode}${city.currencyName ? ` (${city.currencyName})` : ''}` } : null,
    city.timezone ? { label: 'Local time', value: `${city.timezone} · ${utcOffset(city.timezone)}` } : null,
  ].filter((x): x is { label: string; value: string } => x !== null);
  if (!items.length) return null;
  return (
    <section aria-label={`${city.name} basics`} className="mb-12">
      <dl className="flex flex-wrap gap-3">
        {items.map((i) => (
          <div key={i.label} className="wg-card px-4 py-3">
            <dt className="wg-eyebrow text-muted">{i.label}</dt>
            <dd className="mt-1 text-[15px] font-semibold">{i.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[12px] text-ink-soft">
        Source: GeoNames gazetteer (CC BY 4.0). Prices on this guide are in the local currency, never in rupees.
      </p>
    </section>
  );
}

function CategoryPanel({
  category,
  count,
  cityName,
  href,
}: {
  category: Category;
  count: number;
  cityName: string;
  href: string;
}) {
  const meta = CATEGORY_META[category];
  const gradients: Record<Category, string> = {
    places: 'linear-gradient(160deg,#E6FAF7,#0FB5A0 150%)',
    food: 'linear-gradient(160deg,#FFEEE9,#FF5A36 150%)',
    culture: 'linear-gradient(160deg,#F8ECFF,#A855F7 150%)',
    experiences: 'linear-gradient(160deg,#FFF7DB,#EAB308 150%)',
  };
  const colours: Record<Category, string> = {
    places: '#00806F',
    food: '#C42B0C',
    culture: '#7422C4',
    experiences: '#A16207',
  };

  return (
    <Link
      href={href}
      className="wg-card-hover group flex min-h-[180px] flex-col justify-between rounded-[var(--radius-plate)] border border-line p-6 transition"
      style={{ background: gradients[category] }}
    >
      <div>
        <p className="wg-eyebrow" style={{ color: colours[category] }}>
          {meta.label}
        </p>
        <h3
          className="mt-2 font-display text-[26px] font-semibold tracking-[-0.02em] md:text-[30px]"
          style={{ color: colours[category] }}
        >
          {meta.verb} {cityName}
        </h3>
      </div>
      <p className="mt-6 flex items-center gap-2 text-[14px] font-semibold" style={{ color: colours[category] }}>
        {pluralise(count, 'entry', 'entries')}
        <span aria-hidden className="transition-transform group-hover:translate-x-1">
          →
        </span>
      </p>
    </Link>
  );
}
