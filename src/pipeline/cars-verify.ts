/**
 * Car spec verification (Phase 6): code, no model. Decides for each extracted
 * spec claim whether it may go to an editor.
 *
 *  1. The quote must really be in the manufacturer's (or Bharat NCAP's) page.
 *  2. Every number in the value must be in the quote.
 *  3. The value carries the right unit for its type (km, kWh, kW, Nm, L …).
 *  4. The number is in a range that makes sense for a car sold in India.
 *  5. A claimed range names its test cycle (ARAI, MIDC or WLTP), and the
 *     quote says it. A safety rating names Bharat NCAP or Global NCAP and the
 *     year. A price is ex-showroom and says so.
 *  6. Same model, variant and key with different values = held for a person.
 *
 * No imports beyond ./text.ts: this file runs in Next (admin), under vitest
 * and under `node --experimental-strip-types` in the night runner. The TTLs
 * live in src/lib/facts.ts only; approval reads them there.
 */
import { hashOf, normalise, normaliseValue, numbersIn, quoteFound } from './text.ts';

/** Must equal CAR_FACT_TYPES in src/lib/facts.ts (a unit test checks it). */
export const CAR_SPEC_TYPES = [
  'range_km', 'battery_kwh', 'charge_dc_kw', 'charge_ac_kw', 'power_kw', 'torque_nm',
  'seats', 'boot_l', 'safety_rating', 'warranty', 'price_range',
] as const;
export type CarSpecType = (typeof CAR_SPEC_TYPES)[number];

export function isCarSpecType(t: string): t is CarSpecType {
  return (CAR_SPEC_TYPES as readonly string[]).includes(t);
}

/** Range test cycles we accept, as written in Indian and EU documents. */
export const RANGE_CYCLES = ['MIDC', 'ARAI', 'WLTP'] as const;

interface Rule {
  /** Canonical unit stored on the fact. */
  unit: string;
  /** The value must show its unit like this. */
  unitRe: RegExp;
  min: number;
  max: number;
  integer?: boolean;
}

/** Ranges are deliberately wide: they catch a misplaced decimal or a wrong
 *  field (a 489 kWh battery, a 45 km range), not unusual cars. */
export const CAR_RULES: Record<Exclude<CarSpecType, 'safety_rating' | 'warranty' | 'price_range'>, Rule> = {
  range_km:     { unit: 'km',    unitRe: /\d\s*(km|kms|kilomet(re|er)s?)\b/i, min: 50, max: 1200 },
  battery_kwh:  { unit: 'kWh',   unitRe: /\d\s*kwh\b/i, min: 5, max: 250 },
  charge_dc_kw: { unit: 'kW',    unitRe: /\d\s*kw\b/i, min: 3, max: 500 },
  charge_ac_kw: { unit: 'kW',    unitRe: /\d\s*kw\b/i, min: 1, max: 25 },
  power_kw:     { unit: 'kW',    unitRe: /\d\s*kw\b/i, min: 10, max: 1200 },
  torque_nm:    { unit: 'Nm',    unitRe: /\d\s*nm\b/i, min: 40, max: 2000 },
  seats:        { unit: 'seats', unitRe: /\d\s*(-\s*)?(seats?|seater)\b/i, min: 1, max: 9, integer: true },
  boot_l:       { unit: 'L',     unitRe: /\d\s*(l|litres?|liters?|ltrs?)\b/i, min: 20, max: 2500 },
};

/** Lakh / crore aware: "₹13,29,000" -> 1329000, "₹12.49 lakh" -> 1249000. */
export function rupeesIn(s: string): number[] {
  const out: number[] = [];
  const re = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(lakh|lac|crore|cr)?\b/gi;
  for (const m of s.matchAll(re)) {
    const hasCurrency = /₹|rs|inr/i.test(m[0]);
    const mult = m[2] ? (/^c/i.test(m[2]) ? 1e7 : 1e5) : 1;
    if (!hasCurrency && mult === 1) continue; // a bare number is not a price
    const n = Number(m[1]!.replace(/,/g, '')) * mult;
    if (Number.isFinite(n) && n > 0) out.push(Math.round(n));
  }
  return out;
}

