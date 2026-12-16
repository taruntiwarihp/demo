import type { ReactNode } from 'react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { BottomBar } from '@/components/BottomBar';

export type Accent = 'brand' | 'places' | 'food' | 'culture' | 'experiences';

/**
 * Every page renders inside this. The `accent` prop is the single switch that
 * recolours the header ribbon, section rules, chips, hero mesh and links —
 * because `data-accent` re-declares --accent-* for the whole subtree and no
 * component below hardcodes a colour.
 */
export function SiteFrame({
  accent = 'brand',
  children,
  showHeaderSearch = true,
  verifiedCount,
}: {
  accent?: Accent;
  children: ReactNode;
  showHeaderSearch?: boolean;
  verifiedCount?: number;
}) {
  return (
    <div data-accent={accent} className="flex min-h-screen flex-col pb-[calc(60px+env(safe-area-inset-bottom))] md:pb-0">
      <Header showSearch={showHeaderSearch} verifiedCount={verifiedCount} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <Footer />
      <BottomBar />
    </div>
  );
}
