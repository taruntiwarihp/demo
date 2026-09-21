'use client';

import { useState, useTransition } from 'react';
import { clearImages, unclearImage } from '@/app/admin/actions';

export interface MediaItem {
  id: number;
  url: string;
  provider: string;
  author: string | null;
  license: string;
  licenseUrl: string | null;
  attribution: string;
  width: number | null;
  height: number | null;
  cleared: boolean;
  notes: string | null;
  usedBy: string | null;
  attachments: number;
}

/**
 * Bulk clearing with a visible selection.
 *
 * Clearing is a rights decision, so the licence, creator and source page are
 * on the card itself — not one click away. Selecting all is available because
 * a batch from one provider under one licence is a legitimate single decision;
 * the audit log records each asset individually regardless.
 */
export function MediaGrid({ items, canClear }: { items: MediaItem[]; canClear: boolean }) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [pending, startTransition] = useTransition();

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectable = items.filter((i) => !i.cleared);

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[#E3E0DA] bg-white p-12 text-center">
        <p className="text-[15px] font-medium">Nothing here</p>
        <p className="mt-1 text-[13px] text-ink-soft">
          Run <code className="font-mono">npm run images:fetch</code> to acquire imagery for entries that have none.
        </p>
      </div>
    );
  }

  return (
    <>
      {canClear && selectable.length > 0 && (
        <div className="sticky top-[56px] z-30 mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#E3E0DA] bg-white/95 px-4 py-3 backdrop-blur">
          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={selected.size === selectable.length && selectable.length > 0}
              onChange={(e) =>
                setSelected(e.target.checked ? new Set(selectable.map((i) => i.id)) : new Set())
              }
              className="size-4"
            />
            Select all {selectable.length} awaiting clearance
          </label>

          <span className="text-[13px] text-ink-soft">{selected.size} selected</span>

          <button
            type="button"
            disabled={selected.size === 0 || pending}
            onClick={() =>
              startTransition(async () => {
                await clearImages([...selected]);
                setSelected(new Set());
              })
            }
            className="ml-auto inline-flex h-9 items-center rounded-lg bg-brand px-4 text-[13px] font-semibold text-[#2B1400] transition hover:brightness-[0.97] disabled:opacity-50"
          >
            {pending ? 'Clearing…' : `Clear ${selected.size || ''} for publication`}
          </button>
        </div>
      )}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map((item) => (
          <li key={item.id} className="overflow-hidden rounded-xl border border-[#E3E0DA] bg-white">
            <div className="relative aspect-[4/3] bg-[#EFEDE8]">
              {/* Plain img: these are arbitrary remote hosts under review, and
                  routing them through the optimiser before they are cleared
                  would cache an asset we may reject. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.url}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />

              {canClear && !item.cleared && (
                <label className="absolute left-2 top-2 flex size-7 cursor-pointer items-center justify-center rounded-md bg-white/95 shadow">
                  <input
                    type="checkbox"
                    checked={selected.has(item.id)}
                    onChange={() => toggle(item.id)}
                    className="size-4"
                  />
                  <span className="sr-only">Select asset {item.id}</span>
                </label>
              )}

              <span
                className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  item.cleared
                    ? 'bg-fact-green-bg text-fact-green-fg'
                    : 'bg-fact-amber-bg text-fact-amber-fg'
                }`}
              >
                {item.cleared ? 'Cleared' : 'Pending'}
              </span>
            </div>

            <div className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-[#EFEDE8] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
                  {item.provider}
                </span>
                <span className="rounded-full border border-[#E3E0DA] px-2 py-0.5 text-[11px] font-medium">
                  {item.license}
                </span>
                {item.width && (
                  <span className="text-[11px] text-muted">
                    {item.width}×{item.height}
                  </span>
                )}
              </div>

              <p className="text-[13px] leading-snug">{item.attribution}</p>

              <p className="text-[12px] text-ink-soft">
                {item.attachments > 0 ? (
                  <>Used on: {item.usedBy ?? `${item.attachments} page(s)`}</>
                ) : (
                  <span className="text-warn">Not attached to anything</span>
                )}
              </p>

              <div className="mt-1 flex flex-wrap gap-2">
                {item.notes?.startsWith('Source page: ') && (
                  <a
                    href={item.notes.replace('Source page: ', '')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[12px] text-link underline underline-offset-2"
                  >
                    Verify at source ↗
                  </a>
                )}
                {item.licenseUrl && (
                  <a
                    href={item.licenseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[12px] text-link underline underline-offset-2"
                  >
                    Licence ↗
                  </a>
                )}
              </div>

              {canClear && (
                <div className="mt-2 flex gap-2">
                  {item.cleared ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => startTransition(() => unclearImage(item.id).then(() => undefined))}
                      className="inline-flex h-8 items-center rounded-lg border border-fact-red-bd bg-fact-red-bg px-3 text-[12px] font-medium text-fact-red-fg disabled:opacity-50"
                    >
                      Withdraw
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => startTransition(() => clearImages([item.id]).then(() => undefined))}
                      className="inline-flex h-8 items-center rounded-lg border border-transparent bg-ink px-3 text-[12px] font-medium text-canvas disabled:opacity-50"
                    >
                      Clear this one
                    </button>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
