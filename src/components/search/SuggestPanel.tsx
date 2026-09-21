'use client';

import type { Suggestion, SuggestResponse } from '@/lib/search';

const GROUPS: { key: keyof SuggestResponse; label: string }[] = [
  { key: 'places', label: 'Places' },
  { key: 'categories', label: 'Category' },
  { key: 'entities', label: 'Entries' },
];

const TINT: Record<Suggestion['kind'], string> = {
  place: 'bg-fact-amber-bg text-fact-amber-fg',
  category: 'bg-fact-teal-bg text-fact-teal-fg',
  entity: 'bg-fact-red-bg text-fact-red-fg',
};

/**
 * The grouped listbox. Rendered as a real `listbox` with `option` children and
 * `aria-activedescendant` driven from the input, so the whole thing is
 * operable from the keyboard — which the prototype did not attempt and the
 * handoff explicitly requires in production.
 */
export function SuggestPanel({
  data,
  activeId,
  onPick,
  listboxId,
  compact = false,
}: {
  data: SuggestResponse;
  activeId: string | null;
  onPick: (s: Suggestion) => void;
  listboxId: string;
  compact?: boolean;
}) {
  const total = data.places.length + data.categories.length + data.entities.length;
  if (total === 0) {
    return (
      <div
        id={listboxId}
        role="listbox"
        aria-label="Suggestions"
        className="wg-anim-up absolute left-0 right-0 top-full z-50 mt-2 rounded-[var(--radius-plate)] border border-line bg-surface p-5 shadow-lift"
      >
        <p className="text-[14px] text-ink-soft">
          Nothing matches yet — press Enter and we will show you the nearest thing we have.
        </p>
      </div>
    );
  }

  return (
    <div
      id={listboxId}
      role="listbox"
      aria-label="Suggestions"
      className={`wg-anim-up absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-[var(--radius-plate)] border border-line bg-surface shadow-lift ${
        compact ? 'max-h-[60vh] overflow-y-auto' : ''
      }`}
    >
      {GROUPS.map(({ key, label }) => {
        const items = data[key];
        if (items.length === 0) return null;
        return (
          <div key={key} className="border-b border-line last:border-b-0">
            <p className="wg-eyebrow px-4 pb-1.5 pt-3 text-muted" role="presentation">
              {label}
            </p>
            <ul role="group" aria-label={label}>
              {items.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    id={s.id}
                    role="option"
                    aria-selected={activeId === s.id}
                    // The input keeps focus; pointer-down beats blur so the
                    // panel is not torn down before the click registers.
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onPick(s);
                    }}
                    className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                      activeId === s.id ? 'bg-accent-50' : 'hover:bg-accent-50'
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`grid size-[30px] flex-none place-items-center rounded-lg text-[14px] ${TINT[s.kind]}`}
                    >
                      {s.icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{s.name}</span>
                      <span className="block truncate text-[12px] text-ink-soft">{s.meta}</span>
                    </span>
                    <span className="wg-mono hidden flex-none text-muted sm:block">{s.path}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
