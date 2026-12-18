import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs } from '@/components/primitives';
import { CarCard, ComingSoon } from '@/components/cars/CarParts';
import { countVerifiedFacts, getPublishedCars } from '@/lib/queries';
import { brandsOf, carsSectionIndexable, CARS_INDEX_MIN_MODELS, filterModels, parseCarFilters } from '@/lib/cars';
import { routes } from '@/lib/routes';

export const dynamic = 'force-dynamic';

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata(): Promise<Metadata> {
  const cars = await getPublishedCars();
  return {
    title: 'Electric cars in India: checked specs',
    description: 'Electric cars sold in India with specs from each manufacturer\'s own specification page: claimed range with its test cycle, battery, charging, safety rating and ex-showroom price, each with its source and check date.',
    alternates: { canonical: routes.cars() },
    // The section stays out of search until enough models are published (roadmap §7).
    robots: carsSectionIndexable(cars) ? undefined : { index: false, follow: true },
  };
}

const PRICES = [10, 15, 20, 30, 50, 100];
const RANGES = [200, 300, 400, 500];

/** /cars (roadmap §11.10): filters and result cards. "Coming soon" with nothing published. */
export default async function CarsHub({ searchParams }: Props) {
  const [verifiedCount, cars, sp] = await Promise.all([countVerifiedFacts(), getPublishedCars(), searchParams]);
  const now = new Date();
  const f = parseCarFilters(sp);
  const list = filterModels(cars, f, now);
  const brands = brandsOf(cars);
  const bodies = [...new Set(cars.models.map((m) => m.bodyType).filter((b): b is string => !!b))].sort();

  return (
    <SiteFrame verifiedCount={verifiedCount}>
      <div className="wg-shell py-10 md:py-14">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Electric cars' }]} />
        <h1 className="mt-5 font-display text-[34px] font-semibold tracking-[-0.02em] md:text-[44px]">Electric cars in India</h1>
        <p className="mt-2 max-w-[64ch] text-[16px] text-ink-soft">
          Specs from each manufacturer&apos;s own specification page, every one with its source and the date it was checked.
          Claimed ranges name their test cycle. FactTrail does not rank cars or pick a winner.
        </p>

        {cars.models.length === 0 ? (
          <ComingSoon />
        ) : (
          <>
            <form action={routes.cars()} method="get" className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end" aria-label="Filter electric cars">
              <label className="flex flex-col gap-1.5 text-[14px] font-medium">
                Brand
                <select name="brand" defaultValue={f.brand ?? ''} className="rounded-lg border border-line bg-white px-3 py-2">
                  <option value="">Any</option>
                  {brands.map((b) => (
                    <option key={b.slug} value={b.slug}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              {bodies.length > 0 && (
                <label className="flex flex-col gap-1.5 text-[14px] font-medium">
                  Body type
                  <select name="body" defaultValue={f.body ?? ''} className="rounded-lg border border-line bg-white px-3 py-2">
                    <option value="">Any</option>
                    {bodies.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1.5 text-[14px] font-medium">
                Ex-showroom price
                <select name="price" defaultValue={f.priceMaxLakh ? String(f.priceMaxLakh) : ''} className="rounded-lg border border-line bg-white px-3 py-2">
                  <option value="">Any</option>
                  {PRICES.map((p) => (
                    <option key={p} value={p}>
                      Under ₹{p} lakh
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-[14px] font-medium">
                Claimed range
                <select name="range" defaultValue={f.rangeMinKm ? String(f.rangeMinKm) : ''} className="rounded-lg border border-line bg-white px-3 py-2">
                  <option value="">Any</option>
                  {RANGES.map((r) => (
                    <option key={r} value={r}>
                      {r} km or more
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className="rounded-lg bg-ink px-4 py-2 text-[14px] font-semibold text-white">
                Show cars
              </button>
            </form>
            <p className="mt-3 text-[13px] text-muted">
              A price or range filter shows only cars whose figure has been checked. Powertrain: electric only for now.
            </p>

            <p className="mt-6 text-[14px] text-ink-soft">
              {list.length} of {cars.models.length} model{cars.models.length === 1 ? '' : 's'}
            </p>
            <ul className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((m) => (
                <li key={m.id}>
                  <CarCard m={m} now={now} />
                </li>
              ))}
            </ul>
            {cars.models.length < CARS_INDEX_MIN_MODELS && (
              <p className="mt-8 text-[13px] text-muted">This section is new and still growing.</p>
            )}
            {brands.length > 0 && (
              <nav aria-label="Brands" className="mt-10 flex flex-wrap gap-2">
                {brands.map((b) => (
                  <Link key={b.slug} href={routes.carBrand(b.slug)} className="rounded-full border border-line px-3 py-1 text-[14px] hover:border-ink-soft">
                    {b.name} ({b.models})
                  </Link>
                ))}
              </nav>
            )}
          </>
        )}
      </div>
    </SiteFrame>
  );
}
