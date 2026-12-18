/**
 * Fact presentation and freshness policy.
 *
 * The TTL here is the product, not a cache setting: a price is only trusted for
 * 90 days, and when it lapses the chip stops rendering and the entity is queued
 * for re-check. Changing a number in this table changes what the site promises,
 * so it lives in one place and nowhere else.
 */

export type FactTypeKey =
  | 'price' | 'opening_hours' | 'duration' | 'veg_status' | 'signature'
  | 'crowd' | 'transit' | 'season' | 'accessibility' | 'contact'
  | CarFactTypeKey;

/** Phase 6: specs of a car model or variant (facts.car_model_id), never of an entity. */
export type CarFactTypeKey =
  | 'range_km' | 'battery_kwh' | 'charge_dc_kw' | 'charge_ac_kw' | 'power_kw' | 'torque_nm'
  | 'seats' | 'boot_l' | 'safety_rating' | 'warranty' | 'price_range';

export const CAR_FACT_TYPES: readonly CarFactTypeKey[] = [
  'range_km', 'battery_kwh', 'charge_dc_kw', 'charge_ac_kw', 'power_kw', 'torque_nm',
  'seats', 'boot_l', 'safety_rating', 'warranty', 'price_range',
];

export function isCarFactType(t: string): t is CarFactTypeKey {
  return (CAR_FACT_TYPES as readonly string[]).includes(t);
}

export interface FactPresentation {
  /** Text glyph — the prototype's icon language, kept deliberately. */
  icon: string;
  label: string;
  /** Days a claim of this type stays trustworthy without re-verification. */
  ttlDays: number;
  palette: 'green' | 'amber' | 'teal' | 'red' | 'violet' | 'indigo';
}

export const FACT_TYPES: Record<FactTypeKey, FactPresentation> = {
  // Prices move. 90 days is the shortest TTL on the site for that reason.
  price:         { icon: '',   label: 'Price',        ttlDays: 90,  palette: 'green' },
  opening_hours: { icon: '🕐', label: 'Hours',        ttlDays: 180, palette: 'amber' },
  // How long a visit takes is a property of the place, not of this season.
  duration:      { icon: '⏱',  label: 'Duration',     ttlDays: 730, palette: 'teal' },
  veg_status:    { icon: '🌿', label: 'Diet',         ttlDays: 365, palette: 'green' },
  signature:     { icon: '⭐', label: 'Signature',    ttlDays: 365, palette: 'red' },
  crowd:         { icon: '👤', label: 'Crowd',        ttlDays: 365, palette: 'violet' },
  transit:       { icon: '◈',  label: 'Transit',      ttlDays: 730, palette: 'indigo' },
  season:        { icon: '❄',  label: 'Season',       ttlDays: 365, palette: 'teal' },
  accessibility: { icon: '♿', label: 'Access',       ttlDays: 365, palette: 'indigo' },
  contact:       { icon: '☎',  label: 'Contact',      ttlDays: 365, palette: 'amber' },

  // ── Cars (Phase 6). A spec sheet changes with a model year, so specs are
  // re-checked yearly; a crash rating stands for its test (two years); the
  // ex-showroom price moves monthly, so it is trusted for 30 days only.
  range_km:      { icon: '⚡', label: 'Claimed range',  ttlDays: 365, palette: 'green' },
  battery_kwh:   { icon: '🔋', label: 'Battery',        ttlDays: 365, palette: 'teal' },
  charge_dc_kw:  { icon: '⚡', label: 'DC charging',    ttlDays: 365, palette: 'amber' },
  charge_ac_kw:  { icon: '🔌', label: 'AC charging',    ttlDays: 365, palette: 'amber' },
  power_kw:      { icon: '◆',  label: 'Power',          ttlDays: 365, palette: 'red' },
  torque_nm:     { icon: '◆',  label: 'Torque',         ttlDays: 365, palette: 'red' },
  seats:         { icon: '👤', label: 'Seats',          ttlDays: 730, palette: 'violet' },
  boot_l:        { icon: '▣',  label: 'Boot',           ttlDays: 730, palette: 'violet' },
  safety_rating: { icon: '★',  label: 'Safety rating',  ttlDays: 730, palette: 'indigo' },
  warranty:      { icon: '✓',  label: 'Warranty',       ttlDays: 365, palette: 'indigo' },
  price_range:   { icon: '',   label: 'Ex-showroom price', ttlDays: 30, palette: 'green' },
};

/** The travel chip types (everything except cars): what entity pages, the
 *  entity fact editor and the About page list. */
export type TravelFactTypeKey = Exclude<FactTypeKey, CarFactTypeKey>;
export const TRAVEL_FACT_TYPES = (Object.keys(FACT_TYPES) as FactTypeKey[]).filter(
  (t): t is TravelFactTypeKey => !isCarFactType(t),
);

export const PALETTE_CLASSES: Record<FactPresentation['palette'], string> = {
  green:  'bg-fact-green-bg text-fact-green-fg border-fact-green-bd',
  amber:  'bg-fact-amber-bg text-fact-amber-fg border-fact-amber-bd',
  teal:   'bg-fact-teal-bg text-fact-teal-fg border-fact-teal-bd',
  red:    'bg-fact-red-bg text-fact-red-fg border-fact-red-bd',
  violet: 'bg-fact-violet-bg text-fact-violet-fg border-fact-violet-bd',
  indigo: 'bg-fact-indigo-bg text-fact-indigo-fg border-fact-indigo-bd',
};

/** "90d" / "180d" / "2y" — the small grey number at the end of a chip. */
export function ttlLabel(days: number): string {
  if (days >= 365 && days % 365 === 0) return `${days / 365}y`;
  return `${days}d`;
}

export function expiryFor(verifiedAt: Date, ttlDays: number): Date {
  const d = new Date(verifiedAt);
  d.setUTCDate(d.getUTCDate() + ttlDays);
  return d;
}

export type Freshness = 'fresh' | 'expiring' | 'expired';

/**
 * A fact inside its last 14 days reads as "Expiring" in the CMS but still
 * renders publicly. The warning exists so an editor can act before a chip
 * vanishes from a live page, not to hedge to the reader.
 */
export function freshness(expiresAt: Date, now = new Date()): Freshness {
  const msLeft = expiresAt.getTime() - now.getTime();
  if (msLeft <= 0) return 'expired';
  if (msLeft <= 14 * 24 * 60 * 60 * 1000) return 'expiring';
  return 'fresh';
}

/**
 * Pull a comparable number out of a display value so filters like
 * "Under ₹300" work without a second hand-maintained field.
 * Returns null when there is nothing numeric to compare, which is correct for
 * "Pure veg" or "Queues 19:00–21:00".
 */
export function parseNumeric(type: FactTypeKey, value: string): number | null {
  if (type === 'price') {
    // "₹1,200 for two" -> 1200. Take the first rupee figure; ranges use the low end.
    const m = value.replace(/,/g, '').match(/₹\s*(\d+)/);
    return m?.[1] ? Number(m[1]) : null;
  }
  if (type === 'duration') {
    const mins = value.match(/(\d+)\s*min/i);
    if (mins?.[1]) return Number(mins[1]);
    const hrs = value.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hour)/i);
    if (hrs?.[1]) return Number(hrs[1]) * 60;
    return null;
  }
  return null;
}
