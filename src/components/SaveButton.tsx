'use client';

import { isSaved, toggleSaved, useSaved, type SavedItem } from '@/lib/saved';

export function SaveButton({
  item,
  tone = 'dark',
}: {
  item: Omit<SavedItem, 'savedAt'>;
  /** dark = on a photo (hero); light = on the page background */
  tone?: 'dark' | 'light';
}) {
  const saved = isSaved(useSaved(), item.href);
  const look =
    tone === 'dark'
      ? 'border-canvas/40 bg-ink/40 text-canvas hover:bg-ink/60'
      : 'border-line bg-surface text-ink hover:bg-accent-50';
  return (
    <button
      type="button"
      onClick={() => toggleSaved(item)}
      aria-pressed={saved}
      className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-[14px] font-semibold backdrop-blur-sm transition-colors ${look}`}
    >
      <span aria-hidden className="text-[16px] leading-none">
        {saved ? '♥' : '♡'}
      </span>
      {saved ? 'Saved' : 'Save'}
    </button>
  );
}
