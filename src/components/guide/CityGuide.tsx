import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { SmartImage } from '@/components/SmartImage';
import { EntityCard, CityCard } from '@/components/cards';
import { AskPanel } from '@/components/ask/AskPanel';
import { SectionHeading, HeroBreadcrumbs, EmptyState, PillLink } from '@/components/primitives';
import { AdSlot } from '@/components/AdSlot';
import { JsonLd, breadcrumbLd, cityLd } from '@/lib/structured-data';
import { countVerifiedFacts, getCities, getEntity, getEntityCards, getMapPoints, getPublishedCorpus, type getCity } from '@/lib/queries';
import { PlacesMap } from '@/components/map/PlacesMap';
import { MiniMap } from '@/components/map/MiniMap';
import { Faq, type FaqItem } from '@/components/Faq';
import { MONTH_NAMES } from '@/lib/ask/time';
import { formatDate } from '@/lib/format';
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

/** Section ids and labels per category, in page order (roadmap §11.4). */
const SECTION: Record<Category, { id: string; tab: string; title: (city: string) => string }> = {
  places: { id: 'see', tab: 'See', title: (c) => `What to see in ${c}` },
  food: { id: 'eat', tab: 'Eat', title: (c) => `Where to eat in ${c}` },
  culture: { id: 'culture', tab: 'Culture', title: (c) => `The culture of ${c}` },
  experiences: { id: 'do', tab: 'Do', title: (c) => `Things to do in ${c}` },
};

