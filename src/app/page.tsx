import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { SmartImage } from '@/components/SmartImage';
import { HeroSearch } from '@/components/search/HeroSearch';
import { CityCard } from '@/components/cards';
import { SectionHeading, ButtonLink, Step } from '@/components/primitives';
import { AdSlot } from '@/components/AdSlot';
import { AskIcon, CalendarIcon, CompassIcon } from '@/components/icons';
import { JsonLd, organisationLd, websiteLd } from '@/lib/structured-data';
import { countVerifiedFacts, getCities, getCountryPreview, getHomeHero, getRecentlyVerified, getThemes } from '@/lib/queries';
import type { ImageRef, PreviewCity } from '@/lib/queries';
import { routes } from '@/lib/routes';
import { FACT_TYPES } from '@/lib/facts';
import { numberFmt } from '@/lib/format';
import { freshnessLabel } from '@/lib/home-helpers';

export const metadata: Metadata = {
  title: 'FactTrail — India and beyond, every fact sourced',
  description:
    'Places, food and culture across India, Thailand, the UAE, Singapore and Vietnam. Every price, timing and detail carries a source and an expiry date. Ask the way you would ask a friend.',
  alternates: { canonical: '/' },
};

// Content changes when an editor publishes, not on a timer — but a content
// site under ad traffic must not hit the database once per visitor. An hour is
// the compromise; a publish can revalidate on demand later.
export const revalidate = 3600;

/* Wave 1 countries, in the owner's order (2026-12-16). */
const ABROAD = [
  { slug: 'united-arab-emirates', name: 'UAE' },
  { slug: 'thailand', name: 'Thailand' },
  { slug: 'singapore', name: 'Singapore' },
  { slug: 'vietnam', name: 'Vietnam' },
];

/*
 * Roadmap §11.1. "Good in {month}" is left out on purpose: no published city
 * has best_months yet, and the section must not appear without data behind it.
 */