/** The first number of a value, commas removed: "489 km" -> 489. */
export function firstNumber(value: string): number | null {
  const m = value.replace(/(\d),(?=\d)/g, '$1').match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** "MIDC Part 1 + Part 2" -> "MIDC"; "ARAI-certified" -> "ARAI". */
export function cycleOf(text: string | null | undefined): (typeof RANGE_CYCLES)[number] | null {
  const t = (text ?? '').toUpperCase();
  for (const c of RANGE_CYCLES) if (new RegExp(`\\b${c}\\b`).test(t)) return c;
  return null;
}

/** "Bharat NCAP 2024" / "BNCAP" / "Global NCAP 2023" -> programme + year (year may be missing). */
export function ncapOf(text: string | null | undefined): { programme: 'Bharat NCAP' | 'Global NCAP'; year: number | null } | null {
  const t = text ?? '';
  const programme = /\b(bharat\s*ncap|bncap)\b/i.test(t) ? 'Bharat NCAP' : /\b(global\s*ncap|gncap)\b/i.test(t) ? 'Global NCAP' : null;
  if (!programme) return null;
  const y = t.match(/\b(20[1-3]\d)\b/);
  return { programme, year: y ? Number(y[1]) : null };
}

export interface CarCandidateIn {
  id: number;
  variantName: string;
  type: string;
  key: string;
  value: string;
  qualifier: string | null;
  quote: string;
  docText: string;
}

export interface CarCandidateOut {
  id: number;
  status: 'verified' | 'held' | 'rejected';
  numericValue: number | null;
  unit: string | null;
  qualifier: string | null;
  reasons: string[];
}

/** One claim on its own (rules 1–5). Conflicts (rule 6) need the whole set. */
export function checkCarSpec(c: Omit<CarCandidateIn, 'id'>): Omit<CarCandidateOut, 'id' | 'status'> & { ok: boolean } {
  const reasons: string[] = [];
  const type = c.type;
  let numericValue: number | null = null;
  let unit: string | null = null;
  let qualifier: string | null = c.qualifier?.trim() || null;

  if (!isCarSpecType(type)) return { ok: false, numericValue, unit, qualifier, reasons: [`"${type}" is not a car spec type`] };
  if (!quoteFound(c.quote, c.docText)) reasons.push('quote not found in the document');
  // Prices are compared as rupee amounts below ("₹13.29 lakh" = "₹13,29,000").
  if (type !== 'price_range') {
    const qNums = new Set(numbersIn(c.quote));
    const missing = numbersIn(c.value).filter((n) => !qNums.has(n));
    if (missing.length) reasons.push(`number(s) ${missing.join(', ')} not in the quote`);
  }

  if (type in CAR_RULES) {
    const rule = CAR_RULES[type as keyof typeof CAR_RULES];
    unit = rule.unit;
    numericValue = firstNumber(c.value);
    if (!rule.unitRe.test(c.value)) reasons.push(`value must state its unit (${rule.unit})`);
    if (numericValue == null) reasons.push('no number in the value');
    else {
      if (numericValue < rule.min || numericValue > rule.max) reasons.push(`${numericValue} ${rule.unit} is outside ${rule.min}–${rule.max}`);
      if (rule.integer && !Number.isInteger(numericValue)) reasons.push('must be a whole number');
    }
    if (type === 'range_km') {
      const cycle = cycleOf(qualifier) ?? cycleOf(c.value);
      if (!cycle) reasons.push('range without a test cycle (ARAI, MIDC or WLTP)');
      else if (!new RegExp(`\\b${cycle}\\b`, 'i').test(c.quote)) reasons.push(`test cycle ${cycle} is not in the quote`);
      qualifier = cycle ?? qualifier;
    }
  } else if (type === 'safety_rating') {
    numericValue = firstNumber(c.value);
    unit = 'stars';
    if (!/\bstars?\b/i.test(c.value)) reasons.push('a rating must be stated in stars');
    if (numericValue == null || numericValue < 0 || numericValue > 5 || !Number.isInteger(numericValue)) reasons.push('stars must be 0–5');
    const n = ncapOf(qualifier) ?? ncapOf(c.value);
    if (!n) reasons.push('rating without its programme (Bharat NCAP or Global NCAP)');
    else {
      if (ncapOf(c.quote)?.programme !== n.programme) reasons.push(`${n.programme} is not named in the quote`);
      if (!n.year) reasons.push('rating without the year it was given');
      else if (!c.quote.includes(String(n.year))) reasons.push(`year ${n.year} is not in the quote`);
      qualifier = n.year ? `${n.programme} ${n.year}` : n.programme;
    }
  } else if (type === 'warranty') {
    const years = c.value.match(/(\d+)\s*(years?|yrs?)\b/i);
    const km = c.value.match(/(\d[\d,]*)\s*km\b/i);
    if (!years && !km) reasons.push('warranty must state years or km');
    if (years && (Number(years[1]) < 1 || Number(years[1]) > 15)) reasons.push('warranty years outside 1–15');
    numericValue = years ? Number(years[1]) : null;
    unit = years ? 'years' : null;
  } else if (type === 'price_range') {
    unit = 'INR';
    const amounts = rupeesIn(c.value);
    if (!amounts.length) reasons.push('price must be in rupees (₹, lakh or crore)');
    else {
      numericValue = Math.min(...amounts);
      if (amounts.some((a) => a < 200_000 || a > 100_000_000)) reasons.push('price outside ₹2 lakh – ₹10 crore');
      const qAmounts = new Set(rupeesIn(c.quote));
      if (amounts.some((a) => !qAmounts.has(a))) reasons.push('price amount not in the quote');
    }
    if (!/ex[-\s]?showroom/i.test(c.quote) && !/ex[-\s]?showroom/i.test(c.value)) reasons.push('price must be ex-showroom (and say so)');
    if (/on[-\s]?road/i.test(`${c.quote} ${c.value} ${c.qualifier ?? ''}`)) reasons.push('an on-road price is never stored (ex-showroom only)');
    qualifier = 'ex-showroom';
  }
  return { ok: reasons.length === 0, numericValue, unit, qualifier, reasons };
}

/** Rule 6 needs the set: same model + variant + key, different values -> all held. */
export function verifyCarCandidates(cands: CarCandidateIn[]): { candidates: CarCandidateOut[]; conflicts: { key: string; variant: string; values: string[]; fingerprint: string }[] } {
  const out: CarCandidateOut[] = cands.map((c) => {
    const r = checkCarSpec(c);
    return { id: c.id, status: r.ok ? 'verified' : 'rejected', numericValue: r.numericValue, unit: r.unit, qualifier: r.qualifier, reasons: r.reasons };
  });
  const groups = new Map<string, number[]>();
  cands.forEach((c, i) => {
    if (out[i]!.status !== 'verified') return;
    const k = `${normalise(c.variantName)}|${c.key}`;
    groups.set(k, [...(groups.get(k) ?? []), i]);
  });
  const conflicts: { key: string; variant: string; values: string[]; fingerprint: string }[] = [];
  for (const [k, idx] of groups) {
    const values = [...new Set(idx.map((i) => `${normaliseValue(cands[i]!.value)}|${(out[i]!.qualifier ?? '').toLowerCase()}`))];
    if (values.length < 2) continue;
    for (const i of idx) {
      out[i]!.status = 'held';
      out[i]!.reasons.push(`conflict: ${idx.length} claims for ${cands[i]!.key}${cands[i]!.variantName ? ` (${cands[i]!.variantName})` : ''} disagree`);
    }
    const [variant, key] = k.split('|') as [string, string];
    conflicts.push({ key, variant, values: idx.map((i) => cands[i]!.value), fingerprint: hashOf({ k, values: values.sort() }) });
  }
  return { candidates: out, conflicts };
}

/** Model keys look like range_km, range_km_long_range, safety_adult. Anything else falls back to the type. */
export function carKeyFor(type: string, key: string | undefined): string {
  const k = (key ?? '').toLowerCase();
  if (/^[a-z][a-z0-9_]{1,63}$/.test(k) && (k === type || k.startsWith(`${type.split('_')[0]}_`))) return k;
  return type;
}

/** A URL path segment from a name: "Nexon EV" -> "nexon-ev", "XEV 9e" -> "xev-9e". */
export function carSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-vs-/g, '-v-')
    .slice(0, 90);
}
