/**
 * When may a country page (/{country}) be indexed? Roadmap §6, hard gate:
 *
 *  - at least 8 sourced "know before you go" facts: capital, currency,
 *    languages, time zone, plug and voltage, driving side, best seasons and a
 *    link to the official visa page;
 *  - at least 3 indexable (published) cities.
 *
 * Until both hold the page stays `noindex, follow` and out of the sitemap,
 * whatever else it shows. Today only the first four keys have a source (the
 * GeoNames gazetteer, CC BY 4.0, cited on the page); the other four have no
 * store yet, so no country outside India can pass. That is deliberate: the
 * gate opens when real sourced data arrives, never by relabelling a column.
 *
 * Pure (no database) so it is unit-tested and the page and the sitemap share it.
 */

export const COUNTRY_MIN_FACTS = 8;
export const COUNTRY_MIN_CITIES = 3;

/** The eight keys §6 names. Order is the order of the facts grid (§11.3). */
export const COUNTRY_FACT_KEYS = [
  'capital', 'currency', 'languages', 'time_zone', 'plug_voltage', 'driving_side', 'best_seasons', 'visa_link',
] as const;
export type CountryFactKey = (typeof COUNTRY_FACT_KEYS)[number];

export interface CountryGateInput {
  /** Gazetteer columns (GeoNames, a cited source). */
  capital: string | null;
  currencyCode: string | null;
  languages: string | null;
  /** The capital's IANA zone. */
  timezone: string | null;
  /** Other §6 keys that carry a stored source. None exist yet. */
  extraSourced?: CountryFactKey[];
  publishedCities: number;
}

export interface CountryGate {
  indexable: boolean;
  sourcedFacts: CountryFactKey[];
  reasons: string[];
}

export function countryGate(c: CountryGateInput): CountryGate {
  const have = new Set<CountryFactKey>(c.extraSourced ?? []);
  if (c.capital?.trim()) have.add('capital');
  if (c.currencyCode?.trim()) have.add('currency');
  if (c.languages?.trim()) have.add('languages');
  if (c.timezone?.trim()) have.add('time_zone');
  const sourcedFacts = COUNTRY_FACT_KEYS.filter((k) => have.has(k));
  const reasons: string[] = [];
  if (sourcedFacts.length < COUNTRY_MIN_FACTS) {
    reasons.push(`${sourcedFacts.length} sourced facts; the minimum is ${COUNTRY_MIN_FACTS} (missing: ${COUNTRY_FACT_KEYS.filter((k) => !have.has(k)).join(', ')})`);
  }
  if (c.publishedCities < COUNTRY_MIN_CITIES) {
    reasons.push(`${c.publishedCities} published cities; the minimum is ${COUNTRY_MIN_CITIES}`);
  }
  return { indexable: reasons.length === 0, sourcedFacts, reasons };
}
