import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs, SectionHeading, PillLink } from '@/components/primitives';
import { WorldMap } from '@/components/map/WorldMap';
import { CityCard } from '@/components/cards';
import type { getCityStub, getCountryStub, getEntityPreview, getRegionStub, GeoPoint, nearestCovered, PreviewCity, PreviewPlace } from '@/lib/queries';
import { SmartImage } from '@/components/SmartImage';
import { routes, type Category } from '@/lib/routes';
import {
  continentName, featureLabel, formatCount, formatKm, geonamesUrl, languageNames, utcOffset,
} from '@/lib/geo-format';

/* Place cards: the pages of places FactTrail does not cover yet (2.0 roadmap
   §13 tier 3). Honest by construction — they say "not covered yet", show only
   what the GeoNames gazetteer holds, credit it, and point to the nearest real
   guides. noindex, follow, and never in the sitemap (§15 crawl budget). */

type CountryStub = NonNullable<Awaited<ReturnType<typeof getCountryStub>>>;
type RegionStub = NonNullable<Awaited<ReturnType<typeof getRegionStub>>>;
type CityStub = NonNullable<Awaited<ReturnType<typeof getCityStub>>>;
type Near = Awaited<ReturnType<typeof nearestCovered>>;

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

function FactGrid({ facts, sourceHref }: { facts: Fact[]; sourceHref: string | null }) {
  const shown = facts.filter((f) => f.value);
  if (shown.length === 0) return null;
  return (
    <section className="mb-12">
      <SectionHeading title="Basic facts" meta="From the GeoNames gazetteer. Not yet checked by a FactTrail editor." />
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {shown.map((f) => (
          <div key={f.label} className="wg-card p-4">
            <dt className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">{f.label}</dt>
            <dd className="mt-1.5 text-[16px] font-semibold leading-snug">
              {f.href ? (
                <Link href={f.href} className="underline underline-offset-2 hover:text-accent-700">
                  {f.value}
                </Link>
              ) : (
                f.value
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="wg-mono mt-3 text-muted">
        Source:{' '}
        {sourceHref ? (
          <a href={sourceHref} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2">
            GeoNames
          </a>
        ) : (
          'GeoNames'
        )}{' '}
        (CC BY 4.0).
      </p>
    </section>
  );
}

function NearestCovered({ near }: { near: Near }) {
  if (near.length === 0) return null;
  return (
    <section className="mb-12">
      <SectionHeading title="Nearest places we cover" meta="Full guides, every fact sourced and dated" />
      <ul className="grid gap-3 sm:grid-cols-3">
        {near.map((c) => (
          <li key={c.id}>
            <Link
              href={routes.place(c.countrySlug, c.regionSlug, c.citySlug)}
              className="wg-card wg-card-hover flex h-full flex-col p-4"
            >
              <span className="font-display text-[19px] font-semibold">{c.name}</span>
              <span className="mt-1 text-[13px] text-ink-soft">
                {c.regionLabel} · {formatKm(c.distanceM)} away
              </span>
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
}: {
  title: string;
  meta?: string;
  items: { key: string | number; name: string; href: string; meta?: string }[];
}) {
  if (items.length === 0) return null;
  return (
    <section className="mb-12">
      <SectionHeading title={title} meta={meta} />
      <ul className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((i) => (
          <li key={i.key} className="min-w-0">
            <Link href={i.href} className="block truncate text-[15px] text-ink hover:text-accent-700 hover:underline">
              {i.name}
            </Link>
            {i.meta && <span className="block truncate text-[12px] text-muted">{i.meta}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MapBlock({ points, label, focus }: { points: GeoPoint[]; label: string; focus?: { lat: number; lon: number; zoom?: number } }) {
  if (points.length === 0) return null;
  return (
    <section className="mb-12">
      <SectionHeading title="On the map" />
      <div className="overflow-hidden rounded-[var(--radius-inner)] border border-line">
        <WorldMap points={points} label={label} focus={focus} className="h-[280px] sm:h-[340px]" />
      </div>
    </section>
  );
}

function Notice() {
  return (
    <div className="wg-card mb-12 p-5 md:p-6">
      <p className="max-w-[68ch] text-[15px] leading-relaxed text-ink-soft">
        We publish a guide only once its places and food carry sources and dates, so most of the world is
        still a place card. Search finds every city above 15,000 people; the{' '}
        <Link href={routes.world()} className="underline underline-offset-2 hover:text-accent-700">
          world map
        </Link>{' '}
        shows what is covered today.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <PillLink href={routes.india()}>Browse our India guides</PillLink>
      </div>
    </div>
  );
}

function cityPoint(
  c: { name: string; slug: string; lat: number | null; lon: number | null; featureCode: string | null; published: boolean },
  countrySlug: string,
  regionSlug: string,
  sub: string,
): GeoPoint[] {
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


/* ── previews: places we are still checking (owner 2026-12-18) ───────────── */

function PlaceTile({ p }: { p: PreviewPlace }) {
  const credit = [p.image.author, p.image.license].filter(Boolean).join(' · ');
  return (
    <li className="wg-card wg-card-hover flex h-full flex-col overflow-hidden">
      <Link href={p.href} className="flex flex-col focus-visible:outline-offset-[-2px]">
        <div className="relative aspect-[4/3] w-full">
          <SmartImage image={p.image} alt={p.image.alt ?? p.name} sizes="(max-width: 640px) 100vw, 33vw" className="size-full" />
          <span className="wg-eyebrow absolute left-3 top-3 rounded-full bg-canvas/[0.94] px-2.5 py-1 text-ink-soft backdrop-blur-sm">
            {p.typeLabel}
          </span>
        </div>
        <h3 className="px-4 pt-4 font-display text-[18px] font-semibold leading-tight hover:text-accent-700">{p.name}</h3>
      </Link>
      <div className="flex flex-1 flex-col gap-1 px-4 pb-4">
        <p className="mt-auto pt-1 text-[12px] text-muted">Facts being checked</p>
        {credit && (
          <p className="truncate text-[11px] text-muted" title={p.image.attribution}>
            Photo:{' '}
            {p.image.licenseUrl ? (
              <a href={p.image.licenseUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2">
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

export function PlacePreview({ title, places }: { title: string; places: PreviewPlace[] }) {
  if (places.length === 0) return null;
  return (
    <section className="mb-12">
      <SectionHeading title={title} meta={previewNote} />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {places.map((p) => <PlaceTile key={p.id} p={p} />)}
      </ul>
    </section>
  );
}

function CountryPreview({ countrySlug, cities }: { countrySlug: string; cities: PreviewCity[] }) {
  if (cities.length === 0) return null;
  return (
    <section className="mb-12">
      <SectionHeading title="Where to start" meta={previewNote} />
      <div className="space-y-10">
        {cities.map((c) => (
          <div key={c.id}>
            <h3 className="mb-3 font-display text-[22px] font-semibold">
              <Link href={routes.place(countrySlug, c.regionSlug, c.slug)} className="hover:text-accent-700 hover:underline">
                {c.name}
              </Link>
              <span className="ml-2 text-[14px] font-normal text-muted">{c.regionName}</span>
            </h3>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {c.places.map((p) => <PlaceTile key={p.id} p={p} />)}
            </ul>
          </div>
        ))}
      </div>
    </section>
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

export function CountryStubPage({ d, preview = [] }: { d: CountryStub; preview?: PreviewCity[] }) {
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
    { label: 'Population', value: formatCount(c.population) },
    { label: 'Time zone (capital)', value: tz ? `${tz} · ${utcOffset(tz)}` : '' },
    { label: 'Calling code', value: c.callingCode ? `+${c.callingCode.replace(/^\+/, '')}` : '' },
    { label: 'Area', value: c.areaKm2 ? `${formatCount(c.areaKm2)} km²` : '' },
    { label: 'Continent', value: c.continent ? continentName(c.continent) : '' },
  ];
  const points = d.topCities.flatMap((x) => cityPoint(x, c.slug, x.regionSlug, x.regionName));

  return (
    <SiteFrame accent="brand">
      <StubHero
        crumbs={[worldCrumb, { label: c.name }]}
        kind="Country"
        title={c.name}
        status={d.guides.length > 0 ? `${d.guides.length} ${d.guides.length === 1 ? 'guide' : 'guides'} so far` : undefined}
        lead={d.guides.length > 0
          ? `Our ${c.name} guides so far are below. The facts here come from the GeoNames gazetteer.`
          : `We have not written about ${c.name} yet. Below is what the GeoNames gazetteer records — enough to place it — and the nearest guides we have published.`}
      />
      <div className="wg-shell py-12 md:py-14">
        {d.guides.length > 0 && (
          <section className="mb-12">
            <SectionHeading title={`Our guides in ${c.name}`} />
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {d.guides.map((g) => <CityCard key={g.id} city={g} />)}
            </div>
          </section>
        )}
        <CountryPreview countrySlug={c.slug} cities={preview} />
        <FactGrid facts={facts} sourceHref={geonamesUrl(c.geonamesId)} />
        <MapBlock points={points} label={c.name} />
        <PlaceLinks
          title={`Largest cities in ${c.name}`}
          meta="By population (GeoNames)"
          items={d.topCities.map((x) => ({
            key: x.id,
            name: x.name,
            href: routes.place(c.slug, x.regionSlug, x.slug),
            meta: x.population ? `${formatCount(x.population)} people` : undefined,
          }))}
        />
        <PlaceLinks
          title="Regions"
          items={d.regions.map((r) => ({ key: r.slug, name: r.name, href: routes.region(c.slug, r.slug) }))}
        />
        <NearestCovered near={d.near} />
        <Notice />
      </div>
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

export function CityStubPage({ d, places = [] }: { d: CityStub; places?: PreviewPlace[] }) {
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
  const points = [
    ...cityPoint(c, country.slug, c.regionSlug, sub),
    ...d.others.flatMap((x) => cityPoint(x, country.slug, x.regionSlug, sub)),
  ];

  return (
    <SiteFrame accent="brand">
      <StubHero
        crumbs={[
          worldCrumb,
          { label: country.name, href: routes.country(country.slug) },
          { label: c.regionName, href: routes.region(country.slug, c.regionSlug) },
          { label: c.name },
        ]}
        kind="City"
        title={c.name}
        lead={`We have not written a guide to ${c.name} yet. Below is what the GeoNames gazetteer records about it, and the nearest guides we have published.`}
      />
      <div className="wg-shell py-12 md:py-14">
        <PlacePreview title={`Places in ${c.name}`} places={places} />
        <FactGrid facts={facts} sourceHref={geonamesUrl(c.geonamesId)} />
        {c.lat != null && c.lon != null && (
          <MapBlock points={points} label={c.name} focus={{ lat: c.lat, lon: c.lon, zoom: 7 }} />
        )}
        <NearestCovered near={d.near} />
        <PlaceLinks
          title={`Other cities in ${c.regionName}`}
          items={d.others.map((x) => ({
            key: x.id,
            name: x.name,
            href: routes.place(country.slug, x.regionSlug, x.slug),
            meta: x.published ? 'Full guide' : x.population ? `${formatCount(x.population)} people` : undefined,
          }))}
        />
        <Notice />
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

export function EntityPreviewPage({ e }: { e: EntityPreview }) {
  const cityHref = routes.place(e.countrySlug, e.regionSlug, e.citySlug);
  const credit = e.image ? [e.image.author, e.image.license].filter(Boolean).join(' · ') : '';
  const points: GeoPoint[] = e.lat != null && e.lon != null
    ? [{ name: e.name, sub: `${e.cityName}, ${e.countryName}`, href: cityHref, lat: e.lat, lon: e.lon, kind: 'city' }]
    : [];
  const wiki = e.enwiki ? `https://en.wikipedia.org/wiki/${encodeURIComponent(e.enwiki.replace(/ /g, '_'))}` : null;
  return (
    <SiteFrame accent="brand">
      <StubHero
        crumbs={[
          worldCrumb,
          { label: e.countryName, href: routes.country(e.countrySlug) },
          { label: e.cityName, href: cityHref },
          { label: e.name },
        ]}
        kind={e.typeLabel}
        title={e.name}
        status="facts being checked"
        lead={`A ${e.typeLabel.toLowerCase()} in ${e.cityName}, ${e.countryName}. We are checking its hours, tickets and tips now. The full page comes once every fact has a source and a date.`}
      />
      <div className="wg-shell py-12 md:py-14">
        {e.image && (
          <figure className="mb-12">
            <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[var(--radius-inner)] border border-line">
              <SmartImage image={e.image} alt={e.image.alt ?? e.name} sizes="(max-width: 1280px) 100vw, 1200px" priority className="size-full" />
            </div>
            {credit && (
              <figcaption className="mt-2 text-[12px] text-muted">
                Photo:{' '}
                {e.image.licenseUrl ? (
                  <a href={e.image.licenseUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2">{credit}</a>
                ) : credit}
              </figcaption>
            )}
          </figure>
        )}
        {(wiki || e.wikidataId) && (
          <section className="mb-12">
            <SectionHeading title="Read more" meta="Outside sources, while our page is being checked" />
            <div className="flex flex-wrap gap-3">
              {wiki && <PillLink href={wiki}>Wikipedia</PillLink>}
              {e.wikidataId && <PillLink href={`https://www.wikidata.org/wiki/${e.wikidataId}`} variant="outline">Wikidata</PillLink>}
              <PillLink href={cityHref} variant="outline">{`More in ${e.cityName}`}</PillLink>
            </div>
          </section>
        )}
        {e.lat != null && e.lon != null && (
          <MapBlock points={points} label={e.name} focus={{ lat: e.lat, lon: e.lon, zoom: 12 }} />
        )}
        <PlacePreview title={`Other places in ${e.cityName}`} places={e.others} />
        <Notice />
      </div>
    </SiteFrame>
  );
}
