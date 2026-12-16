'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { routes } from '@/lib/routes';
import { useSaved } from '@/lib/saved';

/**
 * Phone-only bottom bar (roadmap §10). Four items, thumb-reachable. SiteFrame
 * pads the page by the bar's height so it never covers content.
 */
const ITEMS = [
  { href: routes.home(), label: 'Home', icon: '⌂', match: (p: string) => p === '/' },
  { href: routes.india(), label: 'Explore', icon: '◎', match: (p: string) => p.startsWith('/india') || p.startsWith('/themes') },
  { href: '/search', label: 'Search', icon: '⌕', match: (p: string) => p.startsWith('/search') },
  { href: routes.saved(), label: 'Saved', icon: '♡', match: (p: string) => p.startsWith('/saved') },
] as const;

export function BottomBar() {
  const pathname = usePathname() ?? '/';
  const savedCount = useSaved().length;
  return (
    <nav
      aria-label="Main"
      className="wg-no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/[0.94] backdrop-blur-[12px] md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <ul className="grid h-[60px] grid-cols-4">
        {ITEMS.map((it) => {
          const active = it.match(pathname);
          return (
            <li key={it.label}>
              <Link
                href={it.href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                  active ? 'text-accent-700' : 'text-ink-soft'
                }`}
              >
                <span aria-hidden className="text-[20px] leading-none">
                  {it.label === 'Saved' && savedCount > 0 ? '♥' : it.icon}
                </span>
                {it.label}
                {it.label === 'Saved' && savedCount > 0 && (
                  <span className="sr-only">, {savedCount} saved</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
