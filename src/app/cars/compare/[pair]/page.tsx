import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs } from '@/components/primitives';
import { countVerifiedFacts, getPublishedCars } from '@/lib/queries';
import { buildCarCompare, carsSectionIndexable, NOT_LISTED } from '@/lib/cars';
import { routes } from '@/lib/routes';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ pair: string }>;
  searchParams: Promise<{ diff?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pair } = await params;
  const cars = await getPublishedCars();
  const r = buildCarCompare(cars, pair, new Date());
  if ('error' in r) return { robots: { index: false, follow: false } };
  const names = r.models.map((m) => `${m.brandName} ${m.name}`);
  return {
    title: `${names.join(' vs ')}: specs side by side`,
    description: `${names.join(', ')} compared on checked specs from each manufacturer's own page. Differences are marked; no winner is picked.`,
    alternates: { canonical: `/cars/compare/${r.slug}` },
    robots: carsSectionIndexable(cars) ? undefined : { index: false, follow: true },
  };
}

/**
 * Car compare (roadmap §7, §11.10): 2–4 published models, a sticky header,
 * "show differences only" (?diff=1, a plain link: no script needed) and a
 * template summary that never names a winner.
 */
export default async function CarComparePage({ params, searchParams }: Props) {
  const [{ pair }, { diff }] = await Promise.all([params, searchParams]);
  const diffOnly = diff === '1';
  const cars = await getPublishedCars();
  const r = buildCarCompare(cars, pair, new Date(), { diffOnly });
  if ('error' in r) notFound();
  if (pair !== r.slug) permanentRedirect(`/cars/compare/${r.slug}${diffOnly ? '?diff=1' : ''}`);
  const [verifiedCount] = await Promise.all([countVerifiedFacts()]);
  const groups = [...new Set(r.rows.map((x) => x.group))];
  const names = r.models.map((m) => `${m.brandName} ${m.name}`);
  const base = routes.carCompare(r.models.map((m) => m.key));

  return (
    <SiteFrame verifiedCount={verifiedCount}>
      <div className="wg-shell py-10 md:py-14">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Electric cars', href: routes.cars() }, { label: names.join(' vs ') }]} />
        <h1 className="mt-5 font-display text-[30px] font-semibold tracking-[-0.02em] md:text-[40px]">{names.join(' vs ')}</h1>

        <section aria-label="Summary" className="mt-6 max-w-[72ch] rounded-[var(--radius-inner)] border border-accent-500/25 bg-accent-50/60 p-5 text-[16px] leading-[1.6]">
          {r.summary.map((s, i) => (
            <p key={i} className={i ? 'mt-1.5' : ''}>
              {s}
            </p>
          ))}
        </section>

        <p className="mt-6 text-[14px]">
          {diffOnly ? (
            <Link href={base} className="font-semibold underline underline-offset-2">Show all rows</Link>
          ) : (
            <Link href={`${base}?diff=1`} className="font-semibold underline underline-offset-2">Show differences only</Link>
          )}
        </p>

        <div className="mt-4 overflow-x-auto" role="region" aria-label="Comparison table" tabIndex={0}>
          <table className="w-full min-w-[640px] border-collapse text-left text-[15px]">
            <thead className="sticky top-0 z-10 bg-canvas">
              <tr className="border-b border-line">
                <th scope="col" className="wg-eyebrow w-[22%] py-3 pr-3 text-muted">Spec</th>
                {r.models.map((m) => (
                  <th key={m.id} scope="col" className="py-3 pr-3 font-display text-[16px]">
                    <Link href={m.path} className="underline-offset-2 hover:underline">
                      {m.brandName} {m.name}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g}>
                <tr>
                  <th colSpan={r.models.length + 1} scope="colgroup" className="wg-eyebrow pb-2 pt-6 text-accent-700">
                    {g}
                  </th>
                </tr>
                {r.rows
                  .filter((x) => x.group === g)
                  .map((row) => (
                    <tr key={row.label} className={`border-b border-line/60 align-top ${row.differs ? 'bg-accent-50/40' : ''}`}>
                      <th scope="row" className="py-3 pr-3 font-medium text-ink-soft">
                        {row.label}
                        {row.differs ? <span className="sr-only"> (differs)</span> : null}
                      </th>
                      {row.cells.map((c, i) => (
                        <td key={i} className="py-3 pr-3">
                          {c.empty ? <span className="text-muted">{NOT_LISTED}</span> : c.values.map((v) => <span key={v.factId} className="block">{v.text}</span>)}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            ))}
          </table>
          {r.rows.length === 0 && <p className="mt-4 text-ink-soft">{diffOnly ? 'No differences among the checked specs.' : 'No checked specs yet.'}</p>}
        </div>
        <p className="mt-6 text-[13px] text-muted">Sources and check dates for every value are on each model&apos;s page.</p>
      </div>
    </SiteFrame>
  );
}
