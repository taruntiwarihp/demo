'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { MapPoint } from '@/lib/queries';
import { routes } from '@/lib/routes';

type Engine = typeof import('./engine');

/**
 * List and map side by side (design brief §1: a separate "map mode" is often
 * never found). Wide screens: list left, map right; hovering a row lifts its
 * pin. Phones: map on top, a swipe rail of cards below; tapping a pin brings
 * its card into view. The list is complete on its own, so the page works with
 * no WebGL, no JavaScript, or before the map has loaded.
 */
export function PlacesMap({ points, label }: { points: MapPoint[]; label: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const markers = useRef<Map<number, HTMLElement>>(new Map());
  const rowRefs = useRef<Map<number, HTMLLIElement>>(new Map());
  const [active, setActive] = useState<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');

  // Load the engine only when the section comes near the viewport.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || points.length === 0) return;
    let map: import('maplibre-gl').Map | null = null;
    let cancelled = false;

    const start = async () => {
      setStatus('loading');
      let mod: Engine;
      try {
        mod = await import('./engine');
      } catch {
        if (!cancelled) setStatus('failed');
        return;
      }
      if (cancelled || !mapEl.current) return;
      const { maplibregl } = mod;
      try {
        map = new maplibregl.Map({
          container: mapEl.current,
          style: mod.MAP_STYLE,
          attributionControl: { compact: false },
          cooperativeGestures: true, // one-finger scroll moves the page, not the map
        });
      } catch {
        setStatus('failed'); // no WebGL
        return;
      }
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

      const bounds = new maplibregl.LngLatBounds();
      points.forEach((p, i) => {
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = 'ft-pin';
        pin.dataset.accent = p.category;
        pin.textContent = String(i + 1);
        pin.setAttribute('aria-label', `${i + 1}. ${p.name}`);
        pin.addEventListener('click', () => {
          setActive(p.id);
          rowRefs.current.get(p.id)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        });
        markers.current.set(p.id, pin);
        new maplibregl.Marker({ element: pin }).setLngLat([p.lon, p.lat]).addTo(map!);
        bounds.extend([p.lon, p.lat]);
      });
      map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 0 });
      map.once('load', () => !cancelled && setStatus('ready'));
      map.on('error', () => {
        /* a missing tile is not fatal; pins and list still work */
      });
    };

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          void start();
        }
      },
      { rootMargin: '400px' },
    );
    io.observe(el);
    const markerMap = markers.current;
    return () => {
      cancelled = true;
      io.disconnect();
      map?.remove();
      markerMap.clear();
    };
  }, [points]);

  // Reflect the active row on its pin.
  useEffect(() => {
    markers.current.forEach((el, id) => el.classList.toggle('is-active', id === active));
  }, [active, status]);

  if (points.length === 0) return null;

  return (
    <div
      ref={wrapRef}
      className="grid overflow-hidden rounded-[var(--radius-inner)] border border-line bg-surface lg:h-[540px] lg:grid-cols-[360px_minmax(0,1fr)]"
    >
      <div
        className="relative h-[320px] bg-sunk sm:h-[380px] lg:order-2 lg:h-full"
        role="region"
        aria-label={`Map of ${label}`}
      >
        {/* MapLibre's CSS sets .maplibregl-map { position: relative } and loads
            last, so the map element itself must not rely on absolute sizing. */}
        <div className="absolute inset-0">
          <div ref={mapEl} className="h-full w-full" />
        </div>
        {status === 'failed' ? (
          <p className="absolute inset-0 grid place-items-center px-6 text-center text-[14px] text-ink-soft" aria-live="polite">
            The map could not load on this device. Every place is in the list.
          </p>
        ) : status !== 'ready' ? (
          <div className="wg-skeleton absolute inset-0" aria-hidden>
            <span className="sr-only">Loading the map</span>
          </div>
        ) : null}
      </div>

      <ol
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto p-3 lg:order-1 lg:flex-col lg:gap-1 lg:overflow-y-auto lg:overflow-x-hidden lg:p-2"
        aria-label={`Places on the map of ${label}`}
      >
        {points.map((p, i) => (
          <li
            key={p.id}
            ref={(el) => {
              if (el) rowRefs.current.set(p.id, el);
              else rowRefs.current.delete(p.id);
            }}
            className="w-[78%] flex-none snap-center sm:w-[46%] lg:w-auto"
            onMouseEnter={() => setActive(p.id)}
            onMouseLeave={() => setActive((a) => (a === p.id ? null : a))}
          >
            <Link
              href={routes.entity(p.stateSlug, p.citySlug, p.category, p.slug, p.countrySlug)}
              onFocus={() => setActive(p.id)}
              className={`flex h-full items-center gap-3 rounded-xl border p-3 transition-colors lg:border-transparent ${
                active === p.id ? 'border-accent-500 bg-accent-50 lg:border-accent-500' : 'border-line hover:bg-sunk'
              }`}
            >
              <span
                aria-hidden
                data-accent={p.category}
                className="grid size-7 flex-none place-items-center rounded-full bg-accent-700 text-[13px] font-bold text-white"
              >
                {i + 1}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{p.name}</span>
                <span className="block truncate text-[13px] text-muted">{p.typeLabel}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
