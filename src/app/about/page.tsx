import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { SectionHeading, Breadcrumbs, AnswerBox, Step } from '@/components/primitives';
import { FACT_TYPES, TRAVEL_FACT_TYPES, ttlLabel, type TravelFactTypeKey } from '@/lib/facts';
import { countVerifiedFacts } from '@/lib/queries';
import { numberFmt } from '@/lib/format';

export const metadata: Metadata = {
  title: 'How we verify',
  description:
    'Every fact on FactTrail carries a source, a verification date and an expiry. Here is exactly how that works.',
  alternates: { canonical: '/about' },
};

export const revalidate = 3600;

export default async function AboutPage() {
  const verifiedCount = await countVerifiedFacts();
  const types = TRAVEL_FACT_TYPES.map((t) => [t, FACT_TYPES[t]] as const);

  return (
    <SiteFrame verifiedCount={verifiedCount}>
      <section className="border-b border-line">
        <div className="wg-shell py-10 md:py-16">
          <Breadcrumbs items={[{ label: 'How we check facts' }]} />
          <p className="wg-kicker mt-6">Trust</p>
          <h1 className="mt-2 font-display text-[36px] font-semibold leading-[1.08] tracking-[-0.025em] md:text-[52px]">
            How we check facts
          </h1>
          <div className="mt-7 max-w-[70ch]">
            <AnswerBox eyebrow="In short">
              Every factual claim on this site is stored separately from the prose around it, with
              the source it came from, the date it was checked and the date it stops being
              trustworthy. When a claim expires it disappears from the page and the entry goes back
              to an editor. Right now {numberFmt.format(verifiedCount)} claims are live and inside
              their window.
            </AnswerBox>
          </div>
        </div>
      </section>

      <div className="wg-shell py-12 md:py-16">
        <section className="mb-16">
          <SectionHeading title="Three rules" />
          <ol className="grid gap-6 md:grid-cols-3 md:gap-8">
            <Step n={1} title="Every fact has a source">
              Each fact links to where it came from, and official sources come first.
            </Step>
            <Step n={2} title="Every fact has a date">
              Each fact shows when we checked it and when it runs out.
            </Step>
            <Step n={3} title="Old facts come down">
              An expired fact leaves the page and goes back to an editor.
            </Step>
          </ol>
        </section>

        <section className="mb-14">
          <SectionHeading title="Facts expire on a schedule" />
          <p className="wg-prose mb-7">
            A price is not wrong a year later — it is simply no longer something we checked. Each
            type of claim carries its own shelf life, printed on the chip itself.
          </p>

          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="How long each type of claim stays valid">
            <table className="w-full min-w-[520px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line">
                  <th className="wg-eyebrow py-3 text-muted">Claim</th>
                  <th className="wg-eyebrow py-3 text-muted">Expires after</th>
                  <th className="wg-eyebrow py-3 text-muted">Why</th>
                </tr>
              </thead>
              <tbody>
                {types.map(([key, t]) => (
                  <tr key={key} className="border-b border-line/60">
                    <td className="py-3 text-[15px] font-semibold">
                      <span aria-hidden className="mr-2">
                        {t.icon}
                      </span>
                      {t.label}
                    </td>
                    <td className="py-3 font-mono text-[14px] text-ink-soft">{ttlLabel(t.ttlDays)}</td>
                    <td className="py-3 text-[14px] text-ink-soft">{REASONS[key]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mb-14">
          <SectionHeading title="Where the facts come from" />
          <p className="wg-prose">
            Official and institutional sources carry factual claims: the Archaeological Survey of
            India and UNESCO for monuments, state tourism departments for timings and festivals,
            Wikidata and OpenStreetMap for identifiers and coordinates. Commercial and
            user-generated sources are not used for facts. Where a claim rests on an editor
            visiting in person, it says so, with the date.
          </p>
          <p className="wg-prose mt-4">
            We do not scrape Google Maps or Places, or any travel site whose terms prohibit it. The
            full list of approved sources, with their licences and whether automated access is
            permitted, is maintained inside the CMS rather than in a document that drifts.
          </p>
        </section>

        <section className="mb-14">
          <SectionHeading title="What AI does and does not do" />
          <p className="wg-prose">
            Drafting, summarising and classification are assisted. Facts are not. A model may
            arrange evidence into readable prose; it may not introduce a price, an opening time or a
            ranking that no source supports. Every published page has passed a human editor, and
            the evidence behind each claim is stored separately from the sentence that reports it —
            so the copy can be rewritten without the evidence being lost.
          </p>
        </section>

        <section>
          <SectionHeading title="Photography" />
          <p className="wg-prose">
            No image appears on this site without a rights record: provider, creator, licence,
            original URL, acquisition date and permitted use. An asset without a completed record
            does not render, at any size. Where an image is licensed on terms that require it to be
            served from the provider, it is — we do not re-host what we are not permitted to
            re-host.
          </p>
        </section>
      </div>
    </SiteFrame>
  );
}

const REASONS: Record<TravelFactTypeKey, string> = {
  price: 'Prices and entry fees change without notice.',
  opening_hours: 'Seasonal and festival changes are common.',
  duration: 'How long a visit takes rarely changes.',
  veg_status: 'Kitchens change policy occasionally.',
  signature: 'Menus shift, but slowly.',
  crowd: 'Patterns hold for about a season and a year.',
  transit: 'Stations and routes are long-lived.',
  season: 'Tied to the calendar, re-checked yearly.',
  accessibility: 'Facilities are upgraded periodically.',
  contact: 'Numbers and addresses move.',
};