export async function CityGuide({ city }: { city: CityRow }) {
  const liveCategories = (Object.keys(CATEGORY_META) as Category[]).filter(
    (c) => city.counts[c] > 0,
  );

  const [byCategory, alsoIn, verifiedCount, mapPoints, corpus] = await Promise.all([
    Promise.all(liveCategories.map((category) => getEntityCards({ cityId: city.id, category, limit: 6 }))),
    getCities({ stateId: city.stateId, limit: 6, country: city.countrySlug }),
    countVerifiedFacts(),
    getMapPoints({ cityId: city.id }),
    getPublishedCorpus(),
  ]);
  const cards = new Map(liveCategories.map((c, i) => [c, byCategory[i] ?? []]));

  // FAQ: the editor-approved questions of the city's leading entries (two
  // places, one food), each labelled with its entry. Nothing is written here.
  const faqFrom = [...(cards.get('places') ?? []).slice(0, 2), ...(cards.get('food') ?? []).slice(0, 1)];
  const faqEntities = await Promise.all(
    faqFrom.map((e) => getEntity(e.stateSlug, e.citySlug, e.category, e.slug, e.countrySlug)),
  );
  const faqItems: FaqItem[] = faqEntities
    .flatMap((e) =>
      e
        ? e.faqs.slice(0, 2).map((f) => ({
            id: f.id,
            question: f.question,
            answer: f.answer,
            about: { label: e.name, href: routes.entity(e.stateSlug, e.citySlug, e.category, e.slug, e.countrySlug) },
          }))
        : [],
    )
    .slice(0, 6);

  // Sources & verification, from the published corpus (live facts only).
  const cityEntities = corpus.entities.filter((e) => e.cityId === city.id);
  const liveFacts = cityEntities.flatMap((e) => e.facts);
  const sourceIds = new Set(cityEntities.flatMap((e) => [...e.sourceIds, ...e.facts.flatMap((f) => f.sourceIds)]));
  const checks = liveFacts.map((f) => f.verifiedAt.getTime()).sort((a, b) => a - b);
  const oldest = checks.length ? new Date(checks[0]!) : null;
  const newest = checks.length ? new Date(checks[checks.length - 1]!) : null;

  const pins = mapPoints.map((p) => ({
    name: p.name,
    href: routes.entity(p.stateSlug, p.citySlug, p.category, p.slug, p.countrySlug),
    lat: p.lat,
    lon: p.lon,
    category: p.category,
  }));
  const others = alsoIn.filter((c) => c.id !== city.id);
  const planHref = `/plan?d=${encodeURIComponent(city.slug)}`;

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

      {/* ── editorial hero ──────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-ink">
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
        <div className="wg-scrim" aria-hidden />

        <div className="wg-shell relative flex min-h-[380px] flex-col justify-end pb-10 pt-24 md:min-h-[500px] md:pb-14">
          <HeroBreadcrumbs
            items={[
              { label: city.countryName, href: routes.country(city.countrySlug) },
              { label: city.regionLabel, href: routes.state(city.stateSlug, city.countrySlug) },
              { label: city.name },
            ]}
          />
          <h1 className="mt-4 font-display text-[44px] font-semibold leading-[1.02] tracking-[-0.025em] text-canvas md:text-[72px]">
            {city.name}
          </h1>
          {city.blurb && (
            <p className="mt-3 max-w-[56ch] text-[17px] leading-relaxed text-canvas md:text-[20px]">{city.blurb}</p>
          )}
          {newest && (
            <p className="mt-5 inline-flex w-fit items-center gap-2 rounded-md bg-ink/70 px-3 py-1.5 text-[13px] font-medium text-canvas">
              <span aria-hidden className="text-[9px]">●</span>
              {pluralise(liveFacts.length, 'fact')} checked, newest {formatDate(newest)}
            </p>
          )}
        </div>
      </section>

      <InPageTabs
        label={`Sections of the ${city.name} guide`}
        items={[
          { id: 'overview', label: 'Overview', show: true },
          ...liveCategories.map((c) => ({ id: SECTION[c].id, label: SECTION[c].tab, show: (cards.get(c) ?? []).length > 0 })),
          { id: 'neighbourhoods', label: 'Neighbourhoods', show: city.neighbourhoods.length > 0 },
          { id: 'faq', label: 'FAQ', show: faqItems.length > 0 },
          { id: 'verification', label: 'Sources', show: liveFacts.length > 0 },
          { id: 'nearby-cities', label: `More in ${city.stateName}`, show: others.length > 0 },
        ]}
      />

      {/* ── overview: answer + quick facts ─────────────────────────────── */}
      <section id="overview" aria-label={`${city.name} at a glance`} className="wg-shell scroll-mt-32 pt-10 md:pt-14">
        {city.intro && (
          <div className="max-w-[68ch] border-l-[3px] border-accent-500 pl-5 md:pl-6">
            <p className="wg-eyebrow text-accent-700">Short answer</p>
            <p className="mt-2 font-display text-[19px] leading-[1.55] text-ink md:text-[22px]">{city.intro}</p>
          </div>
        )}
        <QuickFacts city={city} />
      </section>

      <div className="wg-shell grid gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12 lg:py-14">
        <div className="min-w-0">
          {liveCategories.length === 0 && (
            <EmptyState
              title={`${city.name} is still in research`}
              body="We have the city in the pipeline but nothing is published yet — an entry appears only once its facts carry a source and a date."
              action={<PillLink href={routes.country(city.countrySlug)} variant="outline">Browse live cities</PillLink>}
            />
          )}

          {/* ── See / Eat / Culture / Do ─────────────────────────────────── */}
          {liveCategories.map((cat, n) => {
            const list = cards.get(cat) ?? [];
            if (list.length === 0) return null;
            const total = city.counts[cat];
            const href = routes.category(city.stateSlug, city.slug, cat, city.countrySlug);
            return (
              <section key={cat} id={SECTION[cat].id} className="mb-14 scroll-mt-32" data-accent={cat}>
                <SectionHeading
                  title={SECTION[cat].title(city.name)}
                  meta={`${pluralise(total, 'entry', 'entries')}, each with a source and a check date`}
                  action={
                    total > list.length ? (
                      <Link href={href} className="inline-flex min-h-11 items-center text-[14px] font-semibold text-link underline underline-offset-2">
                        All {total} →
                      </Link>
                    ) : (
                      <Link href={href} className="inline-flex min-h-11 items-center text-[14px] font-semibold text-link underline underline-offset-2">
                        Open the list →
                      </Link>
                    )
                  }
                />
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {list.map((e, i) => (
                    <EntityCard key={e.id} entity={e} priority={n === 0 && i < 2} />
                  ))}
                </div>
                {n === 0 && <AdSlot name="in-article" />}
              </section>
            );
          })}

          {/* Phones and tablets: the full list-and-map view. Desktop has the rail map. */}
          {mapPoints.length > 1 && (
            <section id="map" className="mb-14 scroll-mt-32 lg:hidden">
              <SectionHeading title="On the map" meta={`Every place we cover in ${city.name}`} />
              <PlacesMap points={mapPoints} label={city.name} />
            </section>
          )}

          {/* ── neighbourhoods ────────────────────────────────────────────── */}
          {city.neighbourhoods.length > 0 && (
            <section id="neighbourhoods" className="mb-14 scroll-mt-32">
              <SectionHeading title="Neighbourhoods" meta="Where the entries above actually are" />
              <ul className="flex flex-wrap gap-2">
                {city.neighbourhoods.map((n) => (
                  <li key={n}>
                    <Link href={routes.search(`${n} ${city.name}`)} className="wg-chip min-h-11 hover:border-accent-500">
                      {n}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* ── FAQ ───────────────────────────────────────────────────────── */}
          {faqItems.length > 0 && (
            <section id="faq" className="mb-14 scroll-mt-32">
              <SectionHeading title="Questions people ask" meta={`From our pages on places in ${city.name}`} />
              <Faq items={faqItems} />
            </section>
          )}

          {/* ── sources & verification ───────────────────────────────────── */}
          {liveFacts.length > 0 && (
            <section id="verification" aria-labelledby="verification-heading" className="mb-4 scroll-mt-32">
              <div className="wg-card p-6 md:p-7">
                <h2 id="verification-heading" className="font-display text-[22px] font-semibold tracking-[-0.015em] md:text-[24px]">
                  Sources and verification
                </h2>
                <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4">
                  <Stat label="Entries" value={String(cityEntities.length)} />
                  <Stat label="Live facts" value={String(liveFacts.length)} />
                  <Stat label="Sources cited" value={String(sourceIds.size)} />
                  <Stat
                    label="Checked between"
                    value={oldest && newest ? `${formatDate(oldest)} – ${formatDate(newest)}` : '—'}
                    small
                  />
                </dl>
                <p className="mt-5 max-w-[64ch] text-[14px] leading-relaxed text-ink-soft">
                  Every entry lists its own numbered sources. A fact is hidden once it passes its re-check date, so
                  what you see here is current.
                </p>
                <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[14px] font-semibold">
                  <Link href={routes.about()} className="inline-flex min-h-11 items-center text-link underline underline-offset-2">
                    How we check facts
                  </Link>
                  <Link href={routes.attributions()} className="inline-flex min-h-11 items-center text-link underline underline-offset-2">
                    Full list of sources and licences
                  </Link>
                </p>
              </div>
            </section>
          )}
        </div>

        {/* ── rail: mini map, plan, ask ───────────────────────────────────── */}
        <aside className="flex flex-col gap-5 lg:sticky lg:top-[136px] lg:self-start">
          {pins.length > 0 && (
            <div className="hidden overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface lg:block">
              <MiniMap pins={pins} label={`Places we cover in ${city.name}`} height={300} />
              <p className="px-4 py-3 text-[13px] text-ink-soft">
                {pluralise(pins.length, 'place')} on the map.{' '}
                {liveCategories[0] && (
                  <Link
                    href={routes.category(city.stateSlug, city.slug, liveCategories[0], city.countrySlug)}
                    className="font-semibold text-link underline underline-offset-2"
                  >
                    See the list
                  </Link>
                )}
              </p>
            </div>
          )}
          <Link
            href={planHref}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[15px] font-semibold text-canvas hover:bg-ink/90"
          >
            Plan a trip to {city.name}
          </Link>
          <AskPanel
            ctx={`c:${city.id}`}
            subject={city.name}
            suggestions={[`What to see in ${city.name}`, `Vegetarian food in ${city.name}`, `Best time to visit ${city.name}`, `Plan 2 days in ${city.name}`]}
          />
        </aside>
      </div>

      {/* ── also in state ─────────────────────────────────────────────────── */}
      {others.length > 0 && (
        <section id="nearby-cities" className="scroll-mt-32 border-t border-line bg-sunk py-12 md:py-16">
          <div className="wg-shell">
            <SectionHeading title={`Also in ${city.stateName}`} />
            <ul className="wg-rail">
              {others.map((c) => (
                <li key={c.id} className="w-[240px] sm:w-[268px]">
                  <CityCard city={c} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </SiteFrame>
  );
}

function Stat({ label, value, small = false }: { label: string; value: string; small?: boolean }) {
  return (
    <div className={small ? 'col-span-2 md:col-span-1' : ''}>
      <dt className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-soft">{label}</dt>
      <dd className={`mt-1 font-semibold text-ink ${small ? 'text-[15px] leading-snug' : 'font-display text-[28px] leading-none'}`}>{value}</dd>
    </div>
  );
}

/**
 * Quick facts (roadmap §11.4): best months as a 12-month bar, local time and
 * currency. Best months publish only when sourced (lib/city-publish.ts); time
 * zone and currency come from GeoNames (cited). Nothing is shown without data.
 */
function QuickFacts({ city }: { city: CityRow }) {
  const months = new Set(city.bestMonths ?? []);
  const abroad = city.countrySlug !== 'india';
  const tiles: { label: string; body: React.ReactNode; wide?: boolean }[] = [];

  if (months.size > 0) {
    const names = MONTH_NAMES.filter((_, i) => months.has(i + 1));
    tiles.push({
      label: 'Best months',
      wide: true,
      body: (
        <>
          <ol className="mt-2 grid grid-cols-12 gap-1" aria-label={`Best months: ${names.join(', ')}`}>
            {MONTH_NAMES.map((m, i) => {
              const on = months.has(i + 1);
              return (
                <li key={m} className="flex flex-col items-center gap-1">
                  <span aria-hidden className={`h-2 w-full rounded-full ${on ? 'bg-accent-500' : 'bg-line'}`} />
                  <span aria-hidden className={`text-[11px] ${on ? 'font-semibold text-ink' : 'text-ink-soft'}`}>{m[0]}</span>
                </li>
              );
            })}
          </ol>
        </>
      ),
    });
  }
  if (city.timezone) {
    tiles.push({ label: 'Local time', body: <p className="mt-1 text-[16px] font-semibold">{utcOffset(city.timezone)}<span className="block text-[13px] font-normal text-ink-soft">{city.timezone}</span></p> });
  }
  if (city.currencyCode) {
    tiles.push({
      label: 'Currency',
      body: <p className="mt-1 text-[16px] font-semibold">{city.currencyCode}{city.currencyName && <span className="block text-[13px] font-normal text-ink-soft">{city.currencyName}</span>}</p>,
    });
  }
  const covered = (Object.keys(CATEGORY_META) as Category[]).filter((c) => city.counts[c] > 0);
  if (covered.length) {
    tiles.push({
      label: 'We cover',
      body: (
        <p className="mt-1 text-[15px] font-semibold leading-snug">
          {covered.map((c) => `${city.counts[c]} ${CATEGORY_META[c].plural}`).join(' · ')}
        </p>
      ),
    });
  }
  if (!tiles.length) return null;

  return (
    <div className="mt-8">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className={`rounded-[var(--radius-inner)] border border-line bg-surface px-4 py-3.5 ${t.wide ? 'col-span-2 md:col-span-1' : ''}`}>
            <dt className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-soft">{t.label}</dt>
            <dd>{t.body}</dd>
          </div>
        ))}
      </dl>
      {(city.timezone || city.currencyCode) && (
        <p className="mt-2 text-[12px] text-ink-soft">
          Time zone and currency: GeoNames gazetteer (CC BY 4.0).
          {abroad ? ' Prices on this guide are in the local currency, never in rupees.' : ''}
        </p>
      )}
    </div>
  );
}
