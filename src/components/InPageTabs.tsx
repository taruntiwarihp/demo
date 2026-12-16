'use client';

import { useEffect, useState } from 'react';

/**
 * Sticky section tabs for long guide pages (design brief step 6). Plain
 * anchor links, so they work without JavaScript; the script only marks the
 * section you are reading. On phones the bar scrolls sideways.
 *
 * Sits under the sticky header: 60 px bar + 4 px ribbon on phones, 68 + 4 on
 * wider screens.
 */
export function InPageTabs({
  label,
  items,
}: {
  label: string;
  items: { id: string; label: string; show: boolean }[];
}) {
  const shown = items.filter((i) => i.show);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const els = shown.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => !!e);
    if (els.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      // A section counts as "being read" once it crosses the upper third.
      { rootMargin: '-140px 0px -60% 0px' },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ids are static per page
  }, []);

  if (shown.length < 3) return null; // two sections do not need a table of contents

  return (
    <nav
      aria-label={label}
      className="wg-no-print sticky top-[64px] z-30 border-b border-line bg-canvas/[0.94] backdrop-blur-[12px] md:top-[72px]"
    >
      <ul className="wg-shell flex gap-1 overflow-x-auto py-2 [scrollbar-width:none]">
        {shown.map((i) => (
          <li key={i.id} className="flex-none">
            <a
              href={`#${i.id}`}
              aria-current={active === i.id ? 'location' : undefined}
              className={`inline-flex h-9 items-center rounded-full px-3.5 text-[14px] font-medium transition-colors ${
                active === i.id ? 'bg-ink text-canvas' : 'text-ink-soft hover:bg-sunk'
              }`}
            >
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
