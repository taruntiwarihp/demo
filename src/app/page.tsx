import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { SmartImage } from '@/components/SmartImage';
import { HeroSearch } from '@/components/search/HeroSearch';
import { CityCard } from '@/components/cards';
import { SectionHeading, PillLink } from '@/components/primitives';
import { AdSlot } from '@/components/AdSlot';
import { JsonLd, organisationLd, websiteLd } from '@/lib/structured-data';
import { countVerifiedFacts, getCategoryTileImages, getCities, getCountryPreview, getHomeHero, getRecentlyVerified, getThemes } from '@/lib/queries';
import type { ImageRef, PreviewCity } from '@/lib/queries';
import { routes } from '@/lib/routes';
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

export default async function HomePage() {
  const [cities, recent, verifiedCount, themes, heroImage, tileImages, abroad] = await Promise.all([
    getCities({ featuredOnly: true, limit: 8 }),
    getRecentlyVerified(5),
    countVerifiedFacts(),
    getThemes(),
    getHomeHero(),
    getCategoryTileImages(),
    Promise.all(ABROAD.map(async (c) => ({ ...c, cities: await getCountryPreview(c.slug, 3, 3) }))),
  ]);

  const totals = cities.reduce(
    (acc, c) => ({
      places: acc.places + c.counts.places,
      food: acc.food + c.counts.food,
    }),
    { places: 0, food: 0 },
  );

  return (
    <SiteFrame accent="brand" showHeaderSearch={false} verifiedCount={verifiedCount}>
      <JsonLd data={[organisationLd(), websiteLd()]} />

      {/* ── hero ────────────────────────────────────────────────────────── */}
      <section className="relative min-h-[560px] overflow-hidden md:min-h-[720px]">
        <div className="absolute inset-0">
          <SmartImage
            image={heroImage}
            alt=""
            sizes="100vw"
            priority
            duotone={false}
            className="size-full"
          />
        </div>
        <div className="wg-mesh" aria-hidden />
        <div className="wg-scrim" aria-hidden />

        <div className="wg-shell relative flex min-h-[560px] items-end pb-12 pt-24 md:min-h-[720px] md:pb-16">
          <div
            className="w-full max-w-[780px] rounded-3xl border p-6 backdrop-blur-[14px] md:p-8"
            style={{ background: 'rgba(20,16,12,.82)', borderColor: 'rgba(251,243,233,.14)' }}
          >
            <p
              className="wg-eyebrow inline-block rounded-full px-3 py-1.5"
              style={{ background: 'rgba(255,250,242,.92)', color: '#B24A00' }}
            >
              Sourced · Dated · Re-checked
            </p>

            <h1 className="mt-5 font-display text-[36px] font-semibold leading-[1.05] tracking-[-0.02em] text-canvas md:text-[52px] lg:text-[58px]">
              Find the real thing,
              {/* The break is a desktop typesetting choice. On a phone it
                  forces a three-line rag, so let the text wrap naturally. */}
              <br className="hidden md:inline" />{' '}
              wherever you go.
            </h1>

            <p className="mt-4 max-w-[58ch] text-[16px] leading-relaxed text-canvas/80 md:text-[19px]">
              Places and food across India and beyond — every price, timing and detail carries a source and an
              expiry date. Ask the way you would ask a friend.
            </p>

            <div className="mt-7">
              <HeroSearch />
            </div>
            <p className="mt-4 text-[14px] text-canvas/80">
              Or{' '}
              <Link href="/ask" className="underline underline-offset-2 hover:text-canvas">
                ask a question
              </Link>{' '}
              ·{' '}
              <Link href="/plan" className="underline underline-offset-2 hover:text-canvas">
                plan a trip
              </Link>
            </p>
          </div>
        </div>
      </section>

      {/* ── categories ──────────────────────────────────────────────────── */}
      <section className="wg-shell py-16 md:py-24">
        <SectionHeading
          title="Two categories, all the way down"
          meta={`${totals.places} places · ${totals.food} food entries · ${cities.length} cities live`}
        />

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-[1fr_1fr_0.62fr]">
          <CategoryTile
            eyebrow="Lagoon"
            title="Places"
            body="Forts, stepwells, bazaars and the hour to actually go."
            href={cities[0] ? routes.category(cities[0].stateSlug, cities[0].slug, 'places', cities[0].countrySlug) : routes.india()}
            gradient="linear-gradient(160deg,#E6FAF7,#0FB5A0 120%)"
            titleColor="#00806F"
            image={tileImages.places ?? null}
          />
          <CategoryTile
            eyebrow="Chili"
            title="Food"
            body="Dishes, thalis and carts — with today’s price, not 2019’s."
            href={cities[0] ? routes.category(cities[0].stateSlug, cities[0].slug, 'food', cities[0].countrySlug) : routes.india()}
            gradient="linear-gradient(160deg,#FFEEE9,#FF5A36 120%)"
            titleColor="#C42B0C"
            image={tileImages.food ?? null}
          />

          <div className="rounded-[var(--radius-plate)] border border-dashed border-line bg-sunk p-6">
            <p className="wg-eyebrow" style={{ color: '#7422C4' }}>
              Orchid · v2
            </p>
            <h3 className="mt-3 font-display text-[26px] font-semibold">Shopping &amp; Crafts</h3>
            <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">
              Markets are place entities already. Crafts and retail ship when we can source them
              properly — four hex values, zero component changes.
            </p>
            <div className="mt-6 flex gap-2">
              {['#F8ECFF', '#A855F7', '#7422C4', '#450F70'].map((c) => (
                <span key={c} className="size-7 rounded-lg" style={{ background: c }} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── destinations ────────────────────────────────────────────────── */}
      <section className="wg-shell pb-16 md:pb-24">
        <SectionHeading
          title="Featured destinations"
          meta={`Batch in-b1 · ${cities.length} cities live`}
          action={<PillLink href={routes.india()} variant="outline">All of India</PillLink>}
        />

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {cities.slice(0, 8).map((city, i) => (
            <CityCard key={city.id} city={city} priority={i < 4} />
          ))}
        </div>
      </section>

      {/* ── beyond India ────────────────────────────────────────────────── */}
      {abroad.some((c) => c.cities.length > 0) && (
        <section className="wg-shell pb-16 md:pb-24">
          <SectionHeading
            title="Beyond India"
            meta="Places we are checking now. Full guides come once every fact has a source and a date."
            action={<PillLink href={routes.world()} variant="outline">World map</PillLink>}
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {abroad.filter((c) => c.cities.length > 0).map((c) => (
              <CountryTile key={c.slug} slug={c.slug} name={c.name} cities={c.cities} />
            ))}
          </div>
        </section>
      )}

      {/* ── themes ──────────────────────────────────────────────────────── */}
      {themes.length > 0 && (
        <section className="wg-shell pb-16 md:pb-24">
          <SectionHeading
            title="Explore by theme"
            meta="One entry can belong to several journeys without duplicating a page."
          />
          <ul className="flex flex-wrap gap-2.5">
            {themes.map((t) => (
              <li key={t.id}>
                <Link
                  href={routes.theme(t.slug)}
                  className="wg-chip text-[14px] hover:border-accent-500 hover:bg-accent-50"
                >
                  <span aria-hidden>{t.emoji}</span>
                  {t.name}
                  <span className="text-muted">{t.n}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── ads ───────────────────────────────────────────────────────────── */}
      <section className="wg-shell pb-8 md:pb-16">
        <AdSlot name="in-article" brand="evenstocks" className="!my-0 md:!my-0" />
      </section>

      {/* ── trust ribbon ────────────────────────────────────────────────── */}
      <section className="border-y border-line bg-sunk py-16 md:py-24">
        <div className="wg-shell grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16">
          <div>
            <SectionHeading title="Recently re-verified" />
            <p className="max-w-[46ch] text-[15px] leading-relaxed text-ink-soft md:text-[17px]">
              Prices expire in 90 days, opening hours in 180. When a fact goes stale the page hides
              the chip and the entry goes back to an editor — nothing quietly rots here.
            </p>
            <div className="mt-6">
              <PillLink href={routes.about()} variant="outline">
                How verification works
              </PillLink>
            </div>
          </div>

          <ul className="flex flex-col gap-2.5">
            {recent.map((r) => (
              <li key={r.factId}>
                <Link
                  href={routes.entity(r.stateSlug, r.citySlug, r.category, r.entitySlug, r.countrySlug)}
                  className="wg-card flex items-center gap-4 p-4 transition-colors hover:border-accent-500"
                >
                  <span className="size-11 flex-none overflow-hidden rounded-xl">
                    <SmartImage
                      image={r.image}
                      alt=""
                      sizes="44px"
                      className="size-full"
                      duotone={false}
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">
                      {r.entityName} — {r.label.toLowerCase()}
                    </span>
                    <span className="block truncate text-[12px] text-ink-soft">
                      {r.category === 'food' ? 'Food' : 'Places'} · {r.cityName} · {r.value}
                    </span>
                  </span>
                  <FreshnessTag expiresAt={r.expiresAt} verifiedAt={r.verifiedAt} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </SiteFrame>
  );
}

function CategoryTile({
  eyebrow,
  title,
  body,
  href,
  gradient,
  titleColor,
  image,
}: {
  eyebrow: string;
  title: string;
  body: string;
  href: string;
  gradient: string;
  titleColor: string;
  image: ImageRef | null;
}) {
  return (
    <Link
      href={href}
      className="group relative flex min-h-[280px] flex-col overflow-hidden rounded-[var(--radius-plate)] border border-line md:min-h-[340px]"
      style={{ background: gradient }}
    >
      <div className="p-6">
        <p className="wg-eyebrow" style={{ color: titleColor }}>
          {eyebrow}
        </p>
        <h3 className="mt-2 font-display text-[32px] font-semibold tracking-[-0.02em] md:text-[40px]" style={{ color: titleColor }}>
          {title}
        </h3>
        <p className="mt-3 max-w-[30ch] text-[14px] leading-relaxed" style={{ color: titleColor }}>
          {body}
        </p>
      </div>
      <div className="relative mt-auto h-[54%] w-full overflow-hidden">
        <SmartImage
          image={image}
          alt=""
          sizes="(max-width: 1024px) 100vw, 40vw"
          className="size-full"
          duotone={false}
        />
      </div>
    </Link>
  );
}

function FreshnessTag({ expiresAt, verifiedAt }: { expiresAt: Date; verifiedAt: Date }) {
  const { label, tone } = freshnessLabel(expiresAt, verifiedAt);
  const cls =
    tone === 'ok' ? 'text-verified' : tone === 'warn' ? 'text-warn' : 'text-muted';
  return <span className={`flex-none text-[12px] font-semibold ${cls}`}>{label}</span>;
}

/* Wave 1 countries, in the owner's order (2026-12-16). */
const ABROAD = [
  { slug: 'united-arab-emirates', name: 'UAE' },
  { slug: 'thailand', name: 'Thailand' },
  { slug: 'singapore', name: 'Singapore' },
  { slug: 'vietnam', name: 'Vietnam' },
];

function CountryTile({ slug, name, cities }: { slug: string; name: string; cities: PreviewCity[] }) {
  const image = cities[0]?.places[0]?.image ?? cities[0]?.image ?? null;
  const places = cities.reduce((n, c) => n + c.places.length, 0);
  return (
    <article className="wg-card wg-card-hover flex h-full flex-col overflow-hidden">
      <Link href={routes.country(slug)} className="flex h-full flex-col focus-visible:outline-offset-[-2px]">
        <div className="relative aspect-[4/3] w-full">
          <SmartImage image={image} alt={name} placeholderLabel={name} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw" className="size-full" />
        </div>
        <div className="flex flex-1 flex-col gap-2 p-5">
          <h3 className="font-display text-[22px] font-semibold leading-tight">{name}</h3>
          <ul className="space-y-1.5 text-[14px] leading-snug text-ink-soft">
            {cities.map((c) => (
              <li key={c.id}>
                <span className="font-semibold text-ink">{c.name}</span>
                {c.places.length > 0 && <> · {c.places.map((p) => p.name).join(', ')}</>}
              </li>
            ))}
          </ul>
          <p className="mt-auto border-t border-line pt-3 text-[12px] text-muted">
            {cities.length} {cities.length === 1 ? 'city' : 'cities'} · {places} places being checked
          </p>
          {image && (
            <p className="truncate text-[11px] text-muted" title={image.attribution}>
              Photo: {[image.author, image.license].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      </Link>
    </article>
  );
}
