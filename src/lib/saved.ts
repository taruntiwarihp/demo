'use client';

import { useSyncExternalStore } from 'react';

/**
 * Saved places live in this browser only (localStorage), with no account and
 * nothing sent to the server. Roadmap §8.3: accounts come only if saves are used.
 */
export interface SavedItem {
  href: string;
  name: string;
  place: string; // "Jaipur · Fort"
  image?: string;
  savedAt: string;
}

const KEY = 'ft:saved:v1';
const EVENT = 'ft:saved-change';
const EMPTY: SavedItem[] = [];

let cacheRaw: string | null = null;
let cacheVal: SavedItem[] = EMPTY;

function read(): SavedItem[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return EMPTY; // storage blocked (private mode, policy)
  }
  if (raw === cacheRaw) return cacheVal;
  cacheRaw = raw;
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    cacheVal = Array.isArray(parsed) ? (parsed as SavedItem[]) : EMPTY;
  } catch {
    cacheVal = EMPTY;
  }
  return cacheVal;
}

function write(items: SavedItem[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items.slice(0, 200)));
  } catch {
    /* storage full or blocked: saving simply does not persist */
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener(EVENT, cb);
  window.addEventListener('storage', onStorage); // other tabs
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener('storage', onStorage);
  };
}

export function useSaved(): SavedItem[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function isSaved(items: SavedItem[], href: string) {
  return items.some((i) => i.href === href);
}

export function toggleSaved(item: Omit<SavedItem, 'savedAt'>) {
  const items = read();
  if (isSaved(items, item.href)) {
    write(items.filter((i) => i.href !== item.href));
  } else {
    write([{ ...item, savedAt: new Date().toISOString() }, ...items]);
  }
}

export function removeSaved(href: string) {
  write(read().filter((i) => i.href !== href));
}
