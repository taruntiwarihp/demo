'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SuggestPanel } from '@/components/search/SuggestPanel';
import { flatten, useDismissOnOutside, useSuggest } from '@/components/search/useSuggest';
import type { Suggestion } from '@/lib/search';

/** The 340px header field. Same resolver, same keyboard model, less chrome. */
export function CompactSearch() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listboxId = useId();

  const { data } = useSuggest(q);
  const items = flatten(data);
  const active = activeIndex >= 0 ? items[activeIndex] : undefined;
  const wrapRef = useDismissOnOutside<HTMLDivElement>(() => setOpen(false));

  function pick(s: Suggestion) {
    setOpen(false);
    setQ('');
    router.push(s.path);
  }

  async function submit() {
    const query = q.trim();
    if (!query) return;
    if (active) return pick(active);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const json = (await res.json()) as { destination: string };
      router.push(json.destination);
    } catch {
      router.push(`/search?q=${encodeURIComponent(query)}`);
    }
    setOpen(false);
  }

  return (
    <div ref={wrapRef} className="relative w-[340px]">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label htmlFor="wg-compact-q" className="sr-only">
          Search
        </label>
        <span aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] text-muted">
          ⌕
        </span>
        <input
          id="wg-compact-q"
          type="search"
          role="combobox"
          aria-expanded={open && items.length > 0}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={active?.id}
          autoComplete="off"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              if (items.length === 0) return;
              e.preventDefault();
              setOpen(true);
              setActiveIndex((i) => {
                const next = e.key === 'ArrowDown' ? i + 1 : i - 1;
                if (next >= items.length) return 0;
                if (next < 0) return items.length - 1;
                return next;
              });
            } else if (e.key === 'Escape') {
              setOpen(false);
              setActiveIndex(-1);
            }
          }}
          placeholder="Search places and food"
          className="h-10 w-full rounded-full border border-line bg-surface pl-9 pr-3 text-[14px] outline-none transition-colors placeholder:text-muted focus:border-accent-500"
        />
        {open && data && <SuggestPanel data={data} activeId={active?.id ?? null} onPick={pick} listboxId={listboxId} compact />}
      </form>
    </div>
  );
}
