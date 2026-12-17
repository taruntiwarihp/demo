import Link from 'next/link';
import { ProseBody } from '@/components/ProseBody';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { SmartImage } from '@/components/SmartImage';
import { FactChipRow } from '@/components/FactChip';
import { Gallery } from '@/components/Gallery';
import { Faq } from '@/components/Faq';
import { SourceList } from '@/components/SourceList';
import { RailCard } from '@/components/cards';
import { SectionHeading, HeroBreadcrumbs, VerifiedBadge } from '@/components/primitives';
import { AdSlot } from '@/components/AdSlot';
import { SaveButton } from '@/components/SaveButton';
import { ReportError } from '@/components/ReportError';
import { JsonLd, breadcrumbLd, entityLd, faqLd } from '@/lib/structured-data';
import { countVerifiedFacts, getEntity, getAllPublishedPaths } from '@/lib/queries';
import { CATEGORY_META, isCategory, routes } from '@/lib/routes';
import { formatDate, formatDistance, pluralise } from '@/lib/format';
import { buildTimeParams } from '@/lib/prerender';

interface Props {
  params: Promise<{ state: string; city: string; category: string; slug: string }>;
}

async function allParams() {
  const { entityRows } = await getAllPublishedPaths();
  return entityRows.map((r) => ({
    state: r.stateSlug,
    city: r.citySlug,
    category: r.category,
    slug: r.slug,
  }));
}

/** Built on first request, not at build — see lib/prerender.ts. */
export async function generateStaticParams() {
  return buildTimeParams(allParams);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { state, city, category, slug } = await params;
  if (!isCategory(category)) return {};
  const entity = await getEntity(state, city, category, slug);
  if (!entity) return {};

  const canonical = routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug);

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

export const revalidate = 3600;

export default async function EntityPage({ params }: Props) {
  const { state, city, category, slug } = await params;
  if (!isCategory(category)) notFound();

  const entity = await getEntity(state, city, category, slug);
  if (!entity) notFound();

  const verifiedCount = await countVerifiedFacts();
  const meta = CATEGORY_META[entity.category];
  const faqItems = entity.faqs.map((f) => ({ id: f.id, question: f.question, answer: f.answer }));

  return (
    <SiteFrame accent={entity.category} verifiedCount={verifiedCount}>
      <JsonLd
        data={[
          breadcrumbLd([
            { label: 'India', href: routes.india() },
            { label: entity.stateName, href: routes.state(entity.stateSlug) },
            { label: entity.cityName, href: routes.city(entity.stateSlug, entity.citySlug) },
            { label: meta.label, href: routes.category(entity.stateSlug, entity.citySlug, entity.category) },
            {
              label: entity.name,
              href: routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug),
            },
          ]),
          entityLd(entity),
          faqLd(entity.faqs),
        ]}
      />

      {/* ── hero ────────────────────────────────────────────────────────── */}
      <section className="relative min-h-[380px] overflow-hidden md:min-h-[520px]">
        <div className="absolute inset-0">
          <SmartImage
            image={entity.hero}
            alt={entity.name}
            placeholderLabel={`${entity.name} — hero photograph`}
            sizes="100vw"
            priority
            duotone={false}
            className="size-full"
          />
        </div>
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(60% 70% at 15% 20%, rgb(var(--accent-rgb) / 0.34), transparent 70%), radial-gradient(50% 60% at 85% 10%, rgb(var(--accent-rgb) / 0.25), transparent 65%)',
          }}
        />
        <div className="wg-scrim" aria-hidden />

        <div className="wg-shell relative flex min-h-[380px] flex-col justify-end pb-10 pt-24 md:min-h-[520px] md:pb-14">
          <HeroBreadcrumbs
            items={[
              { label: entity.cityName, href: routes.city(entity.stateSlug, entity.citySlug) },
              { label: meta.label, href: routes.category(entity.stateSlug, entity.citySlug, entity.category) },
              { label: entity.typeLabel },
            ]}
          />
          <h1 className="mt-4 max-w-[20ch] font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.02em] text-canvas md:text-[56px]">
            {entity.name}
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {entity.lastVerifiedAt && (
              <VerifiedBadge date={formatDate(entity.lastVerifiedAt)} sources={entity.sources.length} />
            )}
            {entity.address && <p className="text-[14px] text-canvas/80">{entity.address}</p>}
            <SaveButton
              item={{
                href: routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug),
                name: entity.name,
                place: `${entity.cityName} · ${entity.typeLabel}`,
                image: entity.hero ? `/_next/image?url=${encodeURIComponent(entity.hero.url)}&w=256&q=75` /* q must be in next.config images.qualities (default [75]) */ : undefined,
              }}
            />
          </div>
        </div>
      </section>

      {/* ── fact row ────────────────────────────────────────────────────── */}
      {entity.facts.length > 0 && (
        <section className="border-b border-line bg-surface">
          <div className="wg-shell py-5">
            <h2 className="sr-only">Verified facts</h2>
            <FactChipRow facts={entity.facts} showTtl detail />
          </div>
        </section>
      )}

      {/* ── body ────────────────────────────────────────────────────────── */}
      <div className="wg-shell grid gap-10 py-12 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-14 lg:py-16">
        <div className="min-w-0">
          {entity.answer && (
            <div className="rounded-[var(--radius-inner)] border border-accent-500/25 bg-accent-50/60 p-5 md:p-6">
              <p className="wg-eyebrow text-accent-700">Short answer</p>
              <p className="mt-2.5 max-w-[64ch] text-[17px] leading-[1.6] md:text-[19px]">{entity.answer}</p>
            </div>
          )}

          {entity.blocks.map((block, i) => (
            <section key={block.id} className="mt-10">
              <h2 className="wg-rule font-display text-[24px] font-semibold tracking-[-0.015em] md:text-[27px]">
                {block.heading}
              </h2>
              <ProseBody body={block.bodyMd} className="mt-5" />
              {/* One ad, after the first section — never above the fold. */}
              {i === 0 && entity.blocks.length > 1 && <AdSlot name="in-article" />}
            </section>
          ))}

          <section className="mt-12">
            <SectionHeading title="Photographs" as="h2" />
            <Gallery images={entity.gallery} entityName={entity.name} />
          </section>

          {faqItems.length > 0 && (
            <section className="mt-12">
              <SectionHeading title="Questions people ask" as="h2" />
              <Faq items={faqItems} />
            </section>
          )}
        </div>

        {/* ── sidebar ───────────────────────────────────────────────────── */}
        <aside className="flex flex-col gap-5 lg:sticky lg:top-[96px] lg:self-start">
          <SourceList sources={entity.sources} />
          <ReportError path={routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug)} entityId={entity.id} />

          {entity.nearby.length > 0 && (
            <section aria-labelledby="nearby-heading" className="wg-card p-5">
              <h2 id="nearby-heading" className="wg-eyebrow text-muted">
                Nearby
              </h2>
              <ul className="mt-3 flex flex-col gap-2.5">
                {entity.nearby.map((n) => (
                  <li key={n.id}>
                    <Link
                      href={routes.entity(n.stateSlug, n.citySlug, n.category as never, n.slug)}
                      className="flex items-center gap-2.5 text-[14px] transition-colors hover:text-accent-700"
                    >
                      <span
                        aria-hidden
                        className="size-2 flex-none rounded-full"
                        style={{ background: n.category === 'food' ? '#FF5A36' : '#0FB5A0' }}
                      />
                      <span className="min-w-0 flex-1 truncate">{n.name}</span>
                      <span className="wg-mono flex-none text-muted">{formatDistance(n.distanceM)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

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
    </SiteFrame>
  );
}
