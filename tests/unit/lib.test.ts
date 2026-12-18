import { describe, expect, it, afterEach } from 'vitest';
import { expiryFor, freshness, parseNumeric, ttlLabel, FACT_TYPES, TRAVEL_FACT_TYPES } from '@/lib/facts';
import { distanceMetres, formatDistance, normaliseQuery, slugify, truncate } from '@/lib/format';
import { routes, isCategory, CATEGORIES } from '@/lib/routes';
import { buildTimeParams } from '@/lib/prerender';

describe('facts: the TTL is the product promise', () => {
  it('price facts are trusted for 90 days, the shortest travel TTL', () => {
    expect(FACT_TYPES.price.ttlDays).toBe(90);
    const min = Math.min(...TRAVEL_FACT_TYPES.map((t) => FACT_TYPES[t].ttlDays));
    expect(min).toBe(90);
    // Car ex-showroom prices change often (Phase 6): 30 days.
    expect(FACT_TYPES.price_range.ttlDays).toBe(30);
  });

  it('expiry is verification date + TTL in UTC days', () => {
    const exp = expiryFor(new Date('2026-01-01T00:00:00Z'), 90);
    expect(exp.toISOString()).toBe('2026-04-01T00:00:00.000Z');
  });

  it('a fact past its expiry is expired (and therefore never renders)', () => {
    const now = new Date('2026-06-01T00:00:00Z');
    expect(freshness(new Date('2026-05-31T23:59:59Z'), now)).toBe('expired');
    expect(freshness(new Date('2026-06-10T00:00:00Z'), now)).toBe('expiring');
    expect(freshness(new Date('2026-09-01T00:00:00Z'), now)).toBe('fresh');
  });

  it('ttl labels', () => {
    expect(ttlLabel(90)).toBe('90d');
    expect(ttlLabel(730)).toBe('2y');
  });

  it('parses comparable numbers only where they exist', () => {
    expect(parseNumeric('price', '₹1,200 for two')).toBe(1200);
    expect(parseNumeric('price', 'Free')).toBeNull();
    expect(parseNumeric('duration', '2 hours')).toBe(120);
    expect(parseNumeric('duration', '45 min')).toBe(45);
    expect(parseNumeric('veg_status', 'Pure veg')).toBeNull();
  });
});

describe('routes: the only URL builder', () => {
  it('builds the canonical India shape (must never change — 2.0 rule 13)', () => {
    expect(routes.entity('rajasthan', 'jaipur', 'places', 'amer-fort')).toBe(
      '/india/rajasthan/jaipur/places/amer-fort',
    );
    expect(routes.city('rajasthan', 'jaipur')).toBe('/india/rajasthan/jaipur');
  });

  it('accepts only known categories', () => {
    for (const c of CATEGORIES) expect(isCategory(c)).toBe(true);
    expect(isCategory('nightlife-not-yet')).toBe(false);
  });
});

describe('format', () => {
  it('slugify strips accents and symbols', () => {
    expect(slugify('Hawa Mahal — Palace of Winds')).toBe('hawa-mahal-palace-of-winds');
    expect(slugify('Café Müller')).toBe('cafe-muller');
  });

  it('normaliseQuery keeps the rupee sign', () => {
    expect(normaliseQuery('  Under ₹200 THALI!! ')).toBe('under ₹200 thali');
  });

  it('distance formatting and haversine', () => {
    expect(formatDistance(649)).toBe('650 m');
    expect(formatDistance(2140)).toBe('2.1 km');
    // Hawa Mahal -> Amer Fort is roughly 10-11 km.
    const d = distanceMetres({ lat: 26.9239, lon: 75.8267 }, { lat: 26.9855, lon: 75.8513 });
    expect(d).toBeGreaterThan(6000);
    expect(d).toBeLessThan(12000);
  });

  it('truncate cuts on a word boundary', () => {
    expect(truncate('one two three four', 15)).toBe('one two three…');
  });
});

describe('prerender switch', () => {
  afterEach(() => {
    delete process.env.PRERENDER_ALL;
  });

  it('builds nothing by default (pages render on first request)', async () => {
    expect(await buildTimeParams(async () => [{ a: 1 }])).toEqual([]);
  });

  it('PRERENDER_ALL=1 restores full pre-rendering', async () => {
    process.env.PRERENDER_ALL = '1';
    expect(await buildTimeParams(async () => [{ a: 1 }])).toEqual([{ a: 1 }]);
  });
});
