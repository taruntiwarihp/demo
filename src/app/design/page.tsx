import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { SectionHeading, AnswerBox, VerifiedBadge, EmptyState, PillLink, Breadcrumbs } from '@/components/primitives';
import { FactChip, FactChipRow } from '@/components/FactChip';
import { SaveButton } from '@/components/SaveButton';
import { EntityCard, CityCard } from '@/components/cards';
import { FACT_TYPES, TRAVEL_FACT_TYPES, type FactTypeKey } from '@/lib/facts';
import { getCities, getEntityCards, type FactRef } from '@/lib/queries';
import { routes } from '@/lib/routes';

/**
 * The living style guide (design brief step 8): every component and its states
 * on one page, rendered by the real components with real data where the data
 * exists. Not for readers or search engines.
 */
export const metadata: Metadata = {
  title: 'Design system',
  robots: { index: false, follow: false },
};

export const revalidate = 3600;

const COLOURS = [
  ['canvas', 'Page background'],
  ['surface', 'Cards'],
  ['sunk', 'Recessed areas'],
  ['line', 'Borders'],
  ['ink', 'Text'],
  ['ink-soft', 'Secondary text'],
  ['muted', 'Labels (4.5:1 minimum)'],
  ['brand', 'Brand orange'],
  ['link', 'Links'],
  ['verified', 'Verified'],
  ['warn', 'Warnings'],
] as const;

const TYPE = [
  ['Display 56', 'font-display text-[56px] font-semibold leading-[1.05] tracking-[-0.02em]'],
  ['Display 36', 'font-display text-[36px] font-semibold tracking-[-0.02em]'],
  ['Heading 22', 'font-display text-[22px] font-semibold'],
  ['Body 17', 'text-[17px] leading-relaxed'],
  ['Small 14', 'text-[14px] text-ink-soft'],
  ['Eyebrow', 'wg-eyebrow text-muted'],
  ['Mono', 'wg-mono text-muted'],
] as const;

function sampleFact(type: FactTypeKey, i: number): FactRef {
  const now = new Date();
  const ttl = FACT_TYPES[type].ttlDays;
  return {
    id: -1 - i, // negative: can never clash with a real fact's popover id
    type,
    key: type,
    value: `Sample ${FACT_TYPES[type].label.toLowerCase()}`,
    numericValue: null,
    ttlDays: ttl,
    verifiedAt: now,
    expiresAt: new Date(now.getTime() + ttl * 86_400_000),
    confidence: 'high',
  };
}

export default async function DesignPage() {
  const [entities, cities] = await Promise.all([getEntityCards({ limit: 2 }), getCities({ limit: 2 })]);
  const samples = (TRAVEL_FACT_TYPES as FactTypeKey[]).map(sampleFact);

  return (
    <SiteFrame>
      <div className="wg-shell py-10 md:py-16">
        <Breadcrumbs items={[{ label: 'Design system' }]} />
        <h1 className="mt-5 font-display text-[36px] font-semibold tracking-[-0.02em] md:text-[48px]">
          Design system
        </h1>
        <p className="mt-3 max-w-[62ch] text-ink-soft">
          Every building block of FactTrail, drawn by the real components. Hidden from search engines.
          The direction is in docs/PHASE1_DESIGN_BRIEF.md.
        </p>

        <section className="mt-14">
          <SectionHeading title="Colours" />
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {COLOURS.map(([name, use]) => (
              <li key={name} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
                <span aria-hidden className="size-10 flex-none rounded-lg border border-line" style={{ background: `var(--color-${name})` }} />
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold">{name}</span>
                  <span className="block truncate text-[13px] text-ink-soft">{use}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-14">
          <SectionHeading title="Type" meta="Fraunces for display, Geist for text" />
          <ul className="flex flex-col gap-4">
            {TYPE.map(([name, cls]) => (
              <li key={name} className="flex flex-col gap-1 border-b border-line pb-4 md:flex-row md:items-baseline md:gap-6">
                <span className="wg-mono w-28 flex-none text-muted">{name}</span>
                <span className={cls}>Every fact checked</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-14">
          <SectionHeading title="Fact chips" meta="Plain, with shelf life, and tappable (opens when it was checked)" />
          <FactChipRow facts={samples} />
          <FactChipRow facts={samples} showTtl className="mt-3" />
          <div className="mt-3">
            <FactChip fact={samples[0]!} showTtl detail />
          </div>
        </section>

        <section className="mt-14">
          <SectionHeading title="Buttons and badges" />
          <div className="flex flex-wrap items-center gap-3">
            <PillLink href={routes.india()}>Primary link</PillLink>
            <PillLink href={routes.india()} variant="outline">
              Outline link
            </PillLink>
            <SaveButton tone="light" item={{ href: '/design#save', name: 'Design sample', place: 'Style guide' }} />
            <span className="rounded-xl bg-ink p-3">
              <SaveButton item={{ href: '/design#save-dark', name: 'Design sample (dark)', place: 'Style guide' }} />
            </span>
            <span className="rounded-xl bg-ink p-3">
              <VerifiedBadge date="16 Dec 2026" sources={3} />
            </span>
          </div>
        </section>

        <section className="mt-14 max-w-[72ch]">
          <SectionHeading title="Answer box" />
          <AnswerBox>
            A 40–60 word answer that stands on its own, written from the facts on the page and nothing else.
          </AnswerBox>
        </section>

        {entities.length > 0 && (
          <section className="mt-14">
            <SectionHeading title="Cards" meta="Real entries" />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {entities.map((e) => (
                <EntityCard key={e.id} entity={e} />
              ))}
              {cities.map((c) => (
                <CityCard key={c.id} city={c} />
              ))}
            </div>
          </section>
        )}

        <section className="mt-14">
          <SectionHeading title="Empty state" />
          <EmptyState title="Nothing here yet" body="Say what we do cover, then offer one action." action={<PillLink href={routes.india()}>Explore India</PillLink>} />
        </section>
      </div>
    </SiteFrame>
  );
}
