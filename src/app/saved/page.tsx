import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs } from '@/components/primitives';
import { SavedList } from '@/components/SavedList';

export const metadata: Metadata = {
  title: 'Saved',
  description: 'Places and food you saved on FactTrail, kept in this browser only.',
  alternates: { canonical: '/saved' },
  // Personal, browser-only list: nothing here for a search engine.
  robots: { index: false, follow: true },
};

export default function SavedPage() {
  return (
    <SiteFrame>
      <section className="wg-shell py-10 md:py-16">
        <Breadcrumbs items={[{ label: 'Saved' }]} />
        <h1 className="mb-8 mt-6 font-display text-[36px] font-semibold leading-[1.08] tracking-[-0.025em] md:text-[52px]">
          Saved
        </h1>
        <SavedList />
      </section>
    </SiteFrame>
  );
}
