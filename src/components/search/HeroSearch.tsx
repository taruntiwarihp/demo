'use client';

import { useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SuggestPanel } from '@/components/search/SuggestPanel';
import { flatten, useDismissOnOutside, useSuggest } from '@/components/search/useSuggest';
import type { Suggestion } from '@/lib/search';

const TRENDING = [
  'Best food in Jaipur',
  'Things to do in Jaipur',
  'Cheap food in Delhi',
  'Bombay street food',
  'Where do locals eat',
];

/**
 * The home hero search.
 *
 * `showTelemetry` exposes the resolver stage and latency. It is genuinely
 * useful in a demo and during QA, and it is the clearest possible statement of
 * what this site is — but it is off by default in production because most
 * visitors arrive from an ad or a search result and want an answer, not a
 * trace.
 */
export function HeroSearch({ showTelemetry = false }: { showTelemetry?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const { data, telemetry } = useSuggest(q);
  const items = flatten(data);
  const active = activeIndex >= 0 ? items[activeIndex] : undefined;

  const wrapRef = useDismissOnOutside<HTMLDivElement>(() => setOpen(false));

  function pick(s: Suggestion) {
    setOpen(false);
    router.push(s.path);
  }

  async function submit() {
    const query = q.trim();
    if (!query) return;
    if (active) return pick(active);

    setSubmitting(true);
    try {
      // Resolve server-side so the four-stage result — including the honest
      // fallback — decides the destination, not the client.
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const json = (await res.json()) as { destination: string };
      router.push(json.destination);
    } catch {
      router.push(`/search?q=${encodeURIComponent(query)}`);
    } finally {
      setSubmitting(false);
      setOpen(false);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (items.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => {
        const next = e.key === 'ArrowDown' ? i + 1 : i - 1;
        // Wrap in both directions — the list is short and wrapping is faster
        // than hitting an invisible wall.
        if (next >= items.length) return 0;
        if (next < 0) return items.length - 1;
        return next;
      });
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      void submit();
      return;
    }
    if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="relative">
          <label htmlFor="wg-hero-q" className="sr-only">
            Search places and food across India
          </label>
          <span aria-hidden className="pointer-events-none absolute left-6 top-1/2 -translate-y-1/2 text-[19px] text-muted">
            ⌕
          </span>
          <input
            ref={inputRef}
            id="wg-hero-q"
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
            onKeyDown={onKeyDown}
            placeholder="Try “best street food in Bandra under 200”"
            className="h-14 w-full rounded-full border-0 bg-surface pl-[52px] pr-[112px] text-[16px] text-ink shadow-[var(--shadow-search)] outline-none placeholder:text-muted md:h-16 md:pl-[58px] md:pr-[132px] md:text-[18px]"
          />
          <button
            type="submit"
            disabled={submitting}
            className="absolute right-[7px] top-1/2 h-[42px] -translate-y-1/2 rounded-full bg-brand px-5 text-[14px] font-bold text-[#2B1400] transition hover:brightness-[0.97] disabled:opacity-70 md:h-[50px] md:px-6 md:text-[15px]"
          >
            {submitting ? '…' : 'Search'}
          </button>
        </div>

        {open && data && <SuggestPanel data={data} activeId={active?.id ?? null} onPick={pick} listboxId={listboxId} />}
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-semibold text-canvas/70">Trending</span>
        {TRENDING.map((t) => (
          <button
            key={t}
            type="button"
            // Fills the field rather than navigating — it demonstrates the
            // resolver instead of skipping past it.
            onClick={() => {
              setQ(t);
              setOpen(true);
              inputRef.current?.focus();
            }}
            className="rounded-full border border-canvas/20 bg-canvas/10 px-3 py-1.5 text-[12px] text-canvas/90 backdrop-blur-sm transition hover:bg-canvas/20"
          >
            {t}
          </button>
        ))}
      </div>

      {showTelemetry && telemetry && (
        <p className="wg-mono mt-3 flex flex-wrap items-center gap-2 text-canvas/60">
          <span
            className="rounded px-1.5 py-0.5 text-[#1A1410]"
            style={{
              background: ['#A3E635', '#7DD3FC', '#C4B5FD', '#FDBA74'][telemetry.stage - 1] ?? '#A3E635',
            }}
          >
            stage {telemetry.stage} · {telemetry.stageLabel}
          </span>
          <span>{telemetry.latencyMs} ms</span>
          <span className="truncate">{JSON.stringify(telemetry.intent)}</span>
        </p>
      )}
    </div>
  );
}
