'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const KEY = 'ft-plans';
interface Saved { url: string; title: string; savedAt: string }

function read(): Saved[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x?.url === 'string' && x.url.startsWith('/plan?')) : [];
  } catch {
    return [];
  }
}

/** Share link · Print · Save (localStorage, this browser only, no account). */
export function PlanActions({ url, title }: { url: string; title: string }) {
  const [msg, setMsg] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => setSaved(read().some((p) => p.url === url)), [url]);

  async function share() {
    const full = new URL(url, window.location.origin).toString();
    try {
      if (navigator.share) await navigator.share({ title, url: full });
      else {
        await navigator.clipboard.writeText(full);
        setMsg('Link copied.');
      }
    } catch {
      setMsg('Copy the address bar to share this plan.');
    }
  }

  function toggleSave() {
    const list = read().filter((p) => p.url !== url);
    if (!saved) list.unshift({ url, title, savedAt: new Date().toISOString() });
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20)));
    setSaved(!saved);
    setMsg(saved ? 'Removed from saved plans.' : 'Saved in this browser.');
  }

  const btn = 'inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-5 text-[15px] font-medium hover:border-accent-500';
  return (
    <div className="wg-no-print flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => void share()} className={btn}>
        Share link
      </button>
      <button type="button" onClick={() => window.print()} className={btn}>
        Print
      </button>
      <button type="button" onClick={toggleSave} className={btn} aria-pressed={saved}>
        {saved ? 'Saved' : 'Save'}
      </button>
      <span role="status" className="text-[14px] text-muted">
        {msg}
      </span>
    </div>
  );
}

export function SavedPlans() {
  const [list, setList] = useState<Saved[]>([]);
  useEffect(() => setList(read()), []);
  if (!list.length) return null;
  return (
    <section className="mt-10" aria-labelledby="saved-plans">
      <h2 id="saved-plans" className="font-display text-[22px] font-semibold">
        Your saved plans
      </h2>
      <ul className="mt-3 flex flex-col gap-2">
        {list.map((p) => (
          <li key={p.url}>
            <Link href={p.url} className="underline underline-offset-2">
              {p.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