export default async function HomePage() {
  const [cities, recent, verifiedCount, themes, heroImage, abroad] = await Promise.all([
    getCities({ featuredOnly: true, limit: 8 }),
    getRecentlyVerified(5),
    countVerifiedFacts(),
    getThemes(),
    getHomeHero(),
    Promise.all(ABROAD.map(async (c) => ({ ...c, cities: await getCountryPreview(c.slug, 3, 3) }))),
  ]);

  const abroadLive = abroad.filter((c) => c.cities.length > 0);
  const firstCity = cities[0];

  return (
    <SiteFrame accent="brand" showHeaderSearch={false} verifiedCount={verifiedCount}>
      <JsonLd data={[organisationLd(), websiteLd()]} />

      {/* ── hero ────────────────────────────────────────────────────────── */}
      <section className="relative isolate overflow-hidden bg-night">
        <div className="absolute inset-0 -z-10">
          <SmartImage image={heroImage} alt="" sizes="100vw" priority duotone={false} className="size-full" />
        </div>
        {/* Two ramps: bottom for the search, left for the headline. Fixed
            values, so white text clears 4.5:1 whatever the photo holds. */}
        <div
          aria-hidden
          className="absolute inset-0 -z-10"
          style={{
            background:
              'linear-gradient(to top, rgb(21 17 13 / 0.92) 0%, rgb(21 17 13 / 0.55) 45%, rgb(21 17 13 / 0.25) 100%), linear-gradient(to right, rgb(21 17 13 / 0.55), transparent 70%)',
          }}
        />

        <div className="wg-shell flex min-h-[600px] flex-col justify-end pb-10 pt-24 md:min-h-[680px] md:pb-16">
          <div className="max-w-[760px]">
            <p className="wg-eyebrow text-canvas/85">India and beyond · Sourced · Dated</p>
            <h1 className="mt-4 font-display text-[40px] font-semibold leading-[1.04] tracking-[-0.03em] text-canvas md:text-[64px]">
              Find the real thing,
              {/* The break is a desktop typesetting choice. On a phone it
                  forces a three-line rag, so let the text wrap naturally. */}
              <br className="hidden md:inline" /> wherever you go.
            </h1>
            <p className="mt-4 max-w-[54ch] text-[16px] leading-relaxed text-canvas/85 md:text-[19px]">
              Places and food in India, Thailand, the UAE, Singapore and Vietnam. Every price, time and detail
              has a source and a date.
            </p>

            <div className="mt-7 max-w-[680px]">
              <HeroSearch />
            </div>

            <p className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[15px] text-canvas/90">
              <Link href="/ask" className="inline-flex min-h-11 items-center gap-2 font-semibold hover:text-canvas">
                <AskIcon size={18} /> Ask a question
              </Link>
              <Link href="/plan" className="inline-flex min-h-11 items-center gap-2 font-semibold hover:text-canvas">
                <CalendarIcon size={18} /> Plan a trip
              </Link>
              <Link href={routes.world()} className="hidden min-h-11 items-center gap-2 font-semibold hover:text-canvas sm:inline-flex">
                <CompassIcon size={18} /> Open the map
              </Link>
            </p>
          </div>

          {heroImage && <PhotoCredit image={heroImage} />}
        </div>
      </section>

      {/* ── live counts ─────────────────────────────────────────────────── */}
      <section aria-label="What FactTrail covers" className="border-b border-line bg-surface">
        <dl className="wg-shell grid grid-cols-3 divide-x divide-line py-5 md:py-6">
          <Stat value={numberFmt.format(verifiedCount)} label="facts checked and in date" />
          <Stat value={String(cities.length)} label="Indian cities with full guides" />
          <Stat value={String(abroadLive.length)} label="more countries being checked" />
        </dl>
      </section>

      {/* ── India ───────────────────────────────────────────────────────── */}
      <section className="wg-shell wg-section">
        <SectionHeading
          size="lg"
          eyebrow="India"
          title="Full guides, every fact checked"
          meta="Each city has places and food, with sources and dates on every fact."
          action={
            <ButtonLink href={routes.india()} variant="secondary" arrow>
              All of India
            </ButtonLink>
          }
        />
        <div className="grid grid-cols-2 gap-3 md:gap-5 lg:grid-cols-4">
          {cities.slice(0, 8).map((city, i) => (
            <CityCard key={city.id} city={city} priority={i < 2} />
          ))}
        </div>
      </section>

      {/* ── beyond India ────────────────────────────────────────────────── */}
      {abroadLive.length > 0 && (
        <section className="border-y border-line bg-sunk">
          <div className="wg-shell wg-section">
            <SectionHeading
              size="lg"
              eyebrow="Beyond India"
              title="Four more countries, coming in"
              meta="We are checking these places now. Full guides open once every fact has a source and a date."
              action={
                <ButtonLink href={routes.world()} variant="secondary" arrow>
                  World map
                </ButtonLink>
              }
            />
            <div className="grid gap-4 sm:grid-cols-2 md:gap-5 lg:grid-cols-4">
              {abroadLive.map((c) => (
                <CountryCard key={c.slug} slug={c.slug} name={c.name} cities={c.cities} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── themes ──────────────────────────────────────────────────────── */}
      {themes.length > 0 && (
        <section className="wg-shell wg-section">
          <SectionHeading
            size="lg"
            eyebrow="Themes"
            title="Go by what you love"
            meta="Forts, food trails, temples and more. One place can sit in several themes."
            action={
              <ButtonLink href={routes.themes()} variant="secondary" arrow>
                All themes
              </ButtonLink>
            }
          />
          <ul className="grid grid-cols-2 gap-2 md:grid-cols-3 md:gap-2.5 lg:grid-cols-4">
            {themes.map((t) => (
              <li key={t.id}>
                <Link
                  href={routes.theme(t.slug)}
                  data-accent={t.accent}
                  className="group flex h-full min-h-14 items-center gap-2.5 rounded-[var(--radius-inner)] border border-line bg-surface px-3 py-2.5 transition-colors hover:border-accent-500 md:gap-3 md:px-4"
                >
                  <span aria-hidden className="grid size-8 flex-none place-items-center rounded-[var(--radius-chip)] bg-accent-50 text-[16px] md:size-9 md:text-[18px]">
                    {t.emoji}
                  </span>
                  <span className="min-w-0 flex-1 text-[14px] font-semibold leading-snug md:text-[15px]">{t.name}</span>
                  <span className="hidden flex-none text-[13px] text-muted sm:block">{t.n}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── ask / plan / compare ────────────────────────────────────────── */}
      <section className="wg-shell pb-14 md:pb-22">
        <div className="grid gap-4 md:gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-[var(--radius-plate)] bg-night p-6 text-canvas md:p-9">
            <p className="wg-eyebrow text-[#FFB066]">Ask FactTrail</p>
            <h2 className="mt-3 font-display text-[28px] font-semibold leading-[1.1] tracking-[-0.025em] md:text-[36px]">
              Ask like you would ask a friend.
            </h2>
            <p className="mt-3 max-w-[46ch] text-[15px] leading-relaxed text-canvas/80 md:text-[16px]">
              Answers come only from checked facts, and each one shows its source.
            </p>
            <ul className="mt-6 flex flex-col gap-2">
              {ASK_EXAMPLES.map((q) => (
                <li key={q}>
                  <Link
                    href={`/ask?q=${encodeURIComponent(q)}`}
                    prefetch={false}
                    className="flex min-h-12 items-center justify-between gap-3 rounded-[var(--radius-inner)] border border-canvas/15 bg-canvas/[0.06] px-4 text-[15px] transition-colors hover:border-canvas/40 hover:bg-canvas/10"
                  >
                    <span>“{q}”</span>
                    <span aria-hidden className="text-canvas/60">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid gap-4 md:gap-5">
            <ToolCard
              href={firstCity ? `/plan?d=${firstCity.slug}&days=2` : '/plan'}
              title="Plan a trip"
              body={firstCity ? `A day-by-day plan from checked places. Try 2 days in ${firstCity.name}.` : 'A day-by-day plan from checked places.'}
              Icon={CalendarIcon}
            />
            <ToolCard
              href="/compare"
              title="Compare two cities"
              body="Side by side: places, food and what we have checked."
              Icon={CompassIcon}
            />
          </div>
        </div>
      </section>

      {/* ── ads ───────────────────────────────────────────────────────────── */}
      <section className="wg-shell pb-8 md:pb-16">
        <AdSlot name="in-article" brand="evenstocks" className="!my-0 md:!my-0" />
      </section>

      {/* ── how we check facts ──────────────────────────────────────────── */}
      <section className="border-t border-line bg-sunk">
        <div className="wg-shell wg-section grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
          <div>
            <SectionHeading size="lg" eyebrow="Trust" title="How we check facts" />
            <ol className="flex flex-col gap-6">
              <Step n={1} title="Every fact has a source">
                Official sources come first: tourism boards, the ASI, UNESCO and Wikidata.
              </Step>
              <Step n={2} title="Every fact has a date">
                Each fact shows when we checked it. Prices expire after {FACT_TYPES.price.ttlDays} days, opening hours after{' '}
                {FACT_TYPES.opening_hours.ttlDays} days.
              </Step>
              <Step n={3} title="Old facts come down">
                When a fact expires, it leaves the page and goes back to an editor.
              </Step>
            </ol>
            <div className="mt-8">
              <ButtonLink href={routes.about()} variant="primary" arrow>
                How we check facts
              </ButtonLink>
            </div>
          </div>

          {recent.length > 0 && (
            <div>
              <h3 className="wg-eyebrow mb-3 text-muted">Recently checked</h3>
              <ul className="flex flex-col gap-2">
                {recent.map((r) => (
                  <li key={r.factId}>
                    <Link
                      href={routes.entity(r.stateSlug, r.citySlug, r.category, r.entitySlug, r.countrySlug)}
                      className="wg-card flex items-center gap-4 p-3.5 transition-colors hover:border-line-strong"
                    >
                      <span className="size-12 flex-none overflow-hidden rounded-[var(--radius-chip)]">
                        <SmartImage image={r.image} alt="" sizes="48px" className="size-full" duotone={false} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">
                          {r.entityName} · {r.label.toLowerCase()}
                        </span>
                        <span className="block truncate text-[13px] text-ink-soft">
                          {r.cityName} · {r.value}
                        </span>
                      </span>
                      <FreshnessTag expiresAt={r.expiresAt} verifiedAt={r.verifiedAt} />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </SiteFrame>
  );
}

/* Questions the corpus can answer from checked facts today. */
const ASK_EXAMPLES = ['Forts near Jaipur', 'When is Amer Fort open?', 'Where to eat in Jaipur'];

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col-reverse px-3 text-center first:pl-0 last:pr-0 md:px-6">
      <dt className="mt-1.5 text-[12px] leading-snug text-ink-soft md:text-[14px]">{label}</dt>
      <dd className="font-display text-[26px] font-semibold leading-none tracking-[-0.02em] md:text-[34px]">{value}</dd>
    </div>
  );
}

function PhotoCredit({ image }: { image: ImageRef }) {
  const credit = [image.author, image.license].filter(Boolean).join(' · ');
  if (!credit) return null;
  return (
    <p className="mt-6 self-end text-right text-[11px] text-canvas/70 md:absolute md:bottom-4 md:right-7 md:mt-0" title={image.attribution}>
      Photo: {credit}
    </p>
  );
}

function ToolCard({
  href,
  title,
  body,
  Icon,
}: {
  href: string;
  title: string;
  body: string;
  Icon: (p: { size?: number }) => React.ReactNode;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="wg-card wg-card-hover flex items-start gap-4 p-6 md:p-7"
    >
      <span aria-hidden className="grid size-11 flex-none place-items-center rounded-full bg-accent-50 text-accent-700">
        <Icon size={22} />
      </span>
      <span className="min-w-0">
        <span className="block font-display text-[22px] font-semibold leading-tight tracking-[-0.015em]">{title}</span>
        <span className="mt-1.5 block text-[14px] leading-relaxed text-ink-soft">{body}</span>
        <span className="mt-3 inline-block text-[14px] font-semibold text-accent-700">Open →</span>
      </span>
    </Link>
  );
}

function FreshnessTag({ expiresAt, verifiedAt }: { expiresAt: Date; verifiedAt: Date }) {
  const { label, tone } = freshnessLabel(expiresAt, verifiedAt);
  const cls = tone === 'ok' ? 'text-verified' : tone === 'warn' ? 'text-warn' : 'text-muted';
  return <span className={`flex-none text-[12px] font-semibold ${cls}`}>{label}</span>;
}

/**
 * A country we are still checking: the photo and name open the country page,
 * each city and each place opens its own page (places are noindex previews
 * until published). No nested links — each row is its own link.
 */
function CountryCard({ slug, name, cities }: { slug: string; name: string; cities: PreviewCity[] }) {
  const image = cities[0]?.places[0]?.image ?? cities[0]?.image ?? null;
  const places = cities.reduce((n, c) => n + c.places.length, 0);
  const credit = image ? [image.author, image.license].filter(Boolean).join(' · ') : '';
  return (
    <article className="wg-card wg-card-hover flex h-full flex-col overflow-hidden">
      <Link href={routes.country(slug)} className="group block focus-visible:outline-offset-[-2px]">
        <div className="wg-media relative aspect-[3/2] w-full">
          <SmartImage
            image={image}
            alt=""
            placeholderLabel={name}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="size-full"
            duotone={false}
          />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[rgb(21_17_13/0.7)] via-transparent to-transparent" />
          <h3 className="absolute bottom-3 left-4 font-display text-[26px] font-semibold leading-none tracking-[-0.02em] text-canvas">
            {name}
          </h3>
        </div>
      </Link>

      <div className="flex flex-1 flex-col p-4 md:p-5">
        <ul className="flex flex-col gap-3">
          {cities.map((c) => (
            <li key={c.id}>
              <Link
                href={routes.place(slug, c.regionSlug, c.slug)}
                className="text-[15px] font-semibold text-ink underline-offset-4 hover:text-accent-700 hover:underline"
              >
                {c.name}
              </Link>
              {c.places.length > 0 && (
                <ul className="mt-0.5 flex flex-wrap gap-x-1 text-[13px] leading-relaxed text-ink-soft">
                  {c.places.map((p, i) => (
                    <li key={p.id}>
                      <Link href={p.href} className="underline-offset-4 hover:text-accent-700 hover:underline">
                        {p.name}
                      </Link>
                      {i < c.places.length - 1 && <span aria-hidden>,</span>}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-4">
          <p className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[12px]">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-chip)] bg-fact-amber-bg px-2 py-1 font-semibold text-fact-amber-fg">
              <span aria-hidden className="size-1.5 rounded-full bg-fact-amber-fg" />
              Facts being checked
            </span>
            <span className="whitespace-nowrap text-muted">
              {cities.length} {cities.length === 1 ? 'city' : 'cities'} · {places} places
            </span>
          </p>
          {credit && (
            <p className="mt-2 truncate text-[11px] text-muted" title={image?.attribution}>
              Photo: {credit}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
