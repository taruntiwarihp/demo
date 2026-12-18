import Link from 'next/link';
import { routes } from '@/lib/routes';
import { numberFmt } from '@/lib/format';
import { CompactSearch } from '@/components/search/CompactSearch';
import { MobileNav } from '@/components/MobileNav';

export function Header({
  showSearch = true,
  verifiedCount,
}: {
  showSearch?: boolean;
  verifiedCount?: number;
}) {
  return (
    <header className="sticky top-0 z-50">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-canvas"
      >
        Skip to content
      </a>

      <div className="border-b border-line bg-canvas/[0.86] backdrop-blur-[12px]">
        <div className="wg-shell flex h-[60px] items-center gap-4 md:h-[68px] md:gap-6">
          <Link href={routes.home()} className="flex items-center gap-2.5" aria-label="FactTrail home">
            <span
              aria-hidden
              className="block size-[26px] rounded-lg"
              style={{ background: 'linear-gradient(140deg,#FF8A1F,#FF5A36 55%,#0FB5A0)' }}
            />
            <span className="font-display text-[21px] font-bold tracking-[-0.02em]">FactTrail</span>
          </Link>

          <nav aria-label="Categories" className="hidden items-center gap-1 md:flex">
            <HeaderLink href={routes.themes()}>Themes</HeaderLink>
            <HeaderLink href={routes.india()}>India</HeaderLink>
            <HeaderLink href={routes.world()}>World</HeaderLink>
            <HeaderLink href={routes.saved()}>Saved</HeaderLink>
          </nav>

          <div className="flex-1" />

          {showSearch && (
            <div className="hidden lg:block">
              <CompactSearch />
            </div>
          )}

          {typeof verifiedCount === 'number' && verifiedCount > 0 && (
            <p className="hidden items-center gap-1.5 text-[13px] font-semibold text-verified xl:flex">
              <span aria-hidden className="text-[10px]">
                ●
              </span>
              {numberFmt.format(verifiedCount)} facts verified
            </p>
          )}

          <MobileNav showSearch={showSearch} />
        </div>
      </div>

      {/* The ambient category signal. */}
      <div className="wg-ribbon" aria-hidden />
    </header>
  );
}

function HeaderLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="rounded-full px-3 py-2 text-[15px] font-medium transition-colors hover:bg-accent-50 hover:text-accent-700"
    >
      {children}
    </Link>
  );
}
