import { describe, expect, it } from 'vitest';
import { routes, isReservedSlug, RESERVED_SLUGS } from '@/lib/routes';
import { normaliseQuery, slugify } from '@/lib/format';
import { placeRemainder } from '@/lib/place-words';
import { continentName, formatCount, languageNames, utcOffset, featureLabel, formatKm } from '@/lib/geo-format';

describe('world routes (roadmap Phase 2)', () => {
  it('India is just the country whose slug is "india": every existing URL is unchanged', () => {
    expect(routes.country('india')).toBe(routes.india());
    expect(routes.region('india', 'rajasthan')).toBe(routes.state('rajasthan'));
    expect(routes.place('india', 'rajasthan', 'jaipur')).toBe(routes.city('rajasthan', 'jaipur'));
    expect(routes.place('india', 'rajasthan', 'jaipur')).toBe('/india/rajasthan/jaipur');
  });

  it('builds the same shape for every other country', () => {
    expect(routes.world()).toBe('/world');
    expect(routes.country('thailand')).toBe('/thailand');
    expect(routes.region('united-arab-emirates', 'dubai')).toBe('/united-arab-emirates/dubai');
    expect(routes.place('thailand', 'bangkok', 'bangkok')).toBe('/thailand/bangkok/bangkok');
  });

  it('reserves every first segment the app owns, so no country can shadow one', () => {
    for (const s of ['themes', 'search', 'about', 'attributions', 'saved', 'design', 'admin', 'api', 'world', 'vendor', 'media', '_next', 'india']) {
      expect(isReservedSlug(s), s).toBe(true);
    }
    expect(isReservedSlug('Admin')).toBe(true);
    expect(isReservedSlug('thailand')).toBe(false);
    // Every reserved word is a valid slug shape or a file/framework path.
    for (const s of RESERVED_SLUGS) expect(s).toMatch(/^[a-z0-9_.-]+$/);
  });
});

describe('normaliseQuery folds what NFKD cannot', () => {
  it('accents and special letters', () => {
    expect(normaliseQuery('München')).toBe('munchen');
    expect(normaliseQuery('Đà Nẵng')).toBe('da nang');
    expect(normaliseQuery('Straße')).toBe('strasse');
    expect(normaliseQuery('Łódź')).toBe('lodz');
    expect(normaliseQuery('Ho Chi Minh City')).toBe('ho chi minh city');
  });
  it('still keeps the rupee sign', () => {
    expect(normaliseQuery('Under ₹200')).toBe('under ₹200');
  });
  it('slugify agrees on the plain cases', () => {
    expect(slugify('United Arab Emirates')).toBe('united-arab-emirates');
  });
});

describe('placeRemainder: the place name inside a query', () => {
  const phrases = ['street food', 'food', 'things to do', 'places', 'fort'].sort((a, b) => b.length - a.length);
  it('strips framing and category words', () => {
    expect(placeRemainder('things to do in hanoi', phrases)).toBe('hanoi');
    expect(placeRemainder('best street food in bangkok', phrases)).toBe('bangkok');
    expect(placeRemainder('dubai travel guide', phrases)).toBe('dubai');
    expect(placeRemainder('fort fort agra', phrases)).toBe('agra');
  });
  it('leaves nothing when nothing names a place', () => {
    expect(placeRemainder('best food', phrases)).toBe('');
  });
});

describe('geo-format', () => {
  it('names continents and languages from GeoNames codes, never guessing', () => {
    expect(continentName('AS')).toBe('Asia');
    expect(continentName('XX')).toBe('Other');
    expect(languageNames('th,en')).toEqual(['Thai', 'English']);
    expect(languageNames('ar-AE,fa,en,hi,ur', 3)).toEqual(['Arabic', 'Persian', 'English']);
    expect(languageNames('')).toEqual([]);
  });
  it('formats world figures with international grouping', () => {
    expect(formatCount(5104476)).toBe('5,104,476');
    expect(formatCount(null)).toBe('');
    expect(formatKm(1234567)).toBe('1,235 km');
  });
  it('time-zone offsets come from the IANA zone at render time', () => {
    expect(utcOffset('Asia/Bangkok')).toBe('UTC+07:00');
    expect(utcOffset('Asia/Kolkata')).toBe('UTC+05:30');
    expect(utcOffset('Not/AZone')).toBe('');
  });
  it('prints a status only for feature codes it understands', () => {
    expect(featureLabel('PPLC', 'Thailand', 'Bangkok')).toBe('Capital of Thailand');
    expect(featureLabel('PPL', 'Thailand', 'Bangkok')).toBeNull();
  });
});
