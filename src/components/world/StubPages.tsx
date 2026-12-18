import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs, HeroBreadcrumbs, SectionHeading, PillLink } from '@/components/primitives';
import { WorldMap, type MapPoint } from '@/components/map/WorldMap';
import { CityCard } from '@/components/cards';
import type { getCityStub, getCountryStub, getEntityPreview, getRegionStub, ImageRef, nearestCovered, PreviewCity, PreviewPlace } from '@/lib/queries';
import { SmartImage } from '@/components/SmartImage';
import { routes, type Category } from '@/lib/routes';
import {
  continentName, featureLabel, formatCount, formatKm, geonamesUrl, languageNames, utcOffset,
} from '@/lib/geo-format';

/* Place cards: the pages of places FactTrail does not cover yet (2.0 roadmap
   §13 tier 3). Honest by construction — they show only what the GeoNames
   gazetteer holds, credit it, and point to the nearest real guides. noindex,
   follow, and never in the sitemap (§15 crawl budget).

   Where we are already checking places (owner 2026-12-18), the card looks like
   a destination: the first place's OWN photo as the hero (credited), the places
   as photo tiles, a map of them, and the GeoNames basics. Never a fact that is
   not published: each place says "Facts being checked". A country or city with
   nothing being checked keeps the plain card. */

type CountryStub = NonNullable<Awaited<ReturnType<typeof getCountryStub>>>;
type RegionStub = NonNullable<Awaited<ReturnType<typeof getRegionStub>>>;
type CityStub = NonNullable<Awaited<ReturnType<typeof getCityStub>>>;
type Near = Awaited<ReturnType<typeof nearestCovered>>;
/** Coordinates of places being checked, keyed by entity id (getPreviewCoords). */
export type Coords = Map<number, { lat: number; lon: number }>;

/** The metadata every place card carries: its own canonical, and noindex. */
export function stubMetadata(title: string, description: string, canonical: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical },
    robots: { index: false, follow: true },
  };
}

interface Fact {
  label: string;
  value: string;
  href?: string;
}

/* ── heroes ──────────────────────────────────────────────────────────────── */

function StubHero({
  crumbs,
  title,
  kind,
  lead,
  status = 'not covered yet',
}: {
  crumbs: { label: string; href?: string }[];
  title: string;
  kind: string;
  lead: string;
  status?: string;
}) {
  return (
    <section className="border-b border-line bg-accent-50/50">
      <div className="wg-shell py-10 md:py-14">
        <Breadcrumbs items={crumbs} />
        <p className="wg-eyebrow mt-6 text-ink-soft">{kind} · {status}</p>
        <h1 className="mt-2 font-display text-[34px] font-semibold tracking-[-0.02em] md:text-[46px]">{title}</h1>
        <p className="mt-4 max-w-[64ch] text-[16px] leading-relaxed text-ink-soft md:text-[18px]">{lead}</p>
      </div>
    </section>
  );
}

function creditOf(image: ImageRef): string {
  return [image.author, image.license].filter(Boolean).join(' · ');
}

/** "Facts being checked": the honest status every preview carries. */
function CheckingBadge({ onPhoto = false }: { onPhoto?: boolean }) {
  return (
    <span
      className={
        onPhoto
          ? 'inline-flex items-center gap-2 rounded-full border border-canvas/30 bg-night/40 px-3 py-1 text-[12px] font-semibold text-canvas backdrop-blur-sm'
          : 'inline-flex items-center gap-1.5 text-[12.5px] font-medium text-warn'
      }
    >
      <span aria-hidden className={`size-1.5 rounded-full ${onPhoto ? 'bg-brand' : 'bg-warn'}`} />
      Facts being checked
    </span>
  );
}

/**
 * Full-bleed photo hero for a place card that has places being checked. The
 * photo is a place's own Wikidata image (isOwnImage), credited in the corner.
 */
