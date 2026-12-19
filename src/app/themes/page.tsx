import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { SectionHeading, Breadcrumbs } from '@/components/primitives';
import { JsonLd, breadcrumbLd } from '@/lib/structured-data';
import { countVerifiedFacts, getThemes } from '@/lib/queries';
import { routes } from '@/lib/routes';
import { pluralise } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Explore India by theme',
  description:
    'Forts, temples, markets, food trails and festivals across India — one entry can belong to several journeys without duplicating a page.',
  alternates: { canonical: '/themes' },
};

export const revalidate = 3600;

export default async function ThemesPage() {
  const [themes, verifiedCount] = await Promise.all([getThemes(), countVerifiedFacts()]);

  return (
    <SiteFrame verifiedCount={verifiedCount}>
      <JsonLd data={breadcrumbLd([{ label: 'Themes', href: '/themes' }])} />

      <section className="border-b border-line">
        <div className="wg-shell py-10 md:py-16">
          <Breadcrumbs items={[{ label: 'Themes' }]} />
          <h1 className="mt-6 font-display text-[36px] font-semibold leading-[1.08] tracking-[-0.025em] md:text-[52px]">
            Explore India by theme
          </h1>
          <p className="mt-4 max-w-[58ch] text-[16px] leading-relaxed text-ink-soft md:text-[18px]">
            Pick what you love and see every checked place for it. One place can sit in several themes:
            Amer Fort is under Forts, Heritage and Photography.
          </p>
        </div>
      </section>

      <div className="wg-shell py-12 md:py-16">
        <SectionHeading title="All themes" meta={pluralise(themes.length, 'theme')} />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {themes.map((t) => (
            <li key={t.id}>
              <Link
                href={routes.theme(t.slug)}
                data-accent={t.accent}
                className="wg-card wg-card-hover flex h-full flex-col gap-3 p-6"
              >
                <span
                  aria-hidden
                  className="grid size-12 place-items-center rounded-[var(--radius-inner)] bg-accent-50 text-[24px] leading-none"
                >
                  {t.emoji}
                </span>
                <span className="mt-1 font-display text-[21px] font-semibold leading-tight tracking-[-0.015em]">
                  {t.name}
                </span>
                {t.blurb && <span className="text-[14px] leading-relaxed text-ink-soft">{t.blurb}</span>}
                <span className="mt-auto flex items-center justify-between border-t border-line pt-3 text-[13px]">
                  <span className="text-ink-soft">{pluralise(t.n, 'place', 'places')}</span>
                  <span className="font-semibold text-accent-700">
                    See all <span aria-hidden>→</span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </SiteFrame>
  );
}
