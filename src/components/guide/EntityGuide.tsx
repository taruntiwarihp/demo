import Link from 'next/link';
import { ProseBody } from '@/components/ProseBody';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { VerifiedFacts, type FactSourceRef } from '@/components/FactChip';
import { Gallery } from '@/components/Gallery';
import { Faq } from '@/components/Faq';
import { SourceList } from '@/components/SourceList';
import { AskPanel } from '@/components/ask/AskPanel';
import { RailCard } from '@/components/cards';
import { SectionHeading, Breadcrumbs } from '@/components/primitives';
import { MiniMap, type MiniPin } from '@/components/map/MiniMap';
import { AdSlot } from '@/components/AdSlot';
import { SaveButton } from '@/components/SaveButton';
import { ReportError } from '@/components/ReportError';
import { JsonLd, breadcrumbLd, entityLd, faqLd } from '@/lib/structured-data';
import { countVerifiedFacts, getMapPoints, getPublishedCorpus, type EntityDetail } from '@/lib/queries';
import { CATEGORY_META, routes } from '@/lib/routes';
import { formatDate, formatDistance, pluralise } from '@/lib/format';

/**
 * A published entry's page. Shared by /india/[state]/[city]/[category]/[slug]
 * and /[country]/[region]/[city]/[category]/[slug] (Phase 4 wave 1).
 */
export function entityGuideMetadata(entity: EntityDetail): Metadata {
  const canonical = routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug, entity.countrySlug);

  return {
    title: entity.seoTitle ?? `${entity.name}, ${entity.cityName}`,
    description: entity.seoDescription ?? entity.blurb ?? undefined,
    alternates: { canonical },
    openGraph: {
      title: `${entity.name} · ${entity.cityName}`,
      description: entity.answer ?? entity.blurb ?? undefined,
      type: 'article',
      images: entity.hero ? [{ url: entity.hero.url }] : undefined,
    },
  };
}

