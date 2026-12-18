'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { routes } from '@/lib/routes';
import { useSaved } from '@/lib/saved';
import { AskIcon, CompassIcon, HeartIcon, SearchIcon } from '@/components/icons';

/**
 * Phone-only bottom bar (roadmap §10): Explore · Search · Ask · Saved.
 * Thumb-reachable, each a full-width 60px target. SiteFrame pads the page by
 * the bar's height so it never covers content.
 */
const ITEMS = [
  {
    href: routes.world(),
    label: 'Explore',
    Icon: CompassIcon,
    match: (p: string) =>
      p === '/' || p.startsWith('/world') || p.startsWith('/india') || p.startsWith('/themes'),
  },
  { href: '/search', label: 'Search', Icon: SearchIcon, match: (p: string) => p.startsWith('/search') },
  {
    href: '/ask',
    label: 'Ask',
    Icon: AskIcon,
    match: (p: string) => p.startsWith('/ask') || p.startsWith('/plan') || p.startsWith('/compare'),
  },
  { href: routes.saved(), label: 'Saved', Icon: HeartIcon, match: (p: string) => p.startsWith('/saved') },
] as const;

export function BottomBar() {
  const pathname = usePathname() ?? '/';
  const savedCount = useSaved().length;
  return (
    <nav
      aria-label="Main"
      className="wg-no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas/[0.96] backdrop-blur-[10px] md:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <ul className="grid h-[60px] grid-cols-4">
        {ITEMS.map(({ href, label, Icon, match }) => {
          const active = match(pathname);
          const saved = label === 'Saved' && savedCount > 0;
          return (
            <li key={label}>
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                  active ? 'text-accent-700' : 'text-ink-soft'
                }`}
              >
                {active && <span aria-hidden className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-accent-500" />}
                {label === 'Saved' ? <HeartIcon size={22} filled={saved} /> : <Icon size={22} />}
                {label}
                {saved && <span className="sr-only">, {savedCount} saved</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
