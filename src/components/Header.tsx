import Link from 'next/link';
import { routes } from '@/lib/routes';
import { numberFmt } from '@/lib/format';
import { CompactSearch } from '@/components/search/CompactSearch';
import { MobileNav } from '@/components/MobileNav';
import { Logo } from '@/components/Logo';
import { HeartIcon, SearchIcon } from '@/components/icons';

/**
 * Site header (roadmap §10). Desktop: logo · Explore · India · Themes · Ask,
 * then search and Saved on the right. Phones get logo, a search button and the
 * menu; the bottom bar carries the four main items. Cars stays out of the nav
 * until it has public content (§10: nothing without content behind it).
 */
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

      <div className="border-b border-line bg-canvas/[0.92] backdrop-blur-[10px]">
        <div className="wg-shell flex h-[60px] items-center gap-2 md:h-[68px] md:gap-8">
          <Link href={routes.home()} className="flex min-h-11 items-center" aria-label="FactTrail home">
            <Logo size={28} />
          </Link>

          <nav aria-label="Main" className="hidden items-center gap-0.5 md:flex">
            <HeaderLink href={routes.world()}>Explore</HeaderLink>
            <HeaderLink href={routes.india()}>India</HeaderLink>
            <HeaderLink href={routes.themes()}>Themes</HeaderLink>
            <HeaderLink href="/ask">Ask</HeaderLink>
          </nav>

          <div className="flex-1" />

          {showSearch && (
            <>
              <div className="hidden xl:block">
                <CompactSearch />
              </div>
              <Link
                href="/search"
                className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-sunk xl:hidden"
              >
                <SearchIcon />
                <span className="sr-only">Search</span>
              </Link>
            </>
          )}

          {typeof verifiedCount === 'number' && verifiedCount > 0 && (
            <p className="hidden items-center gap-1.5 text-[13px] font-semibold text-verified 2xl:flex">
              <span aria-hidden className="size-1.5 rounded-full bg-verified" />
              {numberFmt.format(verifiedCount)} facts checked
            </p>
          )}

          <Link
            href={routes.saved()}
            className="hidden h-11 items-center gap-2 rounded-full px-3 text-[15px] font-medium text-ink transition-colors hover:bg-sunk md:flex"
          >
            <HeartIcon size={18} />
            Saved
          </Link>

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
      className="flex h-11 items-center rounded-full px-3.5 text-[15px] font-medium text-ink transition-colors hover:bg-sunk hover:text-accent-700"
    >
      {children}
    </Link>
  );
}
