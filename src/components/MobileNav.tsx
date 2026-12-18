'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { routes } from '@/lib/routes';

/**
 * Mobile is the majority of traffic, so the small-screen nav is a real sheet
 * rather than a squeezed desktop bar. It is the only client component in the
 * chrome — the header itself stays server-rendered.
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
    <div className="lg:hidden">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="wg-mobile-sheet"
        className="grid size-11 place-items-center rounded-full border border-line bg-surface"
      >
        <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
        <span aria-hidden className="relative block h-3 w-4">
          <span
            className="absolute left-0 block h-0.5 w-4 rounded bg-ink transition-transform duration-200"
            style={{ top: open ? 5 : 0, transform: open ? 'rotate(45deg)' : 'none' }}
          />
          <span
            className="absolute left-0 top-[5px] block h-0.5 w-4 rounded bg-ink transition-opacity duration-200"
            style={{ opacity: open ? 0 : 1 }}
          />
          <span
            className="absolute left-0 block h-0.5 w-4 rounded bg-ink transition-transform duration-200"
            style={{ top: open ? 5 : 10, transform: open ? 'rotate(-45deg)' : 'none' }}
          />
        </span>
      </button>

      {open && (
        <div
          id="wg-mobile-sheet"
          ref={panelRef}
          className="wg-anim-up fixed inset-x-0 top-[64px] z-40 border-b border-line bg-canvas shadow-lift"
        >
          <nav className="wg-shell flex flex-col gap-1 py-4" aria-label="Menu">
            {showSearch && (
              <Link
                href="/search"
                className="mb-2 flex h-12 items-center gap-3 rounded-2xl border border-line bg-surface px-4 text-[15px] text-ink-soft"
              >
                <span aria-hidden>⌕</span> Search places and food
              </Link>
            )}
            <SheetLink href={routes.india()}>India</SheetLink>
            <SheetLink href={routes.world()}>World</SheetLink>
            <SheetLink href={routes.themes()}>Themes</SheetLink>
            <SheetLink href={routes.saved()}>Saved</SheetLink>
            <SheetLink href={routes.about()}>How we verify</SheetLink>
            <SheetLink href={routes.attributions()}>Attributions</SheetLink>
          </nav>
        </div>
      )}
    </div>
  );
}

function SheetLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex h-12 items-center rounded-xl px-3 text-[17px] font-medium transition-colors hover:bg-accent-50"
    >
      {children}
    </Link>
  );
}
