'use client';

import Link from 'next/link';
import { removeSaved, useSaved } from '@/lib/saved';
import { routes } from '@/lib/routes';

export function SavedList() {
  const items = useSaved();
  if (items.length === 0) {
    return (
      <div className="rounded-[var(--radius-inner)] border border-line bg-surface p-6 md:p-8">
        <p className="text-[17px] font-semibold">Nothing saved yet.</p>
        <p className="mt-2 text-ink-soft">
          Tap <span aria-hidden>♡</span> Save on any place or food page and it appears here. Saves stay
          in this browser only; nothing is sent to us.
        </p>
        <Link href={routes.india()} className="mt-5 inline-flex h-11 items-center rounded-full bg-ink px-5 text-[15px] font-semibold text-canvas">
          Explore India
        </Link>
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
      {items.map((it) => (
        <li key={it.href} className="flex items-center gap-4 rounded-[var(--radius-inner)] border border-line bg-surface p-3">
          {it.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- already-optimised hero URL, small thumb
            <img src={it.image} alt="" width={72} height={72} className="size-[72px] flex-none rounded-lg object-cover" />
          ) : (
            <span aria-hidden className="size-[72px] flex-none rounded-lg bg-sunk" />
          )}
          <div className="min-w-0 flex-1">
            <Link href={it.href} className="block truncate text-[17px] font-semibold hover:text-accent-700">
              {it.name}
            </Link>
            <p className="truncate text-[14px] text-muted">{it.place}</p>
          </div>
          <button
            type="button"
            onClick={() => removeSaved(it.href)}
            className="flex-none rounded-full px-3 py-2 text-[14px] font-medium text-ink-soft hover:bg-sunk"
          >
            Remove<span className="sr-only"> {it.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
