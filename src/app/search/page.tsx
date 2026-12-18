import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { EntityCard, CityCard } from '@/components/cards';
import { SectionHeading, EmptyState, PillLink, AnswerBox } from '@/components/primitives';
import { countVerifiedFacts, getCities, getEntityCards } from '@/lib/queries';
import { resolveQuery } from '@/lib/search';
import { routes } from '@/lib/routes';

export const metadata: Metadata = {
  title: 'Search',
  // A search results page has no business in an index: it is a view of pages
  // that are themselves indexed, and letting it in creates near-duplicates.
  robots: { index: false, follow: true },
};

export const dynamic = 'force-dynamic';

interface Props {
  searchParams: Promise<{ q?: string }>;
}

/**
 * The coverage-aware fallback surface.
 *
 * Reaching this page means the resolver could not send the reader straight to
 * a canonical URL. The rule from the plan applies here above all: never a dead
 * end. It shows what did match, names what did not, and offers the nearest
 * real thing.
 */
export default async function SearchPage({ searchParams }: Props) {
  const { q = '' } = await searchParams;
  const query = q.trim();

  const [verifiedCount, cities] = await Promise.all([countVerifiedFacts(), getCities({ limit: 12 })]);

  if (!query) {
    return (
      <SiteFrame verifiedCount={verifiedCount}>
        <div className="wg-shell py-16">
          <h1 className="font-display text-[32px] font-semibold md:text-[40px]">Search</h1>
          <p className="mt-3 max-w-[60ch] text-[16px] text-ink-soft">
            Ask the way you would ask a friend — “best street food in Bandra under 200”, “things to
            do in Jaipur”, “where do locals eat”.
          </p>
          <div className="mt-10">
            <SectionHeading title="Or start from a city" />
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {cities.map((c) => (
                <CityCard key={c.id} city={c} />
              ))}
            </div>
          </div>
        </div>
      </SiteFrame>
    );
  }

  const resolved = await resolveQuery(query);

  // Best-effort content for the query even when nothing resolved cleanly:
  // if a category was understood, show that category across every city.
  const results = resolved.intent.categorySlug
    ? await getEntityCards({ category: resolved.intent.categorySlug, limit: 24 })
    : await getEntityCards({ limit: 24 });

  return (
    <SiteFrame accent={resolved.intent.categorySlug ?? 'brand'} verifiedCount={verifiedCount}>
      <div className="wg-shell py-12 md:py-16">
        <p className="wg-eyebrow text-muted">Search</p>
        <h1 className="mt-2 font-display text-[28px] font-semibold tracking-[-0.02em] md:text-[40px]">
          “{query}”
        </h1>

        <div className="mt-6 max-w-[70ch]">
          <AnswerBox eyebrow={resolved.isFallback ? 'Nearest match' : 'Resolved'}>
            {resolved.isFallback
              ? `${resolved.fallbackReason ?? 'We could not match that to a city.'} Here is the closest thing we have published — and the cities that are live today are below it.`
              : 'That resolves to a page. Taking you there is usually better than a results list.'}
          </AnswerBox>
        </div>

        {!resolved.isFallback && (
          <div className="mt-6">
            <PillLink href={resolved.destination}>Go to the page</PillLink>
          </div>
        )}

        {results.length > 0 ? (
          <section className="mt-12">
            <SectionHeading
              title={resolved.intent.categorySlug ? `${resolved.intent.categorySlug} we have published` : 'Published entries'}
              meta="Across every live city"
            />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((e) => (
                <EntityCard key={e.id} entity={e} />
              ))}
            </div>
          </section>
        ) : (
          <div className="mt-12">
            <EmptyState
              title="Nothing published for that yet"
              body="We only publish an entry once its facts carry a source and a date, so coverage grows city by city rather than all at once."
              action={<PillLink href={routes.india()} variant="outline">See live cities</PillLink>}
            />
          </div>
        )}

        <section className="mt-16">
          <SectionHeading title="Cities live today" />
          <ul className="flex flex-wrap gap-2.5">
            {cities.map((c) => (
              <li key={c.id}>
                <Link href={routes.city(c.stateSlug, c.slug, c.countrySlug)} className="wg-chip hover:border-accent-500">
                  {c.name}
                  <span className="text-muted">{c.regionLabel}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </SiteFrame>
  );
}
