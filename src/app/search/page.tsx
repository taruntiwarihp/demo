import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { EntityCard, CityCard } from '@/components/cards';
import { SectionHeading, EmptyState, PillLink } from '@/components/primitives';
import { countVerifiedFacts, getCities, getEntityCards } from '@/lib/queries';
import { resolveQuery, suggest, type Suggestion } from '@/lib/search';
import { CATEGORY_META, routes } from '@/lib/routes';
import { askHref } from '@/components/ask/AnswerView';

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

/** "/united-arab-emirates/dubai/dubai" → "Dubai": a label when no suggestion names the page. */
function destinationName(path: string): string {
  const last = path.split('?')[0]!.split('/').filter(Boolean).pop() ?? '';
  return last ? last.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Open the page';
}

function SearchForm({ q }: { q: string }) {
  return (
    <form action="/search" method="get" role="search" className="flex gap-2">
      <label htmlFor="search-q" className="sr-only">
        Search places and food
      </label>
      <div className="relative min-w-0 flex-1">
        <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[16px] text-muted">
          ⌕
        </span>
        <input
          id="search-q"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={200}
          placeholder="A city, a place, or “street food in Jaipur”"
          className="min-h-12 w-full rounded-full border border-line bg-surface pl-10 pr-4 text-[16px] outline-none placeholder:text-muted focus:border-accent-500"
        />
      </div>
      <button type="submit" className="min-h-12 rounded-full bg-accent-500 px-6 text-[16px] font-semibold text-ink">
        Search
      </button>
    </form>
  );
}

