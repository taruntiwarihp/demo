import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs } from '@/components/primitives';
import { CarCard } from '@/components/cars/CarParts';
import { countVerifiedFacts, getPublishedCars } from '@/lib/queries';
import { carsSectionIndexable } from '@/lib/cars';
import { routes } from '@/lib/routes';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ brand: string }>;
}

/** Published models of one brand. A brand with none is a 404: drafts are never public. */
async function load(brand: string) {
  const cars = await getPublishedCars();
  const models = cars.models.filter((m) => m.brandSlug === brand);
  return models.length ? { cars, models, name: models[0]!.brandName } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { brand } = await params;
  const r = await load(brand);
  if (!r) return { robots: { index: false, follow: false } };
  return {
    title: `${r.name} electric cars: checked specs`,
    description: `${r.name} electric cars sold in India, with specs from ${r.name}'s own specification pages, each with its source and check date.`,
    alternates: { canonical: routes.carBrand(brand) },
    robots: carsSectionIndexable(r.cars) ? undefined : { index: false, follow: true },
  };
}

export default async function CarBrandPage({ params }: Props) {
  const { brand } = await params;
  const r = await load(brand);
  if (!r) notFound();
  const [verifiedCount] = await Promise.all([countVerifiedFacts()]);
  const now = new Date();
  return (
    <SiteFrame verifiedCount={verifiedCount}>
      <div className="wg-shell py-10 md:py-14">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Electric cars', href: routes.cars() }, { label: r.name }]} />
        <h1 className="mt-5 font-display text-[34px] font-semibold tracking-[-0.02em] md:text-[44px]">{r.name} electric cars</h1>
        <p className="mt-2 max-w-[64ch] text-[16px] text-ink-soft">
          {r.models.length} model{r.models.length === 1 ? '' : 's'} with specs from {r.name}&apos;s own specification pages.
        </p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {r.models.map((m) => (
            <li key={m.id}>
              <CarCard m={m} now={now} />
            </li>
          ))}
        </ul>
      </div>
    </SiteFrame>
  );
}
