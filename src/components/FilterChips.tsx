'use client';

import { Fragment, useMemo, useState } from 'react';
import { EntityCard } from '@/components/cards';
import { EmptyState } from '@/components/primitives';
import { AdSlot } from '@/components/AdSlot';
import type { EntityCard as EntityCardData } from '@/lib/queries';
import type { Category } from '@/lib/routes';

interface Filter {
  id: string;
  label: string;
  /** Either a type match or a numeric predicate over a fact. */
  test: (e: EntityCardData) => boolean;
}

/**
 * Filtering is client-side and deliberately kept out of the URL.
 *
 * The robots rule in the plan blocks parameterised URLs from the crawlable
 * space, and a filtered view is not a distinct page worth indexing — it is the
 * same inventory, narrowed. Keeping it in component state means one canonical
 * URL per category and no duplicate-content surface.
 */
export function FilteredGrid({
  entities,
  category,
  initialFilter,
  rupeeFilters = true,
}: {
  entities: EntityCardData[];
  category: Category;
  /** The resolver can arrive with a filter already parsed from the query. */
  initialFilter?: string;
  /** False outside India: no "Under ₹300" chip on a page priced in another currency. */
  rupeeFilters?: boolean;
}) {
  const filters = useMemo(() => buildFilters(entities, category, rupeeFilters), [entities, category, rupeeFilters]);
  const [active, setActive] = useState(
    initialFilter && filters.some((f) => f.id === initialFilter) ? initialFilter : 'all',
  );

  const shown = useMemo(() => {
    const f = filters.find((x) => x.id === active);
    return f ? entities.filter(f.test) : entities;
  }, [active, entities, filters]);

  return (
    <>
      <div className="mb-7 flex flex-wrap items-center gap-2">
        {filters.map((f) => {
          const on = f.id === active;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setActive(f.id)}
              aria-pressed={on}
              className={`wg-chip ${
                on
                  ? 'border-accent-500 bg-accent-500 font-semibold text-ink'
                  : 'hover:border-accent-500'
              }`}
            >
              {f.label}
            </button>
          );
        })}
        <p className="ml-auto text-[13px] text-ink-soft" aria-live="polite">
          {shown.length} of {entities.length} entries
        </p>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          title="Nothing matches that filter yet"
          body="We publish an entry only once its facts carry a source and a date, so a narrow filter can come up empty while the city is still filling out."
          action={
            <button
              type="button"
              onClick={() => setActive('all')}
              className="wg-chip hover:border-accent-500"
            >
              Clear filter
            </button>
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((e, i) => (
            <Fragment key={e.id}>
              <EntityCard entity={e} priority={i < 3} />
              {/* One in-listing ad, after the second row, never before it. */}
              {i === 5 && shown.length > 8 && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <AdSlot name="listing-inline" />
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Filters are derived from the inventory, not hardcoded: a city with no cafés
 * does not show a Cafés chip that returns nothing. That is the difference
 * between a filter bar that feels curated and one that feels broken.
 */
function buildFilters(entities: EntityCardData[], category: Category, rupeeFilters = true): Filter[] {
  const out: Filter[] = [{ id: 'all', label: 'Everything', test: () => true }];

  const types = new Map<string, string>();
  for (const e of entities) if (!types.has(e.typeKey)) types.set(e.typeKey, e.typeLabel);

  for (const [key, label] of types) {
    const n = entities.filter((e) => e.typeKey === key).length;
    if (n < 2) continue; // a chip that isolates one card is not a filter
    out.push({ id: key, label: pluralLabel(label), test: (e) => e.typeKey === key });
  }

  if (category === 'food' && rupeeFilters) {
    const hasCheap = entities.some((e) => priceOf(e) != null && priceOf(e)! <= 300);
    if (hasCheap) {
      out.push({
        id: 'cheap',
        label: 'Under ₹300',
        test: (e) => {
          const p = priceOf(e);
          return p != null && p <= 300;
        },
      });
    }
  }

  if (category === 'places') {
    const hasQuick = entities.some((e) => durationOf(e) != null && durationOf(e)! <= 60);
    if (hasQuick) {
      out.push({
        id: 'quick',
        label: 'Under 60 min',
        test: (e) => {
          const d = durationOf(e);
          return d != null && d <= 60;
        },
      });
    }
  }

  return out;
}

function priceOf(e: EntityCardData): number | null {
  return e.facts.find((f) => f.type === 'price')?.numericValue ?? null;
}

function durationOf(e: EntityCardData): number | null {
  return e.facts.find((f) => f.type === 'duration')?.numericValue ?? null;
}

function pluralLabel(label: string): string {
  if (label.endsWith('s') || label.endsWith('food')) return label;
  if (label.endsWith('y')) return `${label.slice(0, -1)}ies`;
  return `${label}s`;
}