export async function EntityGuide({ entity }: { entity: EntityDetail }) {
  const [verifiedCount, corpus, cityPoints] = await Promise.all([
    countVerifiedFacts(),
    getPublishedCorpus(),
    getMapPoints({ cityId: entity.cityId }),
  ]);
  const meta = CATEGORY_META[entity.category];
  const faqItems = entity.faqs.map((f) => ({ id: f.id, question: f.question, answer: f.answer }));
  const href = routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug, entity.countrySlug);
  const cityHref = routes.city(entity.stateSlug, entity.citySlug, entity.countrySlug);
  const planHref = `/plan?d=${encodeURIComponent(entity.citySlug)}&i=${entity.category}`;

  // Photographs: the lead (hero) image first, then the gallery, no repeats.
  // Both lists come from the read layer, so only cleared images are here.
  const photos = [entity.hero, ...entity.gallery].filter(
    (img, i, all): img is NonNullable<typeof img> => !!img && all.findIndex((x) => x?.id === img.id) === i,
  );

  // Each fact's own source, as the corpus records it (fact_sources, else the
  // entity's sources, best tier first). Numbered when it is on the page list.
  const pageSourceNo = new Map(entity.sources.map((s, i) => [s.id, i + 1]));
  const cEntity = corpus.entities.find((e) => e.id === entity.id);
  const factSources: Record<number, FactSourceRef | undefined> = {};
  // A fact without its own fact_sources rows inherits the entity's whole list;
  // naming the first of those would credit a source that may not say it, so
  // such a fact points at the page's numbered list instead.
  const own = [...(cEntity?.sourceIds ?? [])].sort().join(',');
  for (const f of entity.facts) {
    const cf = cEntity?.facts.find((x) => x.id === f.id);
    const ids = cf?.sourceIds ?? [];
    if (ids.length > 1 && [...ids].sort().join(',') === own) continue;
    const sid = ids.find((id) => pageSourceNo.has(id)) ?? ids[0];
    const src = sid != null ? corpus.sources[sid] : undefined;
    if (src) factSources[f.id] = { n: pageSourceNo.get(src.id) ?? null, title: src.title, url: src.url };
  }

  // Map: this place, then the nearby places that have coordinates.
  const self = cityPoints.find((p) => p.id === entity.id);
  const nearbyIds = new Set(entity.nearby.map((n) => n.id));
  const pins: MiniPin[] = [
    ...(self ? [self] : []),
    ...entity.nearby.map((n) => cityPoints.find((p) => p.id === n.id)).filter((p): p is NonNullable<typeof p> => !!p && nearbyIds.has(p.id)),
  ].map((p) => ({
    name: p.name,
    href: routes.entity(p.stateSlug, p.citySlug, p.category, p.slug, p.countrySlug),
    lat: p.lat,
    lon: p.lon,
    category: p.category,
  }));

  const saveItem = {
    href,
    name: entity.name,
    place: `${entity.cityName} · ${entity.typeLabel}`,
    image: entity.hero ? `/_next/image?url=${encodeURIComponent(entity.hero.url)}&w=256&q=75` /* q must be in next.config images.qualities (default [75]) */ : undefined,
  };

  return (
    <SiteFrame accent={entity.category} verifiedCount={verifiedCount}>
      <JsonLd
        data={[
          breadcrumbLd([
            { label: entity.countryName, href: routes.country(entity.countrySlug) },
            { label: entity.stateName, href: routes.state(entity.stateSlug, entity.countrySlug) },
            { label: entity.cityName, href: cityHref },
            { label: meta.label, href: routes.category(entity.stateSlug, entity.citySlug, entity.category, entity.countrySlug) },
            { label: entity.name, href },
          ]),
          entityLd(entity),
          faqLd(entity.faqs),
        ]}
      />

      {/* ── title ───────────────────────────────────────────────────────── */}
      <header className="wg-shell pt-6 md:pt-8">
        <Breadcrumbs
          items={[
            { label: entity.cityName, href: cityHref },
            { label: meta.label, href: routes.category(entity.stateSlug, entity.citySlug, entity.category, entity.countrySlug) },
            { label: entity.name },
          ]}
        />
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-soft">
              <span className="wg-eyebrow rounded-md border border-accent-500/40 bg-accent-50 px-2 py-1 text-accent-700">
                {entity.typeLabel}
              </span>
              <span>
                in{' '}
                <Link href={cityHref} className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink">
                  {entity.cityName}
                </Link>
                , {entity.regionLabel}
              </span>
            </p>
            <h1 className="mt-3 max-w-[22ch] font-display text-[36px] font-semibold leading-[1.08] tracking-[-0.02em] text-ink md:text-[52px]">
              {entity.name}
            </h1>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
              {entity.lastVerifiedAt && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-verified">
                  <span aria-hidden className="text-[9px]">●</span>
                  Verified {formatDate(entity.lastVerifiedAt)}
                </span>
              )}
              {entity.sources.length > 0 && (
                <a href="#sources" className="text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink">
                  {pluralise(entity.sources.length, 'source')}
                </a>
              )}
              {entity.address && <span className="text-ink-soft">{entity.address}</span>}
            </p>
          </div>
          <div className="hidden flex-none items-center gap-2 lg:flex">
            <SaveButton tone="light" item={saveItem} />
            <Link
              href={planHref}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[14px] font-semibold text-ink hover:bg-sunk"
            >
              Plan a trip to {entity.cityName}
            </Link>
          </div>
        </div>

        {/* Phones and tablets: the facts sit right under the title. */}
        {entity.facts.length > 0 && (
          <div className="mt-6 lg:hidden">
            <VerifiedFacts facts={entity.facts} sources={factSources} variant="grid" />
          </div>
        )}
      </header>

      {/* ── photographs ─────────────────────────────────────────────────── */}
      <div className="wg-shell mt-6 md:mt-8">
        <Gallery images={photos} entityName={entity.name} variant="hero" />
      </div>

      {/* ── body ────────────────────────────────────────────────────────── */}
      <div className="wg-shell grid gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-14 lg:py-14">
        <div className="min-w-0">
          {entity.answer && (
            <div className="border-l-[3px] border-accent-500 pl-5 md:pl-6">
              <p className="wg-eyebrow text-accent-700">Short answer</p>
              <p className="mt-2 max-w-[62ch] font-display text-[19px] leading-[1.55] text-ink md:text-[22px]">{entity.answer}</p>
            </div>
          )}

          {entity.blocks.map((block, i) => (
            <section key={block.id} className="mt-12 max-w-[68ch]">
              <h2 className="font-display text-[24px] font-semibold tracking-[-0.015em] md:text-[28px]">{block.heading}</h2>
              <ProseBody body={block.bodyMd} className="mt-4" />
              {/* One ad, after the first section — never above the fold. */}
              {i === 0 && entity.blocks.length > 1 && <AdSlot name="in-article" />}
            </section>
          ))}

          {(pins.length > 0 || entity.nearby.length > 0) && (
            <section aria-labelledby="nearby-heading" className="mt-14">
              <SectionHeading title={<span id="nearby-heading">Where it is, and what is near</span>} as="h2" />
              {pins.length > 0 && (
                <MiniMap pins={pins} label={`${entity.name} and nearby places`} height={300} />
              )}
              {entity.nearby.length > 0 && (
                <ol className="mt-4 grid gap-2 sm:grid-cols-2">
                  {entity.nearby.map((n) => (
                    <li key={n.id}>
                      <Link
                        href={routes.entity(n.stateSlug, n.citySlug, n.category as never, n.slug, n.countrySlug)}
                        className="flex min-h-12 items-center gap-3 rounded-[var(--radius-inner)] border border-line bg-surface px-4 py-2.5 text-[15px] hover:border-line-strong hover:bg-sunk"
                      >
                        <span className="min-w-0 flex-1 truncate font-medium">{n.name}</span>
                        <span className="wg-mono flex-none text-muted">{formatDistance(n.distanceM)}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}

          {faqItems.length > 0 && (
            <section className="mt-14">
              <SectionHeading title="Questions people ask" as="h2" />
              <Faq items={faqItems} />
            </section>
          )}

          <div className="mt-14 flex flex-col gap-4">
            <SourceList sources={entity.sources} />
            <ReportError path={href} entityId={entity.id} />
          </div>
        </div>

        {/* ── rail ──────────────────────────────────────────────────────── */}
        <aside className="flex flex-col gap-5 lg:sticky lg:top-[96px] lg:self-start">
          {entity.facts.length > 0 && (
            <div className="hidden lg:block">
              <VerifiedFacts facts={entity.facts} sources={factSources} variant="card" />
            </div>
          )}
          <AskPanel
            ctx={`e:${entity.id}`}
            subject={entity.name}
            suggestions={[`When is ${entity.name} open?`, `How long do I need at ${entity.name}?`, `What is near ${entity.name}?`]}
          />
          <AdSlot name="sidebar" className="hidden lg:block" />
        </aside>
      </div>

      {/* ── related ─────────────────────────────────────────────────────── */}
      {entity.related.length > 0 && (
        <section className="border-t border-line bg-sunk py-12 md:py-16">
          <div className="wg-shell">
            <SectionHeading
              title="If you liked this"
              meta={`${pluralise(entity.related.length, 'entry', 'entries')} in the same category`}
              as="h2"
            />
            <ul className="wg-rail">
              {entity.related.map((e) => (
                <li key={e.id}>
                  <RailCard entity={e} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ── phones: sticky actions above the bottom bar ─────────────────── */}
      <div aria-hidden className="h-[68px] lg:hidden" />
      <div className="wg-no-print fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-canvas md:bottom-0 lg:hidden">
        <div className="wg-shell flex h-[64px] items-center gap-2">
          <SaveButton tone="light" item={saveItem} />
          <Link
            href={planHref}
            className="inline-flex h-11 min-w-0 flex-1 items-center justify-center rounded-full bg-ink px-4 text-[14px] font-semibold text-canvas"
          >
            <span className="truncate">Plan a trip to {entity.cityName}</span>
          </Link>
        </div>
      </div>
    </SiteFrame>
  );
}
