import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { EntityCard } from '@/components/cards';
import { SectionHeading, Breadcrumbs, AnswerBox, EmptyState, PillLink } from '@/components/primitives';
import { AdSlot } from '@/components/AdSlot';
import { JsonLd, breadcrumbLd, itemListLd } from '@/lib/structured-data';
import { countVerifiedFacts, getEntityCards, getTheme, getThemes } from '@/lib/queries';
import { routes } from '@/lib/routes';
import { pluralise } from '@/lib/format';
import { buildTimeParams } from '@/lib/prerender';

interface Props {
  params: Promise<{ slug: string }>;
}

async function allParams() {
  const themes = await getThemes();
  return themes.map((t) => ({ slug: t.slug }));
}

/** Built on first request, not at build — see lib/prerender.ts. */
export async function generateStaticParams() {
  return buildTimeParams(allParams);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const theme = await getTheme(slug);
  if (!theme) return {};

  return {
    title: theme.name,
    description: theme.blurb ?? `${theme.name} across India — sourced and dated.`,
    alternates: { canonical: routes.theme(theme.slug) },
  };
}

export const revalidate = 3600;

export default async function ThemePage({ params }: Props) {
  const { slug } = await params;
  const theme = await getTheme(slug);
  if (!theme) notFound();

  const [entities, verifiedCount] = await Promise.all([
    getEntityCards({ themeId: theme.id, limit: 60 }),
    countVerifiedFacts(),
  ]);

  // Grouping by city turns a flat list into an itinerary, which is what
  // someone browsing a theme is usually building.
  const byCity = new Map<string, typeof entities>();
  for (const e of entities) {
    const list = byCity.get(e.cityName) ?? [];
    list.push(e);
    byCity.set(e.cityName, list);
  }

  return (
    <SiteFrame accent={theme.accent === 'shopping' ? 'brand' : theme.accent} verifiedCount={verifiedCount}>
      <JsonLd
        data={[
          breadcrumbLd([
            { label: 'Themes', href: routes.themes() },
            { label: theme.name, href: routes.theme(theme.slug) },
          ]),
          itemListLd(
            entities.map((e) => ({
              name: e.name,
              url: routes.entity(e.stateSlug, e.citySlug, e.category, e.slug, e.countrySlug),
            })),
          ),
        ]}
      />

      <section className="relative overflow-hidden border-b border-line bg-accent-50">
        <div
          aria-hidden
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(60% 80% at 80% 0%, rgb(var(--accent-rgb) / 0.22), transparent 70%)',
          }}
        />
        <div className="wg-shell relative py-10 md:py-16">
          <Breadcrumbs items={[{ label: 'Themes', href: routes.themes() }, { label: theme.name }]} />
          <p aria-hidden className="mt-5 text-[34px] leading-none">
            {theme.emoji}
          </p>
          <h1 className="mt-3 font-display text-[34px] font-semibold tracking-[-0.02em] text-accent-900 md:text-[48px]">
            {theme.name}
          </h1>
          {theme.blurb && (
            <div className="mt-6 max-w-[70ch]">
              <AnswerBox eyebrow="In short">
                {theme.blurb} We have {pluralise(entities.length, 'entry', 'entries')} under this
                theme across {pluralise(byCity.size, 'city', 'cities')}.
              </AnswerBox>
            </div>
          )}
        </div>
      </section>

      <div className="wg-shell py-12 md:py-16">
        {entities.length === 0 ? (
          <EmptyState
            title="Nothing under this theme yet"
            body="Themes fill as entries are published and tagged. This one is defined but still empty."
            action={<PillLink href={routes.themes()} variant="outline">All themes</PillLink>}
          />
        ) : (
          [...byCity.entries()].map(([cityName, list], i) => (
            <section key={cityName} className="mb-14">
              <SectionHeading title={cityName} meta={pluralise(list.length, 'entry', 'entries')} />
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((e) => (
                  <EntityCard key={e.id} entity={e} />
                ))}
              </div>
              {i === 0 && byCity.size > 2 && <AdSlot name="listing-inline" />}
            </section>
          ))
        )}
      </div>
    </SiteFrame>
  );
}
