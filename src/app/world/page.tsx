import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs } from '@/components/primitives';
import { WorldMap } from '@/components/map/WorldMap';
import { SmartImage } from '@/components/SmartImage';
import { CountryList, type CountryRow } from '@/components/world/CountryList';
import { countVerifiedFacts, getPreviewCountries, getWorldOverview } from '@/lib/queries';
import { routes } from '@/lib/routes';
import { CONTINENT_ORDER, continentName } from '@/lib/geo-format';
import { pluralise } from '@/lib/format';

/**
 * /world (2.0 roadmap §11.2): list and map side by side. Desktop: the list on
 * the left, the map on the right. Phones: the map first, then the list in a
 * sheet that overlaps its lower edge, with each continent folded.
 *
 * noindex for now: almost every link here is a place card (itself noindex),
 * and §15 keeps the noindex flag and sitemap membership in step. Index it when
 * the first country after India has published guides.
 *
 * Rendered per request (the data is cached in memory for 10 minutes): a static
 * build would read the gazetteer columns from whatever database the build
 * points at, before its migration has run.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'World — every country, and the cities we cover',
  description:
    'Every country and every city above 15,000 people. Full, sourced guides where we have them; a place card with basic facts everywhere else.',
  alternates: { canonical: routes.world() },
  robots: { index: false, follow: true },
};

export default async function WorldPage() {
  const [{ countries, covered, packed }, adding, verifiedCount] = await Promise.all([
    getWorldOverview(),
    getPreviewCountries(),
    countVerifiedFacts(),
  ]);
  const addingSlugs = new Set(adding.map((a) => a.slug));

  const byContinent = new Map<string, CountryRow[]>();
  for (const c of countries) {
    const key = c.continent ?? 'Other';
    if (!byContinent.has(key)) byContinent.set(key, []);
    byContinent.get(key)!.push({
      id: c.id,
      slug: c.slug,
      name: c.name,
      capital: c.capital,
      status: c.covered ? 'guides' : addingSlugs.has(c.slug) ? 'checking' : null,
      href: routes.country(c.slug),
    });
  }
  const continents = [
    ...CONTINENT_ORDER.filter((k) => byContinent.has(k)),
    ...[...byContinent.keys()].filter((k) => !CONTINENT_ORDER.includes(k)),
  ];
  const groups = continents.map((k) => ({ key: k, label: continentName(k), rows: byContinent.get(k)! }));

  return (
    <SiteFrame accent="brand" verifiedCount={verifiedCount}>
      <section className="border-b border-line">
        <div className="wg-shell py-9 md:py-12">
          <Breadcrumbs items={[{ label: 'World' }]} />
          <h1 className="mt-4 font-display text-[36px] font-semibold leading-[1.05] tracking-[-0.025em] md:text-[52px]">
            The world, place by place
          </h1>
          <p className="mt-4 max-w-[62ch] text-[16px] leading-relaxed text-ink-soft md:text-[18px]">
            Full guides for {pluralise(covered.length, 'city', 'cities')} so far, every fact sourced and dated.
            Every other country, and every city above 15,000 people, has a place card with basic facts
            from GeoNames until we cover it.
          </p>
          <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3">
            <div>
              <dt className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Full guides</dt>
              <dd className="font-display text-[26px] font-semibold">{covered.length}</dd>
            </div>
            {adding.length > 0 && (
              <div>
                <dt className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Countries being added</dt>
                <dd className="font-display text-[26px] font-semibold">{adding.length}</dd>
              </div>
            )}
            <div>
              <dt className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Countries and territories</dt>
              <dd className="font-display text-[26px] font-semibold">{countries.length}</dd>
            </div>
          </dl>
        </div>
      </section>

      {adding.length > 0 && (
        <section className="wg-shell pt-10 md:pt-12" aria-labelledby="adding-heading">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <h2 id="adding-heading" className="font-display text-[24px] font-semibold tracking-[-0.015em] md:text-[28px]">
              Beyond India: being added now
            </h2>
            <p className="text-[13px] text-ink-soft">Places being checked. Full pages come once every fact has a source and a date.</p>
          </div>
          <ul className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pb-2 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 md:pb-0">
            {adding.map((a) => (
              <li key={a.slug} className="group wg-card wg-card-hover relative w-[72%] flex-none snap-start overflow-hidden md:w-auto">
                <div className="relative aspect-[4/3] overflow-hidden bg-sunk">
                  <div className="size-full transition-transform duration-200 ease-out group-hover:scale-[1.03] motion-reduce:transition-none">
                    <SmartImage image={a.image} alt={a.image?.alt ?? a.name} placeholderLabel={a.name} sizes="(max-width: 768px) 72vw, 300px" className="size-full" />
                  </div>
                  <div className="wg-scrim" aria-hidden />
                  <p className="absolute inset-x-0 bottom-0 p-4">
                    <Link
                      href={routes.country(a.slug)}
                      className="font-display text-[24px] font-semibold text-canvas after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent-500"
                    >
                      {a.name}
                    </Link>
                  </p>
                </div>
                <div className="p-4">
                  <p className="truncate text-[14px] text-ink">{a.topCities.join(' · ')}</p>
                  <p className="mt-1 text-[12.5px] font-medium text-warn">
                    {pluralise(a.places, 'place', 'places')} being checked
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="wg-shell py-10 md:py-12">
        <div className="lg:grid lg:h-[720px] lg:grid-cols-[400px_minmax(0,1fr)] lg:overflow-hidden lg:rounded-[var(--radius-card)] lg:border lg:border-line lg:bg-surface">
          <div className="-mx-5 overflow-hidden md:mx-0 md:rounded-[var(--radius-card)] md:border md:border-line lg:order-2 lg:h-full lg:rounded-none lg:border-0">
            <WorldMap packed={packed} label="the world" className="h-[62vh] max-h-[560px] min-h-[360px] lg:h-full lg:max-h-none" />
          </div>

          {/* Phones: a sheet that overlaps the map's lower edge. Desktop: the left panel. */}
          <div className="relative z-10 -mx-5 -mt-6 rounded-t-[var(--radius-sheet)] border-t border-line bg-surface px-5 pb-6 shadow-[0_-8px_24px_-12px_rgb(26_20_16/0.25)] md:mx-0 md:mt-4 md:rounded-[var(--radius-sheet)] md:border lg:order-1 lg:m-0 lg:overflow-y-auto lg:rounded-none lg:border-0 lg:border-r lg:px-0 lg:pb-0 lg:shadow-none">
            <div aria-hidden className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line-strong md:hidden" />
            <section className="pt-4 md:p-5" aria-labelledby="world-guides">
              <h2 id="world-guides" className="font-display text-[20px] font-semibold">
                Full guides
              </h2>
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1">
                {covered.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={routes.place(c.countrySlug, c.regionSlug, c.citySlug)}
                      className="flex min-h-12 items-center gap-2.5 rounded-[var(--radius-inner)] border border-line bg-canvas p-2.5 transition-colors hover:border-accent-500"
                    >
                      <span aria-hidden className="size-2.5 flex-none rounded-full bg-[#FF5A36] ring-2 ring-white" />
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-semibold">{c.name}</span>
                        <span className="block truncate text-[12px] text-ink-soft">{c.regionLabel}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <section className="mt-6 border-t border-line pt-5 md:mt-0 md:p-5" aria-labelledby="world-countries">
              <h2 id="world-countries" className="font-display text-[20px] font-semibold">
                Countries
              </h2>
              <p className="mt-1 text-[13px] text-ink-soft">{countries.length} countries and territories (GeoNames)</p>
              <CountryList groups={groups} />
            </section>
          </div>
        </div>

        <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-ink-soft" aria-label="Map key">
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-3 rounded-full border-2 border-white bg-[#FF5A36] shadow" /> Full guide
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-2.5 rounded-full bg-[#0F766E]" /> National capital
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden className="size-2 rounded-full bg-[#57534E]" /> Large city (a million people, or a regional capital over 500,000)
          </li>
        </ul>
      </div>
    </SiteFrame>
  );
}
