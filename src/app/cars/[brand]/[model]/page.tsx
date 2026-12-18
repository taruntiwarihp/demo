import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs } from '@/components/primitives';
import { PriceChip, SourceLine } from '@/components/cars/CarParts';
import { countVerifiedFacts, getPublishedCars } from '@/lib/queries';
import { carsSectionIndexable, liveCarFacts, specTable } from '@/lib/cars';
import { routes } from '@/lib/routes';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ brand: string; model: string }>;
}

/** A published model only. A draft, or a slug that does not exist, is a 404. */
async function load(brand: string, model: string) {
  const cars = await getPublishedCars();
  const m = cars.models.find((x) => x.brandSlug === brand && x.slug === model);
  return m ? { cars, m } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { brand, model } = await params;
  const r = await load(brand, model);
  if (!r) return { robots: { index: false, follow: false } };
  const name = `${r.m.brandName} ${r.m.name}`;
  return {
    title: `${name} specs: range, battery, charging, price`,
    description: `${name}: specs from ${r.m.brandName}'s own specification page, each with its source and check date. Claimed range with its test cycle.`,
    alternates: { canonical: r.m.path },
    robots: carsSectionIndexable(r.cars) ? undefined : { index: false, follow: true },
  };
}

/**
 * Model page (roadmap §11.10): a spec table grouped by Battery & range ·
 * Charging · Performance · Safety · Dimensions · Warranty · Price, every row
 * with its source and check date, and "Available in" chips with price ranges.
 */
export default async function CarModelPage({ params }: Props) {
  const { brand, model } = await params;
  const r = await load(brand, model);
  if (!r) notFound();
  const { m, cars } = r;
  const now = new Date();
  const [verifiedCount] = await Promise.all([countVerifiedFacts()]);
  const groups = specTable(m, now);
  const name = `${m.brandName} ${m.name}`;
  const n = liveCarFacts(m, now).length;
  const others = cars.models.filter((x) => x.id !== m.id).slice(0, 3);

  return (
    <SiteFrame verifiedCount={verifiedCount}>
      <div className="wg-shell py-10 md:py-14">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Electric cars', href: routes.cars() },
            { label: m.brandName, href: routes.carBrand(m.brandSlug) },
            { label: m.name },
          ]}
        />
        <h1 className="mt-5 font-display text-[34px] font-semibold tracking-[-0.02em] md:text-[44px]">{name}</h1>
        <p className="mt-2 max-w-[64ch] text-[16px] text-ink-soft">
          {n} checked spec{n === 1 ? '' : 's'} from {m.brandName}&apos;s own specification page. Each row shows its source and the date it
          was checked. Claimed ranges are certified test figures, not real-world range.
        </p>

        {m.availability.length > 0 && (
          <section aria-label="Available in" className="mt-6 flex flex-wrap items-center gap-2">
            <span className="wg-eyebrow text-muted">Available in</span>
            {m.availability.map((a) => (
              <PriceChip key={a.factId} a={a} />
            ))}
          </section>
        )}

        {groups.length === 0 ? (
          <p className="mt-8 text-ink-soft">No spec of this model has been checked yet.</p>
        ) : (
          <div className="mt-8 overflow-x-auto" role="region" aria-label="Specifications" tabIndex={0}>
            <table className="w-full min-w-[560px] border-collapse text-left text-[15px]">
              <thead className="sticky top-0 z-10 bg-canvas">
                <tr className="border-b border-line">
                  <th scope="col" className="wg-eyebrow w-[30%] py-3 pr-3 text-muted">Spec</th>
                  <th scope="col" className="wg-eyebrow py-3 pr-3 text-muted">Value</th>
                  <th scope="col" className="wg-eyebrow w-[32%] py-3 text-muted">Source</th>
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g.group}>
                  <tr>
                    <th colSpan={3} scope="colgroup" className="wg-eyebrow pb-2 pt-6 text-accent-700">
                      {g.group}
                    </th>
                  </tr>
                  {g.rows.map((row) => (
                    <tr key={row.factId} className="border-b border-line/60 align-top">
                      <th scope="row" className="py-3 pr-3 font-medium text-ink-soft">
                        {row.label}
                        {row.variant ? <span className="block text-[13px] font-normal text-muted">{row.variant}</span> : null}
                      </th>
                      <td className="py-3 pr-3">{row.value}</td>
                      <td className="py-3">
                        <SourceLine sources={row.sources} verifiedAt={row.verifiedAt} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}

        {others.length > 0 && (
          <section className="mt-10" aria-labelledby="compare-heading">
            <h2 id="compare-heading" className="font-display text-[22px] font-semibold">
              Compare {m.name} with
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {others.map((o) => (
                <li key={o.id}>
                  <Link href={routes.carCompare([m.key, o.key])} className="rounded-full border border-line px-3 py-1 text-[14px] hover:border-ink-soft">
                    {o.brandName} {o.name}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </SiteFrame>
  );
}
