'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { routes } from '@/lib/routes';
import { LogoMark } from '@/components/Logo';
import { CloseIcon, MenuIcon, SearchIcon } from '@/components/icons';

/**
 * Mobile is the majority of traffic, so the small-screen nav is a real sheet
 * rather than a squeezed desktop bar. It is the only client component in the
 * header — the header itself stays server-rendered. The bottom bar holds the
 * four main items; this sheet holds everything else.
 */
export function MobileNav({ showSearch }: { showSearch: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Route change closes the sheet — otherwise it survives navigation and the
  // new page renders underneath an open overlay.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    // Lock the body so the page behind does not scroll under the sheet.
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="wg-mobile-sheet"
        className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-sunk"
      >
        <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
        {open ? <CloseIcon size={22} /> : <MenuIcon size={22} />}
      </button>

      {open && (
        <div
          id="wg-mobile-sheet"
          ref={panelRef}
          // The header bar uses backdrop-filter, which makes it the containing
          // block for this fixed sheet: size it from the viewport, not bottom-0.
          className="wg-anim-up fixed inset-x-0 top-[62px] z-40 h-[calc(100dvh-62px)] overflow-y-auto bg-canvas"
        >
          <nav className="wg-shell flex flex-col pb-24 pt-4" aria-label="Menu">
            {showSearch && (
              <Link
                href="/search"
                className="mb-3 flex h-12 items-center gap-3 rounded-[var(--radius-inner)] border border-line-strong bg-surface px-4 text-[15px] text-ink-soft"
              >
                <SearchIcon size={18} /> Search places and food
              </Link>
            )}
            <SheetLink href={routes.world()}>Explore the world</SheetLink>
            <SheetLink href={routes.india()}>India</SheetLink>
            <SheetLink href={routes.themes()}>Themes</SheetLink>
            <SheetLink href="/ask">Ask FactTrail</SheetLink>
            <SheetLink href="/plan">Plan a trip</SheetLink>
            <SheetLink href="/compare">Compare</SheetLink>
            <SheetLink href={routes.saved()}>Saved</SheetLink>
            <div className="my-3 border-t border-line" />
            <SheetLink href={routes.about()} small>
              How we check facts
            </SheetLink>
            <SheetLink href={routes.attributions()} small>
              Attributions
            </SheetLink>
            <p className="mt-6 flex items-center gap-2.5 text-[13px] text-ink-soft">
              <LogoMark size={20} />
              Every fact has a source and a date.
            </p>
          </nav>
        </div>
      )}
    </div>
  );
}

function SheetLink({ href, children, small = false }: { href: string; children: React.ReactNode; small?: boolean }) {
  return (
    <Link
      href={href}
      className={`flex min-h-12 items-center rounded-[var(--radius-inner)] px-3 transition-colors hover:bg-sunk ${
        small ? 'text-[15px] text-ink-soft' : 'font-display text-[20px] font-semibold tracking-[-0.01em]'
      }`}
    >
      {children}
    </Link>
  );
}
