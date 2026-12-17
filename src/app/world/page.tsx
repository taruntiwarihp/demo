import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs } from '@/components/primitives';
import { WorldMap } from '@/components/map/WorldMap';
import { countVerifiedFacts, getWorldOverview } from '@/lib/queries';
import { routes } from '@/lib/routes';
import { CONTINENT_ORDER, continentName } from '@/lib/geo-format';
import { pluralise } from '@/lib/format';

/**
 * /world (2.0 roadmap §11.2): list and map side by side. Desktop: the list on
 * the left, the map on the right. Phones: the map, then the list, with each
 * continent folded so the page stays short.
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
  const [{ countries, covered, packed }, verifiedCount] = await Promise.all([getWorldOverview(), countVerifiedFacts()]);

  const byContinent = new Map<string, typeof countries>();
  for (const c of countries) {
    const key = c.continent ?? 'Other';
    if (!byContinent.has(key)) byContinent.set(key, []);
    byContinent.get(key)!.push(c);
  }
  const continents = [
    ...CONTINENT_ORDER.filter((k) => byContinent.has(k)),
    ...[...byContinent.keys()].filter((k) => !CONTINENT_ORDER.includes(k)),
  ];

  return (
    <SiteFrame accent="brand" verifiedCount={verifiedCount}>
      <section className="border-b border-line bg-accent-50/50">
        <div className="wg-shell py-10 md:py-14">
          <Breadcrumbs items={[{ label: 'World' }]} />
          <h1 className="mt-5 font-display text-[36px] font-semibold tracking-[-0.02em] md:text-[48px]">
            The world, place by place
          </h1>
          <p className="mt-4 max-w-[64ch] text-[16px] leading-relaxed text-ink-soft md:text-[18px]">
            Full guides for {pluralise(covered.length, 'city', 'cities')} so far, every fact sourced and dated.
            Every other country, and every city above 15,000 people, has a place card with basic facts
            from GeoNames until we cover it.
          </p>
        </div>
      </section>

      <div className="wg-shell py-10 md:py-12">
        <div className="grid overflow-hidden rounded-[var(--radius-inner)] border border-line bg-surface lg:h-[680px] lg:grid-cols-[400px_minmax(0,1fr)]">
          <div className="lg:order-2 lg:h-full">
            <WorldMap packed={packed} label="the world" className="h-[360px] sm:h-[440px] lg:h-full" />
          </div>

          <div className="border-t border-line lg:order-1 lg:overflow-y-auto lg:border-r lg:border-t-0">
            <section className="p-4 md:p-5" aria-labelledby="world-guides">
              <h2 id="world-guides" className="font-display text-[20px] font-semibold">
                Full guides
              </h2>
              <ul className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-1">
                {covered.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={routes.place(c.countrySlug, c.regionSlug, c.citySlug)}
                      className="flex items-center gap-2.5 rounded-xl border border-accent-500/40 bg-accent-50 p-2.5 hover:border-accent-500"
                    >
                      <span aria-hidden className="size-2.5 flex-none rounded-full bg-[#FF5A36]" />
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-semibold">{c.name}</span>
                        <span className="block truncate text-[12px] text-ink-soft">{c.regionLabel}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <section className="border-t border-line p-4 md:p-5" aria-labelledby="world-countries">
              <h2 id="world-countries" className="font-display text-[20px] font-semibold">
                Countries
              </h2>
              <p className="mt-1 text-[13px] text-ink-soft">{countries.length} countries and territories (GeoNames)</p>
              {continents.map((k, i) => {
                const list = byContinent.get(k)!;
                return (
                  <details key={k} open={i === 0} className="group mt-3 border-t border-line pt-3">
                    <summary className="cursor-pointer list-none text-[15px] font-semibold marker:hidden">
                      <span aria-hidden className="mr-1.5 inline-block transition-transform group-open:rotate-90">›</span>
                      {continentName(k)} <span className="font-normal text-muted">({list.length})</span>
                    </summary>
                    <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 lg:grid-cols-1">
                      {list.map((c) => (
                        <li key={c.id} className="min-w-0">
                          <Link
                            href={routes.country(c.slug)}
                            className="block truncate text-[14px] text-ink hover:text-accent-700 hover:underline"
                          >
                            {c.name}
                            {c.covered && <span className="ml-1.5 text-[12px] font-semibold text-accent-700">· guides</span>}
                          </Link>
                          {c.capital && <span className="block truncate text-[12px] text-muted">{c.capital}</span>}
                        </li>
                      ))}
                    </ul>
                  </details>
                );
              })}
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