function PhotoHero({
  crumbs,
  kind,
  title,
  lead,
  image,
  imageOf,
}: {
  crumbs: { label: string; href?: string }[];
  kind: string;
  title: string;
  lead: string;
  image: ImageRef;
  /** What the photo shows, for its credit: "Grand Palace". */
  imageOf: string;
}) {
  const credit = creditOf(image);
  return (
    <section className="relative isolate overflow-hidden bg-night">
      <div className="absolute inset-0 -z-10">
        <SmartImage image={image} alt={image.alt ?? imageOf} sizes="100vw" priority duotone={false} className="size-full" />
      </div>
      <div className="wg-scrim -z-10" aria-hidden />
      <div className="wg-shell flex min-h-[420px] flex-col justify-end pb-9 pt-24 md:min-h-[540px] md:pb-12">
        <HeroBreadcrumbs items={crumbs} />
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-canvas/80">{kind}</span>
          <CheckingBadge onPhoto />
        </div>
        <h1 className="mt-3 font-display text-[40px] font-semibold leading-[1.05] tracking-[-0.025em] text-canvas md:text-[64px]">
          {title}
        </h1>
        <p className="mt-4 max-w-[60ch] text-[16px] leading-relaxed text-canvas/90 md:text-[18px]">{lead}</p>
        {credit && (
          <p className="mt-6 max-w-full truncate text-[11.5px] text-canvas/70 md:absolute md:bottom-4 md:right-6 md:mt-0 md:max-w-[46ch]">
            Photo: {imageOf} ·{' '}
            {image.licenseUrl ? (
              <a href={image.licenseUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2 hover:text-canvas">
                {credit}
              </a>
            ) : (
              credit
            )}
          </p>
        )}
      </div>
    </section>
  );
}

/* ── sections ────────────────────────────────────────────────────────────── */

function FactGrid({
  facts,
  sourceHref,
  title = 'Basic facts',
}: {
  facts: Fact[];
  sourceHref: string | null;
  title?: string;
}) {
  const shown = facts.filter((f) => f.value);
  if (shown.length === 0) return null;
  return (
    <section className="mb-14" aria-labelledby="facts-heading">
      <SectionHeading
        title={<span id="facts-heading">{title}</span>}
        meta="From the GeoNames gazetteer. Not yet checked by a FactTrail editor."
      />
      <dl className="grid grid-cols-2 overflow-hidden rounded-[var(--radius-card)] border border-line bg-line md:grid-cols-4" style={{ gap: 1 }}>
        {shown.map((f) => (
          <div key={f.label} className="bg-surface p-4 md:p-5">
            <dt className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">{f.label}</dt>
            <dd className="mt-1.5 text-[16px] font-semibold leading-snug md:text-[17px]">
              {f.href ? (
                <Link href={f.href} className="underline decoration-line-strong underline-offset-4 hover:text-accent-700">
                  {f.value}
                </Link>
              ) : (
                f.value
              )}
            </dd>
          </div>
        ))}
        {/* Blank cells close the last row, so the hairline grid never shows a hole. */}
        {Array.from({ length: Math.max(shown.length % 2, (4 - (shown.length % 4)) % 4) }, (_, i) => (
          <div
            key={`fill-${i}`}
            aria-hidden
            className={`bg-surface ${i < shown.length % 2 ? 'block' : 'hidden'} ${i < (4 - (shown.length % 4)) % 4 ? 'md:block' : 'md:hidden'}`}
          />
        ))}
      </dl>
      <p className="mt-3 flex items-center gap-2 text-[12.5px] text-muted">
        <span aria-hidden className="size-1.5 rounded-full bg-ink-faint" />
        <span>
          Source:{' '}
          {sourceHref ? (
            <a href={sourceHref} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2 hover:text-ink-soft">
              GeoNames
            </a>
          ) : (
            'GeoNames'
          )}{' '}
          (CC BY 4.0)
        </span>
      </p>
    </section>
  );
}

function NearestCovered({ near, title = 'Nearest places we cover' }: { near: Near; title?: string }) {
  if (near.length === 0) return null;
  return (
    <section className="mb-14">
      <SectionHeading title={title} meta="Full guides, every fact sourced and dated" />
      <ul className="grid gap-3 sm:grid-cols-3">
        {near.map((c) => (
          <li key={c.id}>
            <Link
              href={routes.place(c.countrySlug, c.regionSlug, c.citySlug)}
              className="wg-card wg-card-hover flex h-full items-center justify-between gap-3 p-4"
            >
              <span className="min-w-0">
                <span className="block font-display text-[19px] font-semibold">{c.name}</span>
                <span className="mt-1 block text-[13px] text-ink-soft">
                  {c.regionLabel} · {formatKm(c.distanceM)} away
                </span>
              </span>
              <span aria-hidden className="text-accent-700">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlaceLinks({
  title,
  meta,
  items,
  folded = false,
}: {
  title: string;
  meta?: string;
  items: { key: string | number; name: string; href: string; meta?: string }[];
  /** Long lists (a country's regions) fold behind a summary. */
  folded?: boolean;
}) {
  if (items.length === 0) return null;
  const list = (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((i) => (
        <li key={i.key} className="min-w-0">
          <Link href={i.href} className="block truncate text-[15px] text-ink hover:text-accent-700 hover:underline">
            {i.name}
          </Link>
          {i.meta && <span className="block truncate text-[12px] text-muted">{i.meta}</span>}
        </li>
      ))}
    </ul>
  );
  if (folded) {
    return (
      <details className="group mb-14 rounded-[var(--radius-card)] border border-line bg-surface">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 marker:hidden [&::-webkit-details-marker]:hidden">
          <span>
            <span className="font-display text-[20px] font-semibold">{title}</span>
            <span className="ml-2 text-[14px] text-muted">({items.length})</span>
          </span>
          <span aria-hidden className="text-[18px] text-ink-soft transition-transform group-open:rotate-90">›</span>
        </summary>
        <div className="border-t border-line px-5 py-5">
          {meta && <p className="mb-4 text-[13px] text-ink-soft">{meta}</p>}
          {list}
        </div>
      </details>
    );
  }
  return (
    <section className="mb-14">
      <SectionHeading title={title} meta={meta} />
      {list}
    </section>
  );
}

function MapBlock({
  points,
  label,
  focus,
  maxZoom,
  title = 'On the map',
  legend = false,
}: {
  points: MapPoint[];
  label: string;
  focus?: { lat: number; lon: number; zoom?: number };
  maxZoom?: number;
  title?: string;
  legend?: boolean;
}) {
  if (points.length === 0) return null;
  const kinds = new Set(points.map((p) => p.kind));
  return (
    <section className="mb-14" id="map">
      <SectionHeading title={title} />
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-line">
        <WorldMap points={points} label={label} focus={focus} maxZoom={maxZoom} className="h-[320px] sm:h-[420px]" />
      </div>
      {legend && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-ink-soft" aria-label="Map key">
          {kinds.has('place') && (
            <li className="flex items-center gap-2">
              <span aria-hidden className="size-3 rounded-full border-2 border-white bg-[#B24A00] shadow" /> Place being checked
            </li>
          )}
          {kinds.has('covered') && (
            <li className="flex items-center gap-2">
              <span aria-hidden className="size-3 rounded-full border-2 border-white bg-[#FF5A36] shadow" /> Full guide
            </li>
          )}
          {kinds.has('capital') && (
            <li className="flex items-center gap-2">
              <span aria-hidden className="size-2.5 rounded-full bg-[#0F766E]" /> National capital
            </li>
          )}
          {kinds.has('city') && (
            <li className="flex items-center gap-2">
              <span aria-hidden className="size-2 rounded-full bg-[#57534E]" /> City
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

function Notice({ checking = false }: { checking?: boolean }) {
  return (
    <aside className="mb-4 rounded-[var(--radius-card)] border border-line bg-sunk/60 p-5 md:p-7">
      <h2 className="font-display text-[20px] font-semibold">{checking ? 'How this page works' : 'Why this is a place card'}</h2>
      <p className="mt-2 max-w-[68ch] text-[15px] leading-relaxed text-ink-soft">
        {checking
          ? 'We are checking the places on this page now. Each one gets its full page, with hours, tickets and tips, once every fact has a source and a date. Until then you see only its name, type, own photo and place on the map. The basic facts come from GeoNames.'
          : 'We publish a guide only once its places and food carry sources and dates, so most of the world is still a place card. Search finds every city above 15,000 people; the world map shows what is covered today.'}
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <PillLink href={routes.world()} variant="outline">Explore the world map</PillLink>
        <PillLink href={routes.india()} variant="outline">Our full guides</PillLink>
      </div>
    </aside>
  );
}

function cityPoint(
  c: { name: string; slug: string; lat: number | null; lon: number | null; featureCode: string | null; published: boolean },
  countrySlug: string,
  regionSlug: string,
  sub: string,
): MapPoint[] {
  if (c.lat == null || c.lon == null) return [];
  return [{
    name: c.name,
    sub,
    href: routes.place(countrySlug, regionSlug, c.slug),
    lat: c.lat,
    lon: c.lon,
    kind: c.published ? 'covered' : c.featureCode === 'PPLC' ? 'capital' : 'city',
  }];
}

function placePoints(places: PreviewPlace[], coords: Coords, sub: string): MapPoint[] {
  return places.flatMap((p) => {
    const c = coords.get(p.id);
    return c ? [{ name: p.name, sub, href: p.href, lat: c.lat, lon: c.lon, kind: 'place' as const }] : [];
  });
}

/** "Grand Palace, Wat Arun and Wat Phra Kaew" */
function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/* ── previews: places we are still checking (owner 2026-12-18) ───────────── */

function PlaceTile({ p, rail = false }: { p: PreviewPlace; rail?: boolean }) {
  const credit = creditOf(p.image);
  return (
    <li
      className={`group wg-card wg-card-hover relative flex flex-col overflow-hidden ${
        rail ? 'w-[78%] flex-none snap-start sm:w-auto' : ''
      }`}
    >
      <div className="relative aspect-[3/2] w-full overflow-hidden bg-sunk">
        <div className="size-full transition-transform duration-200 ease-out group-hover:scale-[1.03] motion-reduce:transition-none">
          <SmartImage image={p.image} alt={p.image.alt ?? p.name} sizes="(max-width: 640px) 80vw, (max-width: 1024px) 50vw, 400px" className="size-full" />
        </div>
        <span className="wg-eyebrow absolute left-3 top-3 rounded-full bg-canvas/[0.94] px-2.5 py-1 text-ink-soft backdrop-blur-sm">
          {p.typeLabel}
        </span>
      </div>
      <div className="flex flex-1 flex-col px-4 pb-4 pt-3.5">
        <h3 className="font-display text-[19px] font-semibold leading-tight">
          <Link
            href={p.href}
            className="after:absolute after:inset-0 after:content-[''] group-hover:text-accent-700 focus-visible:outline-none focus-visible:after:rounded-[var(--radius-card)] focus-visible:after:ring-2 focus-visible:after:ring-accent-500"
          >
            {p.name}
          </Link>
        </h3>
        <p className="mt-1.5">
          <CheckingBadge />
        </p>
        {credit && (
          <p className="relative z-10 mt-auto truncate pt-3 text-[11px] text-muted" title={p.image.attribution}>
            Photo:{' '}
            {p.image.licenseUrl ? (
              <a href={p.image.licenseUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2 hover:text-ink-soft">
                {credit}
              </a>
            ) : (
              credit
            )}
          </p>
        )}
      </div>
    </li>
  );
}

const previewNote = 'Places we are checking now. Their full pages come once every fact has a source and a date.';

/** Tiles: a swipe rail on phones, a grid from 640 px. */
function TileList({ places }: { places: PreviewPlace[] }) {
  return (
    <ul className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
      {places.map((p) => <PlaceTile key={p.id} p={p} rail />)}
    </ul>
  );
}

export function PlacePreview({ title, places, id }: { title: string; places: PreviewPlace[]; id?: string }) {
  if (places.length === 0) return null;
  return (
    <section className="mb-14 scroll-mt-28" id={id}>
      <SectionHeading title={title} meta={previewNote} />
      <TileList places={places} />
    </section>
  );
}

function CountryPreview({ countrySlug, cities }: { countrySlug: string; cities: PreviewCity[] }) {
  if (cities.length === 0) return null;
  return (
    <section className="mb-14 scroll-mt-28" id="where-to-start">
      <SectionHeading title="Where to start" meta={previewNote} />
      <div className="flex flex-col gap-12">
        {cities.map((c) => {
          const href = routes.place(countrySlug, c.regionSlug, c.slug);
          return (
            <div key={c.id}>
              <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1 border-b border-line pb-3">
                <h3 className="font-display text-[24px] font-semibold leading-tight md:text-[28px]">
                  <Link href={href} className="hover:text-accent-700">
                    {c.name}
                  </Link>
                  {c.regionName !== c.name && <span className="ml-2 font-sans text-[14px] font-normal text-muted">{c.regionName}</span>}
                </h3>
                <Link href={href} className="inline-flex min-h-10 items-center gap-1.5 text-[14px] font-semibold text-accent-700 hover:underline">
                  All of {c.name} <span aria-hidden>→</span>
                </Link>
              </div>
              <TileList places={c.places} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Quick jump links under a destination hero. */
function JumpBar({ items }: { items: { href: string; label: string }[] }) {
  return (
    <nav aria-label="On this page" className="border-b border-line bg-canvas">
      <ul className="wg-shell flex gap-2 overflow-x-auto py-3">
        {items.map((i) => (
          <li key={i.href} className="flex-none">
            <a href={i.href} className="inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-[14px] font-medium text-ink-soft transition-colors hover:border-accent-500 hover:text-accent-700">
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const worldCrumb = { label: 'World', href: routes.world() };

/* ── country ─────────────────────────────────────────────────────────────── */

export function countryStubMetadata(d: CountryStub): Metadata {
  if (d.guides.length > 0) {
    // Covered, but indexable only once the §6 gate passes (lib/country-publish.ts).
    return {
      ...stubMetadata(
        `${d.country.name} travel guides — cities, places and food`,
        `FactTrail guides in ${d.country.name}: ${d.guides.map((g) => g.name).join(', ')}. Capital, currency and languages from GeoNames.`,
        routes.country(d.country.slug),
      ),
      robots: { index: d.gate.indexable, follow: true },
    };
  }
  return stubMetadata(
    `${d.country.name} — place card`,
    `${d.country.name}: capital, currency, languages and population from GeoNames. FactTrail does not cover ${d.country.name} yet.`,
    routes.country(d.country.slug),
  );
}

export function CountryStubPage({ d, preview = [], coords = new Map() }: { d: CountryStub; preview?: PreviewCity[]; coords?: Coords }) {
  const c = d.country;
  const langs = languageNames(c.languages);
  const tz = d.capital?.timezone;
  const facts: Fact[] = [
    {
      label: 'Capital',
      value: c.capital ?? '',
      href: d.capital ? routes.place(c.slug, d.capital.regionSlug, d.capital.slug) : undefined,
    },
    { label: 'Currency', value: c.currencyCode ? `${c.currencyCode}${c.currencyName ? ` (${c.currencyName})` : ''}` : '' },
    { label: langs.length > 1 ? 'Languages' : 'Language', value: langs.join(', ') },
    { label: 'Time zone (capital)', value: tz ? `${tz} · ${utcOffset(tz)}` : '' },
    { label: 'Calling code', value: c.callingCode ? `+${c.callingCode.replace(/^\+/, '')}` : '' },
    { label: 'Population', value: formatCount(c.population) },
    { label: 'Area', value: c.areaKm2 ? `${formatCount(c.areaKm2)} km²` : '' },
    { label: 'Continent', value: c.continent ? continentName(c.continent) : '' },
  ];
  const cityPoints = d.topCities.flatMap((x) => cityPoint(x, c.slug, x.regionSlug, x.regionName));
  const lead = preview[0]?.places[0];
  const checking = preview.length > 0 && lead != null;
  const points: MapPoint[] = checking
    ? [...cityPoints, ...preview.flatMap((pc) => placePoints(pc.places, coords, `${pc.name}, ${c.name}`))]
    : cityPoints;
  const crumbs = [worldCrumb, { label: c.name }];

  const body = (
    <>
      {d.guides.length > 0 && (
        <section className="mb-14">
          <SectionHeading title={`Our guides in ${c.name}`} />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {d.guides.map((g) => <CityCard key={g.id} city={g} />)}
          </div>
        </section>
      )}
      <CountryPreview countrySlug={c.slug} cities={preview} />
      <div id="basics" className="scroll-mt-28">
        <FactGrid facts={facts} sourceHref={geonamesUrl(c.geonamesId)} title={checking ? 'Know before you go' : 'Basic facts'} />
      </div>
      <MapBlock
        points={points}
        label={c.name}
        title={checking ? `${c.name} on the map` : 'On the map'}
        legend={checking}
      />
      <PlaceLinks
        title={`Largest cities in ${c.name}`}
        meta="By population (GeoNames)"
        folded={checking}
        items={d.topCities.map((x) => ({
          key: x.id,
          name: x.name,
          href: routes.place(c.slug, x.regionSlug, x.slug),
          meta: x.population ? `${formatCount(x.population)} people` : undefined,
        }))}
      />
      <PlaceLinks
        title="Regions"
        folded
        items={d.regions.map((r) => ({ key: r.slug, name: r.name, href: routes.region(c.slug, r.slug) }))}
      />
      <NearestCovered near={d.near} title={checking ? 'Full guides nearest to here' : undefined} />
      <Notice checking={checking} />
    </>
  );

  if (!checking) {
    return (
      <SiteFrame accent="brand">
        <StubHero
          crumbs={crumbs}
          kind="Country"
          title={c.name}
          status={d.guides.length > 0 ? `${d.guides.length} ${d.guides.length === 1 ? 'guide' : 'guides'} so far` : undefined}
          lead={d.guides.length > 0
            ? `Our ${c.name} guides so far are below. The facts here come from the GeoNames gazetteer.`
            : `We have not written about ${c.name} yet. Below is what the GeoNames gazetteer records — enough to place it — and the nearest guides we have published.`}
        />
        <div className="wg-shell py-12 md:py-14">{body}</div>
      </SiteFrame>
    );
  }

  const placeCount = preview.reduce((n, pc) => n + pc.places.length, 0);
  return (
    <SiteFrame accent="brand">
      <PhotoHero
        crumbs={crumbs}
        kind={c.continent ? `Country · ${continentName(c.continent)}` : 'Country'}
        title={c.name}
        image={lead.image}
        imageOf={lead.name}
        lead={`Start with ${listNames(preview.map((pc) => pc.name))}. We are checking ${placeCount} places there now; each gets its full page once every fact has a source and a date.`}
      />
      <JumpBar
        items={[
          { href: '#where-to-start', label: 'Where to start' },
          { href: '#basics', label: 'Know before you go' },
          ...(points.length > 0 ? [{ href: '#map', label: 'Map' }] : []),
        ]}
      />
      <div className="wg-shell py-12 md:py-14">{body}</div>
    </SiteFrame>
  );
}

/* ── region ──────────────────────────────────────────────────────────────── */

export function regionStubMetadata(d: RegionStub): Metadata {
  const r = d.region;
  return stubMetadata(
    `${r.name}, ${r.country.name} — place card`,
    `Cities of ${r.name}, ${r.country.name}, from GeoNames. FactTrail does not cover ${r.name} yet.`,
    routes.region(r.country.slug, r.slug),
  );
}

export function RegionStubPage({ d }: { d: RegionStub }) {
  const r = d.region;
  const country = r.country;
  const points = d.cities.flatMap((x) => cityPoint(x, country.slug, r.slug, `${r.name}, ${country.name}`));
  const largest = d.cities[0];
  const facts: Fact[] = [
    { label: 'Country', value: country.name, href: routes.country(country.slug) },
    { label: 'Cities above 15,000 people', value: formatCount(d.cityTotal) },
    { label: 'Largest city', value: largest?.name ?? '', href: largest ? routes.place(country.slug, r.slug, largest.slug) : undefined },
    { label: 'Time zone', value: largest?.timezone ? `${largest.timezone} · ${utcOffset(largest.timezone)}` : '' },
  ];

  return (
    <SiteFrame accent="brand">
      <StubHero
        crumbs={[worldCrumb, { label: country.name, href: routes.country(country.slug) }, { label: r.name }]}
        kind="Region"
        title={r.name}
        lead={`We have not written about ${r.name} yet. These are its cities as GeoNames records them, and the nearest guides we have published.`}
      />
      <div className="wg-shell py-12 md:py-14">
        <FactGrid facts={facts} sourceHref={geonamesUrl(r.geonamesId)} />
        <MapBlock points={points} label={r.name} />
        <PlaceLinks
          title={`Cities in ${r.name}`}
          meta={d.cityTotal > d.cities.length ? `The ${d.cities.length} largest of ${formatCount(d.cityTotal)}` : 'By population (GeoNames)'}
          items={d.cities.map((x) => ({
            key: x.id,
            name: x.name,
            href: routes.place(country.slug, r.slug, x.slug),
            meta: x.published ? 'Full guide' : x.population ? `${formatCount(x.population)} people` : undefined,
          }))}
        />
        <NearestCovered near={d.near} />
        <Notice />
      </div>
    </SiteFrame>
  );
}

/* ── city ────────────────────────────────────────────────────────────────── */

export function cityStubMetadata(d: CityStub): Metadata {
  const c = d.city;
  return stubMetadata(
    `${c.name}, ${c.country.name} — place card`,
    `${c.name} (${c.regionName}, ${c.country.name}): population, time zone and location from GeoNames. FactTrail does not cover ${c.name} yet.`,
    routes.place(c.country.slug, c.regionSlug, c.slug),
  );
}

export function CityStubPage({ d, places = [], coords = new Map() }: { d: CityStub; places?: PreviewPlace[]; coords?: Coords }) {
  const c = d.city;
  const country = c.country;
  const role = featureLabel(c.featureCode, country.name, c.regionName);
  const facts: Fact[] = [
    { label: 'Region', value: c.regionName, href: routes.region(country.slug, c.regionSlug) },
    { label: 'Country', value: country.name, href: routes.country(country.slug) },
    { label: 'Population', value: formatCount(c.population) },
    { label: 'Time zone', value: c.timezone ? `${c.timezone} · ${utcOffset(c.timezone)}` : '' },
    { label: 'Status', value: role ?? '' },
    {
      label: 'Coordinates',
      value: c.lat != null && c.lon != null ? `${c.lat.toFixed(3)}, ${c.lon.toFixed(3)}` : '',
    },
    { label: 'Currency', value: country.currencyCode ? `${country.currencyCode}${country.currencyName ? ` (${country.currencyName})` : ''}` : '' },
    {
      label: 'Capital',
      value: role && c.featureCode === 'PPLC' ? '' : (d.capital?.name ?? ''),
      href: d.capital ? routes.place(country.slug, d.capital.regionSlug, d.capital.slug) : undefined,
    },
  ];
  const sub = `${c.regionName}, ${country.name}`;
  const crumbs = [
    worldCrumb,
    { label: country.name, href: routes.country(country.slug) },
    ...(c.regionName !== c.name ? [{ label: c.regionName, href: routes.region(country.slug, c.regionSlug) }] : []),
    { label: c.name },
  ];
  const lead = places[0];
  const pins = placePoints(places, coords, `${c.name}, ${country.name}`);
  const others = (
    <PlaceLinks
      title={`Other cities in ${c.regionName}`}
      items={d.others.map((x) => ({
        key: x.id,
        name: x.name,
        href: routes.place(country.slug, x.regionSlug, x.slug),
        meta: x.published ? 'Full guide' : x.population ? `${formatCount(x.population)} people` : undefined,
      }))}
    />
  );

  if (!lead) {
    const points = [
      ...cityPoint(c, country.slug, c.regionSlug, sub),
      ...d.others.flatMap((x) => cityPoint(x, country.slug, x.regionSlug, sub)),
    ];
    return (
      <SiteFrame accent="brand">
        <StubHero
          crumbs={crumbs}
          kind="City"
          title={c.name}
          lead={`We have not written a guide to ${c.name} yet. Below is what the GeoNames gazetteer records about it, and the nearest guides we have published.`}
        />
        <div className="wg-shell py-12 md:py-14">
          <FactGrid facts={facts} sourceHref={geonamesUrl(c.geonamesId)} />
          {c.lat != null && c.lon != null && (
            <MapBlock points={points} label={c.name} focus={{ lat: c.lat, lon: c.lon, zoom: 7 }} />
          )}
          <NearestCovered near={d.near} />
          {others}
          <Notice />
        </div>
      </SiteFrame>
    );
  }

  return (
    <SiteFrame accent="brand">
      <PhotoHero
        crumbs={crumbs}
        kind={`City · ${country.name}`}
        title={c.name}
        image={lead.image}
        imageOf={lead.name}
        lead={`We are checking ${places.length === 1 ? 'one place' : `${places.length} places`} in ${c.name} now, starting with ${listNames(places.slice(0, 3).map((p) => p.name))}. Each gets its full page once every fact has a source and a date.`}
      />
      <JumpBar
        items={[
          { href: '#places', label: 'Places' },
          ...(pins.length > 0 ? [{ href: '#map', label: 'Map' }] : []),
          { href: '#basics', label: 'Know before you go' },
        ]}
      />
      <div className="wg-shell py-12 md:py-14">
        <PlacePreview id="places" title={`Places in ${c.name}`} places={places} />
        {pins.length > 0 ? (
          <MapBlock points={pins} label={c.name} maxZoom={14} title={`${c.name} on the map`} legend />
        ) : (
          c.lat != null && c.lon != null && (
            <MapBlock points={cityPoint(c, country.slug, c.regionSlug, sub)} label={c.name} focus={{ lat: c.lat, lon: c.lon, zoom: 10 }} />
          )
        )}
        <div id="basics" className="scroll-mt-28">
          <FactGrid facts={facts} sourceHref={geonamesUrl(c.geonamesId)} title="Know before you go" />
        </div>
        {others}
        <NearestCovered near={d.near} title="Full guides nearest to here" />
        <Notice checking />
      </div>
    </SiteFrame>
  );
}

/* ── a place we are still checking (owner 2026-12-18) ────────────────────── */

type EntityPreview = NonNullable<Awaited<ReturnType<typeof getEntityPreview>>>;

export function entityPreviewMetadata(e: EntityPreview): Metadata {
  return stubMetadata(
    `${e.name}, ${e.cityName} — being checked`,
    `${e.name} (${e.typeLabel.toLowerCase()}) in ${e.cityName}, ${e.countryName}. FactTrail is checking its facts; the full page comes once every fact has a source and a date.`,
    routes.entity(e.regionSlug, e.citySlug, e.category as Category, e.slug, e.countrySlug),
  );
}

export function EntityPreviewPage({ e, coords = new Map() }: { e: EntityPreview; coords?: Coords }) {
  const cityHref = routes.place(e.countrySlug, e.regionSlug, e.citySlug);
  const selfHref = routes.entity(e.regionSlug, e.citySlug, e.category as Category, e.slug, e.countrySlug);
  const crumbs = [
    worldCrumb,
    { label: e.countryName, href: routes.country(e.countrySlug) },
    { label: e.cityName, href: cityHref },
    { label: e.name },
  ];
  const lead = `A ${e.typeLabel.toLowerCase()} in ${e.cityName}, ${e.countryName}. We are checking its hours, tickets and tips now. The full page comes once every fact has a source and a date.`;
  const sub = `${e.cityName}, ${e.countryName}`;
  const points: MapPoint[] = [
    ...(e.lat != null && e.lon != null ? [{ name: e.name, sub, href: selfHref, lat: e.lat, lon: e.lon, kind: 'place' as const }] : []),
    ...placePoints(e.others, coords, sub),
  ];
  const wiki = e.enwiki ? `https://en.wikipedia.org/wiki/${encodeURIComponent(e.enwiki.replace(/ /g, '_'))}` : null;

  return (
    <SiteFrame accent="brand">
      {e.image ? (
        <PhotoHero crumbs={crumbs} kind={e.typeLabel} title={e.name} image={e.image} imageOf={e.name} lead={lead} />
      ) : (
        <StubHero crumbs={crumbs} kind={e.typeLabel} title={e.name} status="facts being checked" lead={lead} />
      )}
      <div className="wg-shell py-12 md:py-14">
        <div className="mb-14 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <section className="flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-5 md:p-6" aria-labelledby="status-heading">
            <h2 id="status-heading" className="font-display text-[22px] font-semibold">What we know so far</h2>
            <dl className="mt-4 flex flex-col divide-y divide-line text-[15px]">
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-soft">Type</dt>
                <dd className="text-right font-semibold">{e.typeLabel}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-soft">City</dt>
                <dd className="text-right font-semibold">
                  <Link href={cityHref} className="underline decoration-line-strong underline-offset-4 hover:text-accent-700">{e.cityName}</Link>
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-soft">Country</dt>
                <dd className="text-right font-semibold">
                  <Link href={routes.country(e.countrySlug)} className="underline decoration-line-strong underline-offset-4 hover:text-accent-700">{e.countryName}</Link>
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2.5">
                <dt className="text-ink-soft">Hours, tickets, tips</dt>
                <dd className="text-right"><CheckingBadge /></dd>
              </div>
            </dl>
            {(wiki || e.wikidataId) && (
              <div className="mt-6">
                <p className="text-[13px] text-muted">Outside sources, while our page is being checked</p>
                <div className="mt-3 flex flex-wrap gap-3">
                  {wiki && <PillLink href={wiki} variant="outline">Wikipedia</PillLink>}
                  {e.wikidataId && <PillLink href={`https://www.wikidata.org/wiki/${e.wikidataId}`} variant="outline">Wikidata</PillLink>}
                </div>
              </div>
            )}
            <div className="mt-auto pt-6">
              <PillLink href={cityHref}>{`More in ${e.cityName}`}</PillLink>
            </div>
          </section>
          {points.length > 0 && (
            <div className="min-h-[320px] overflow-hidden rounded-[var(--radius-card)] border border-line">
              <WorldMap
                points={points}
                label={e.name}
                focus={e.lat != null && e.lon != null ? { lat: e.lat, lon: e.lon, zoom: 14 } : undefined}
                maxZoom={14}
                className="h-[320px] lg:h-full"
              />
            </div>
          )}
        </div>
        <PlacePreview title={`Other places in ${e.cityName}`} places={e.others} />
        <Notice checking />
      </div>
    </SiteFrame>
  );
}
