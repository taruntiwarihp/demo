import Link from 'next/link';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs } from '@/components/primitives';
import { countVerifiedFacts, getPublishedCorpus } from '@/lib/queries';
import { pairSlug, suggestedPairs } from '@/lib/compare';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Compare cities and places',
  description: 'Put two FactTrail cities, or two places of the same kind, side by side. Every cell is a checked fact with its source.',
  alternates: { canonical: '/compare' },
};

interface Props {
  searchParams: Promise<{ a?: string; b?: string }>;
}

const SLUG = /^[a-z0-9-]{1,96}$/;

export default async function ComparePicker({ searchParams }: Props) {
  const { a, b } = await searchParams;
  if (a && b && SLUG.test(a) && SLUG.test(b) && a !== b) redirect(`/compare/${pairSlug(a, b)}`);

  const [verifiedCount, corpus] = await Promise.all([countVerifiedFacts(), getPublishedCorpus()]);
  const pairs = suggestedPairs(corpus);
  const cityPairs = pairs.filter((p) => p.kind === 'city').slice(0, 6);
  const entityPairs = pairs.filter((p) => p.kind === 'entity').slice(0, 6);
  const options = (
    <>
      <optgroup label="Cities">
        {corpus.cities.map((c) => (
          <option key={`c${c.id}`} value={c.slug}>
            {c.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="Places, food and culture">
        {corpus.entities.map((e) => (
          <option key={`e${e.id}`} value={e.slug}>
            {e.name}
          </option>
        ))}
      </optgroup>
    </>
  );

  return (
    <SiteFrame verifiedCount={verifiedCount}>
      <div className="mx-auto w-full max-w-[760px] px-5 py-10 md:py-14">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Compare' }]} />
        <h1 className="mt-5 font-display text-[34px] font-semibold tracking-[-0.02em] md:text-[44px]">Compare</h1>
        <p className="mt-2 text-[16px] text-ink-soft">
          Two cities, or two places of the same kind, side by side. Gaps say &quot;Not verified yet&quot;. FactTrail never picks a winner.
        </p>

        <form action="/compare" method="get" className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto_1fr_auto] sm:items-end">
          <label className="flex flex-col gap-1.5 text-[14px] font-medium">
            First
            <select name="a" required defaultValue="" className="min-h-12 rounded-full border border-line bg-surface px-4 text-[16px]">
              <option value="" disabled>
                Choose…
              </option>
              {options}
            </select>
          </label>
          <span className="hidden pb-3 text-center text-muted sm:block">vs</span>
          <label className="flex flex-col gap-1.5 text-[14px] font-medium">
            Second
            <select name="b" required defaultValue="" className="min-h-12 rounded-full border border-line bg-surface px-4 text-[16px]">
              <option value="" disabled>
                Choose…
              </option>
              {options}
            </select>
          </label>
          <button type="submit" className="min-h-12 rounded-full bg-accent-500 px-6 text-[16px] font-semibold text-ink">
            Compare
          </button>
        </form>

        {[{ title: 'Cities', list: cityPairs }, { title: 'Places of the same kind', list: entityPairs }].map((g) =>
          g.list.length ? (
            <section key={g.title} className="mt-10">
              <h2 className="font-display text-[22px] font-semibold">{g.title}</h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {g.list.map((p) => (
                  <li key={p.slug}>
                    <Link href={`/compare/${p.slug}`} className="wg-card wg-card-hover flex min-h-14 items-center justify-between gap-3 p-4 text-[16px] font-medium">
                      {p.label}
                      <span className="text-[13px] font-normal text-muted">{p.factRows} shared</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
      </div>
    </SiteFrame>
  );
}
