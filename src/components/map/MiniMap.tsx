'use client';

import { useEffect, useRef, useState } from 'react';

type Engine = typeof import('./engine');

export interface MiniPin {
  name: string;
  href: string;
  lat: number;
  lon: number;
  category: string;
}

/**
 * A small map with numbered pins, and optionally straight lines between them
 * in order (the trip planner). It is a picture of a list shown elsewhere on
 * the page, so the page works without WebGL or before the map loads. MapLibre
 * is loaded only when the map nears the viewport (components/map/engine.ts).
 */
export function MiniMap({ pins, label, line = false, height = 280 }: { pins: MiniPin[]; label: string; line?: boolean; height?: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const key = pins.map((p) => `${p.lat},${p.lon}`).join('|');

  useEffect(() => {
    const node = wrap.current;
    if (!node || pins.length === 0) return;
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
      if (cancelled || !el.current) return;
      const { maplibregl } = mod;
      try {
        map = new maplibregl.Map({
          container: el.current,
          style: mod.MAP_STYLE,
          attributionControl: { compact: true },
          cooperativeGestures: true,
        });
      } catch {
        setStatus('failed');
        return;
      }
      const bounds = new maplibregl.LngLatBounds();
      pins.forEach((p, i) => {
        const pin = document.createElement('a');
        pin.className = 'ft-pin';
        pin.dataset.accent = p.category;
        pin.href = p.href;
        pin.textContent = String(i + 1);
        pin.setAttribute('aria-label', `${i + 1}. ${p.name}`);
        new maplibregl.Marker({ element: pin }).setLngLat([p.lon, p.lat]).addTo(map!);
        bounds.extend([p.lon, p.lat]);
      });
      map.fitBounds(bounds, { padding: 40, maxZoom: 14, duration: 0 });
      map.once('load', () => {
        if (cancelled || !map) return;
        if (line && pins.length > 1) {
          map.addSource('ft-route', {
            type: 'geojson',
            data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pins.map((p) => [p.lon, p.lat]) } },
          });
          map.addLayer({
            id: 'ft-route',
            type: 'line',
            source: 'ft-route',
            paint: { 'line-color': '#0F766E', 'line-width': 2.5, 'line-dasharray': [2, 1.5] },
          });
        }
        setStatus('ready');
      });
      map.on('error', () => {
        /* a missing tile is not fatal */
      });
    };

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          void start();
        }
      },
      { rootMargin: '300px' },
    );
    io.observe(node);
    return () => {
      cancelled = true;
      io.disconnect();
      map?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, line]);

  if (pins.length === 0) return null;
  return (
    <div
      ref={wrap}
      role="region"
      aria-label={label}
      className="wg-no-print relative overflow-hidden rounded-[var(--radius-inner)] border border-line bg-sunk"
      style={{ height }}
    >
      <div ref={el} className="absolute inset-0" />
      {status === 'failed' ? (
        <p className="absolute inset-0 grid place-items-center px-4 text-center text-[13px] text-muted">The map could not load. The list has every stop.</p>
      ) : status !== 'ready' ? (
        <div className="wg-skeleton absolute inset-0" aria-hidden />
      ) : null}
    </div>
  );
}
