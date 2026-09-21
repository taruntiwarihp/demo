'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SuggestResponse } from '@/lib/search';

export interface SuggestState {
  data: SuggestResponse | null;
  telemetry: { stage: number; stageLabel: string; latencyMs: number; intent: unknown } | null;
  loading: boolean;
}

const EMPTY: SuggestResponse = { places: [], categories: [], entities: [] };

/**
 * Debounced suggest with in-flight cancellation.
 *
 * The two details that matter: an aborted request must not clear the panel
 * (which would make it flicker on every keystroke), and a response that
 * arrives after a newer one must be discarded — otherwise fast typing shows
 * results for a prefix of what is on screen.
 */
export function useSuggest(query: string, delay = 120): SuggestState {
  const [state, setState] = useState<SuggestState>({ data: null, telemetry: null, loading: false });
  const seq = useRef(0);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      controller.current?.abort();
      setState({ data: null, telemetry: null, loading: false });
      return;
    }

    setState((s) => ({ ...s, loading: true }));
    const mine = ++seq.current;

    const timer = setTimeout(async () => {
      controller.current?.abort();
      const ac = new AbortController();
      controller.current = ac;

      try {
        const res = await fetch(`/api/suggest?q=${encodeURIComponent(q)}`, { signal: ac.signal });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as SuggestResponse & {
          telemetry?: SuggestState['telemetry'];
        };
        if (mine !== seq.current) return; // a newer keystroke already won
        setState({
          data: { places: json.places, categories: json.categories, entities: json.entities },
          telemetry: json.telemetry ?? null,
          loading: false,
        });
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        if (mine !== seq.current) return;
        setState({ data: EMPTY, telemetry: null, loading: false });
      }
    }, delay);

    return () => clearTimeout(timer);
  }, [query, delay]);

  return state;
}

/** Flattens the grouped panel into the linear list keyboard nav moves through. */
export function flatten(data: SuggestResponse | null) {
  if (!data) return [];
  return [...data.places, ...data.categories, ...data.entities];
}

export function useDismissOnOutside<T extends HTMLElement>(onDismiss: () => void) {
  const ref = useRef<T>(null);
  const cb = useCallback(
    (e: MouseEvent | FocusEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onDismiss();
    },
    [onDismiss],
  );
  useEffect(() => {
    document.addEventListener('mousedown', cb);
    document.addEventListener('focusin', cb);
    return () => {
      document.removeEventListener('mousedown', cb);
      document.removeEventListener('focusin', cb);
    };
  }, [cb]);
  return ref;
}
