import type { Metadata } from 'next';
import { desc } from 'drizzle-orm';
import { SiteFrame } from '@/components/SiteFrame';
import { SectionHeading, Breadcrumbs } from '@/components/primitives';
import { db } from '@/db';
import { sourceRegistry } from '@/db/schema';

export const metadata: Metadata = {
  title: 'Attributions and licences',
  description:
    'The data and image sources behind FactTrail, with their licences and attribution requirements.',
  alternates: { canonical: '/attributions' },
};

export const revalidate = 86400;

/**
 * Generated from the source registry rather than hand-written, so it cannot
 * drift from what the ingestion layer is actually permitted to read. If a
 * source is added in the CMS, it appears here.
 */
export default async function AttributionsPage() {
  const sources = await db
    .select()
    .from(sourceRegistry)
    .orderBy(desc(sourceRegistry.enabled), sourceRegistry.priority, sourceRegistry.name);

  return (
    <SiteFrame>
      <section className="border-b border-line bg-accent-50/50">
        <div className="wg-shell py-10 md:py-16">
          <Breadcrumbs items={[{ label: 'Attributions' }]} />
          <h1 className="mt-5 font-display text-[36px] font-semibold tracking-[-0.02em] md:text-[48px]">
            Attributions and licences
          </h1>
          <p className="mt-4 max-w-[64ch] text-[16px] leading-relaxed text-ink-soft md:text-[18px]">
            Geodata © OpenStreetMap contributors, licensed under the Open Database Licence. The world
            gazetteer — country facts, regions, and every city above 15,000 people with its population
            and time zone — is from{' '}
            <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
              GeoNames
            </a>
            , licensed under CC BY 4.0; airport codes used by search are from OurAirports (public
            domain). Some descriptive text derives from Wikivoyage under CC-BY-SA 3.0. Photography is
            licensed per asset and credited in the image caption.
          </p>
        </div>
      </section>

      <div className="wg-shell py-12 md:py-16">
        <SectionHeading title="Approved sources" meta="Maintained in the CMS, rendered here" />

        <ul className="flex flex-col gap-4">
          {sources.map((s) => (
            <li key={s.id} className="wg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[17px] font-semibold">
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="text-link underline underline-offset-2"
                    >
                      {s.name}
                    </a>
                  </h2>
                  {s.notes && <p className="mt-1.5 max-w-[70ch] text-[14px] leading-relaxed text-ink-soft">{s.notes}</p>}
                </div>
                <div className="flex flex-none flex-wrap items-center gap-2">
                  <span className="wg-chip text-[12px]">Priority {s.priority}</span>
                  {s.license && <span className="wg-chip text-[12px]">{s.license}</span>}
                  {!s.enabled && (
                    <span className="wg-chip border-fact-red-bd bg-fact-red-bg text-[12px] text-fact-red-fg">
                      Not used
                    </span>
                  )}
                </div>
              </div>
              {s.rateLimitNote && <p className="wg-mono mt-3 text-muted">{s.rateLimitNote}</p>}
            </li>
          ))}
        </ul>
      </div>
    </SiteFrame>
  );
}
