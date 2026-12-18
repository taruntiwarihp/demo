'use client';

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';

export interface CountryRow {
  id: number;
  slug: string;
  name: string;
  capital: string | null;
  /** 'guides' = published guides; 'checking' = places being checked; null = place card. */
  status: 'guides' | 'checking' | null;
  href: string;
}

/**
 * /world's country list, grouped by continent. A filter box narrows it as you
 * type (every continent opens while filtering). Plain links underneath, so
 * the list works before hydration and without JavaScript.
 */
export function CountryList({ groups }: { groups: { key: string; label: string; rows: CountryRow[] }[] }) {
  const [q, setQ] = useState('');
  const id = useId();
  const needle = q.trim().toLowerCase();
  const shown = useMemo(
    () =>
      groups
        .map((g) => ({
          ...g,
          rows: needle
            ? g.rows.filter((r) => r.name.toLowerCase().includes(needle) || (r.capital ?? '').toLowerCase().includes(needle))
            : g.rows,
        }))
        .filter((g) => g.rows.length > 0),
    [groups, needle],
  );
  const total = shown.reduce((n, g) => n + g.rows.length, 0);

  return (
    <div>
      <label htmlFor={id} className="sr-only">
        Filter countries
      </label>
      <input
        id={id}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Filter countries or capitals"
        autoComplete="off"
        className="mt-3 min-h-11 w-full rounded-[var(--radius-chip)] border border-line bg-canvas px-3.5 text-[15px] outline-none placeholder:text-muted focus:border-accent-500"
      />
      {needle && (
        <p className="mt-2 text-[13px] text-muted" role="status">
          {total === 0 ? 'No country matches. Try the search at the top for cities.' : `${total} ${total === 1 ? 'match' : 'matches'}`}
        </p>
      )}
      {shown.map((g, i) => (
        <details key={`${g.key}-${needle ? 'f' : 'n'}`} open={needle ? true : i === 0} className="group mt-3 border-t border-line pt-3">
          <summary className="flex min-h-10 cursor-pointer list-none items-center text-[15px] font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="mr-2 inline-block text-ink-soft transition-transform group-open:rotate-90">›</span>
            {g.label} <span className="ml-1.5 font-normal text-muted">({g.rows.length})</span>
          </summary>
          <ul className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3 lg:grid-cols-1">
            {g.rows.map((c) => (
              <li key={c.id} className="min-w-0">
                <Link href={c.href} className="block rounded-md py-1.5 hover:text-accent-700 lg:px-2 lg:hover:bg-sunk">
                  <span className="flex items-center gap-1.5 truncate text-[14px] text-ink">
                    {c.name}
                    {c.status === 'guides' && <span className="text-[11.5px] font-semibold text-accent-700">· guides</span>}
                    {c.status === 'checking' && <span className="text-[11.5px] font-semibold text-warn">· being added</span>}
                  </span>
                  {c.capital && <span className="block truncate text-[12px] text-muted">{c.capital}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}