function MatchList({ title, items }: { title: string; items: Suggestion[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="wg-eyebrow text-muted">{title}</h3>
      <ul className="mt-2 divide-y divide-line overflow-hidden rounded-[var(--radius-inner)] border border-line bg-surface">
        {items.map((s) => {
          const noGuide = /no guide yet/.test(s.meta);
          return (
            <li key={s.id}>
              <Link href={s.path} className="flex min-h-14 items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-sunk">
                <span className="min-w-0">
                  <span className="block truncate text-[16px] font-semibold">{s.name}</span>
                  <span className="block truncate text-[13px] capitalize text-ink-soft">{s.meta.replace(/ · no guide yet$/, '')}</span>
                </span>
                <span className={`flex-none text-[12px] font-semibold ${noGuide ? 'text-muted' : 'text-accent-700'}`}>
                  {noGuide ? 'Place card' : s.kind === 'category' ? 'Listing' : 'Guide'} <span aria-hidden>→</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * The coverage-aware fallback surface (roadmap §11.9).
 *
 * Reaching this page means the resolver could not send the reader straight to
 * a canonical URL. The rule from the plan applies here above all: never a dead
 * end. It shows what matched, names what did not, and offers Ask FactTrail.
 */
export default async function SearchPage({ searchParams }: Props) {
  const { q = '' } = await searchParams;
  const query = q.trim().slice(0, 200);

  const [verifiedCount, cities] = await Promise.all([countVerifiedFacts(), getCities({ limit: 12 })]);

  if (!query) {
    return (
      <SiteFrame verifiedCount={verifiedCount}>
        <div className="wg-shell py-12 md:py-16">
          <h1 className="font-display text-[34px] font-semibold tracking-[-0.02em] md:text-[44px]">Search</h1>
          <p className="mt-3 max-w-[60ch] text-[16px] text-ink-soft">
            Ask the way you would ask a friend: “things to do in Jaipur”, “street food in Delhi”, “Bangkok”.
          </p>
          <div className="mt-6 max-w-[720px]">
            <SearchForm q="" />
          </div>
          <div className="mt-12">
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

  const [resolved, matches] = await Promise.all([resolveQuery(query), suggest(query)]);
  const category = resolved.intent.categorySlug;
  // Entries only when the query asked for a kind of thing ("street food"), or
  // when nothing matched at all: an unrelated list under "bangkok" is noise.
  const nothingMatched = matches.places.length + matches.categories.length + matches.entities.length === 0;
  const results = category
    ? await getEntityCards({ category, limit: 12 })
    : resolved.isFallback && nothingMatched
      ? await getEntityCards({ limit: 6 })
      : [];
  const best = !resolved.isFallback
    ? [...matches.categories, ...matches.entities, ...matches.places].find((m) => m.path === resolved.destination)
    : undefined;

  return (
    <SiteFrame accent={category ?? 'brand'} verifiedCount={verifiedCount}>
      <div className="wg-shell py-10 md:py-14">
        <div className="max-w-[760px]">
          <p className="wg-eyebrow text-muted">Search</p>
          <h1 className="mt-2 font-display text-[30px] font-semibold tracking-[-0.02em] md:text-[40px]">“{query}”</h1>
          <div className="mt-5">
            <SearchForm q={query} />
          </div>

          {!resolved.isFallback ? (
            <Link
              href={resolved.destination}
              className="mt-6 flex items-center justify-between gap-4 rounded-[var(--radius-card)] border border-line border-l-[3px] border-l-accent-500 bg-surface p-5 shadow-card transition-colors hover:border-accent-500"
            >
              <span className="min-w-0">
                <span className="wg-eyebrow block text-accent-700">Best match</span>
                <span className="mt-1 block truncate font-display text-[22px] font-semibold">{best?.name ?? destinationName(resolved.destination)}</span>
                {best && <span className="block truncate text-[14px] text-ink-soft">{best.meta.replace(/ · no guide yet$/, ' · place card')}</span>}
              </span>
              <span className="flex-none text-[15px] font-semibold text-accent-700">
                Go <span aria-hidden>→</span>
              </span>
            </Link>
          ) : (
            <div className="mt-6 rounded-[var(--radius-card)] border border-line bg-sunk/60 p-5">
              <p className="wg-eyebrow text-muted">No exact match</p>
              <p className="mt-1.5 text-[16px] leading-relaxed">
                {resolved.fallbackReason ?? 'We could not match that to a city or a place.'} Try one of the matches below, or ask the question in full.
              </p>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={askHref(query)}
              className="inline-flex min-h-10 items-center rounded-full bg-accent-50 px-4 text-[14px] font-semibold text-accent-700 transition-colors hover:bg-accent-500/20"
            >
              Ask FactTrail: “{query.length > 40 ? `${query.slice(0, 40)}…` : query}” <span aria-hidden className="ml-1.5">→</span>
            </Link>
            {resolved.isFallback && (
              <Link href={routes.world()} className="inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-[14px] font-medium hover:border-accent-500">
                Browse the world map <span aria-hidden className="ml-1.5">→</span>
              </Link>
            )}
          </div>

          {!nothingMatched && (
            <section className="mt-10 flex flex-col gap-6" aria-label="Matches">
              <MatchList title="Listings" items={matches.categories} />
              <MatchList title="Places to visit" items={matches.entities} />
              <MatchList title="Cities, regions and countries" items={matches.places} />
            </section>
          )}
        </div>

        {results.length > 0 && (
          <section className="mt-14">
            <SectionHeading
              title={category ? `${CATEGORY_META[category].label} with full guides` : 'Recently published'}
              meta="Every fact sourced and dated"
            />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((e) => (
                <EntityCard key={e.id} entity={e} />
              ))}
            </div>
          </section>
        )}

        {nothingMatched && results.length === 0 && (
          <div className="mt-12 max-w-[760px]">
            <EmptyState
              title="Nothing matches that yet"
              body="Search covers our guides, the places we are checking, and every city above 15,000 people. Try a city name, or ask the question in full."
              action={<PillLink href={askHref(query)}>Ask FactTrail</PillLink>}
            />
          </div>
        )}

        <section className="mt-16">
          <SectionHeading title="Cities with full guides" />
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
