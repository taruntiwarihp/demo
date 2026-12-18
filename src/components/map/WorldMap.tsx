'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { GeoPoint, PackedPoints } from '@/lib/queries';
import { routes } from '@/lib/routes';

const KINDS = ['covered', 'capital', 'city'] as const;

/** A gazetteer point, or a place we are still checking (a noindex preview). */
export type MapPoint = Omit<GeoPoint, 'kind'> & { kind: GeoPoint['kind'] | 'place' };

function unpack(packed: PackedPoints): MapPoint[] {
  return packed.p.map(([name, ci, region, city, lat, lon, k]) => {
    const [countrySlug, countryName] = packed.c[ci] ?? ['', ''];
    return { name, sub: countryName, href: routes.place(countrySlug, region, city), lat, lon, kind: KINDS[k] };
  });
}

type Engine = typeof import('./engine');

/**
 * A map of gazetteer points (/world, place cards). Same engine and loading
 * rule as PlacesMap: MapLibre is imported only when the map nears the
 * viewport, so pages without a map never download it.
 *
 * Points are drawn as one GeoJSON circle layer rather than DOM markers — /world
 * sends ~930 of them, which DOM markers cannot pan smoothly on a phone.
 * Covered cities are larger and in the brand colour. A tap opens a small panel
 * with the name and a link. The list beside the map holds every link too, so
 * nothing depends on the canvas (no WebGL, keyboard, screen reader).
 */
export function WorldMap({
  points: given,
  packed,
  label,
  focus,
  maxZoom = 7,
  className = 'h-[320px] sm:h-[380px]',
}: {
  points?: MapPoint[];
  /** /world sends its ~930 points packed (see PackedPoints). */
  packed?: PackedPoints;
  label: string;
  /** Centre here at city zoom instead of fitting every point. */
  focus?: { lat: number; lon: number; zoom?: number };
  /** Closest zoom when fitting every point (a city's places want ~13). */
  maxZoom?: number;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  const points = useMemo(() => given ?? (packed ? unpack(packed) : []), [given, packed]);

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
          cooperativeGestures: true,
          center: focus ? [focus.lon, focus.lat] : [78, 20],
          zoom: focus ? (focus.zoom ?? 7) : 1.4,
          renderWorldCopies: false,
        });
      } catch {
        setStatus('failed');
        return;
      }
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

      if (!focus && points.length > 1) {
        const bounds = new maplibregl.LngLatBounds();
        for (const p of points) bounds.extend([p.lon, p.lat]);
        map.fitBounds(bounds, { padding: 40, maxZoom, duration: 0 });
      }

      map.once('load', () => {
        if (cancelled || !map) return;
        map.addSource('places', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: points.map((p, i) => ({
              type: 'Feature',
              id: i,
              geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
              properties: { i, kind: p.kind },
            })),
          },
        });
        map.addLayer({
          id: 'places',
          type: 'circle',
          source: 'places',
          filter: ['match', ['get', 'kind'], ['capital', 'city'], true, false],
          paint: {
            'circle-radius': [
              'interpolate', ['linear'], ['zoom'],
              1, ['match', ['get', 'kind'], 'capital', 3, 2],
              8, ['match', ['get', 'kind'], 'capital', 7, 6],
            ],
            'circle-color': ['match', ['get', 'kind'], 'capital', '#0F766E', '#57534E'],
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 1,
            'circle-opacity': 0.8,
          },
        });
        // Places being checked: brand-deep, above the gazetteer cities.
        map.addLayer({
          id: 'places-checking',
          type: 'circle',
          source: 'places',
          filter: ['==', ['get', 'kind'], 'place'],
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 4, 10, 8],
            'circle-color': '#B24A00',
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 2,
          },
        });
        // Covered cities draw on top of everything else.
        map.addLayer({
          id: 'places-covered',
          type: 'circle',
          source: 'places',
          filter: ['==', ['get', 'kind'], 'covered'],
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 5, 8, 9],
            'circle-color': '#FF5A36',
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 2,
          },
        });

        const popup = new maplibregl.Popup({ closeButton: true, offset: 10, maxWidth: '240px' });
        const open = (e: import('maplibre-gl').MapLayerMouseEvent) => {
          const f = e.features?.[0];
          const p = f ? points[Number(f.properties?.i)] : undefined;
          if (!p || !map) return;
          // Built with DOM APIs, never innerHTML: names come from a gazetteer.
          const box = document.createElement('div');
          box.className = 'ft-popup';
          const name = document.createElement('p');
          name.className = 'ft-popup-name';
          name.textContent = p.name;
          const sub = document.createElement('p');
          sub.className = 'ft-popup-sub';
          sub.textContent = p.kind === 'covered' ? `${p.sub} · full guide` : p.kind === 'place' ? `${p.sub} · facts being checked` : p.sub;
          const link = document.createElement('a');
          link.href = p.href;
          link.className = 'ft-popup-link';
          link.textContent = p.kind === 'covered' ? 'Open guide →' : p.kind === 'place' ? 'Open preview →' : 'Open place card →';
          box.append(name, sub, link);
          popup.setLngLat([p.lon, p.lat]).setDOMContent(box).addTo(map);
        };
        for (const layer of ['places', 'places-checking', 'places-covered']) {
          map.on('click', layer, open);
          map.on('mouseenter', layer, () => map && (map.getCanvas().style.cursor = 'pointer'));
          map.on('mouseleave', layer, () => map && (map.getCanvas().style.cursor = ''));
        }
        setStatus('ready');
      });
      map.on('error', () => {
        /* a missing tile is not fatal; the list still works */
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
    return () => {
      cancelled = true;
      io.disconnect();
      map?.remove();
    };
  }, [points, focus, maxZoom]);

  if (points.length === 0) return null;

  return (
    <div ref={wrapRef} className={`relative bg-sunk ${className}`} role="region" aria-label={`Map of ${label}`}>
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
  );
}
