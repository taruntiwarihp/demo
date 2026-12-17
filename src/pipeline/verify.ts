/**
 * Verify stage: code, no model (roadmap §8.1). Decides for each extracted
 * claim whether it stands, and holds disagreements for a person.
 *
 *  1. The quote must really be in the document it came from.
 *  2. Every number in the value must be in the quote.
 *  3. Same key, different value (from any two sources, live facts included)
 *     is a conflict: every candidate on that key is held.
 *  4. Coordinates must agree with the entity's and sit inside the city.
 *  5. Confidence is computed from tiers and independent publishers.
 */
import { computeConfidence, type Confidence, type ConfidencePolicy } from './confidence.ts';
import { haversineKm, hashOf, numbersIn, quoteFound, sameClaim, timesIn } from './text.ts';

export const CHIP_TYPES = [
  'price', 'opening_hours', 'duration', 'veg_status', 'signature',
  'crowd', 'transit', 'season', 'accessibility', 'contact',
] as const;
/** Evidence-only types: they back prose (G1) but never become a chip. */
export const EVIDENCE_TYPES = ['history', 'designation', 'location', 'feature', 'coordinates', 'website'] as const;
export const CANDIDATE_TYPES: readonly string[] = [...CHIP_TYPES, ...EVIDENCE_TYPES];

/** Wikidata coordinates further than this from the stored point disagree. */
export const COORD_AGREE_KM = 2;

export interface CandidateIn {
  id: number;
  type: string;
  key: string;
  value: string;
  quote: string;
  tier: number;
  publisher: string;
  sourceTitle: string;
  docText: string;
  /** From research-only text (Wikipedia, Wikivoyage). */
  research?: boolean;
}

export interface LiveFactIn { id: number; key: string; value: string }

export interface CandidateOut {
  id: number;
  status: 'verified' | 'held' | 'rejected';
  confidence: Confidence | null;
  corroboration: number;
  reasons: string[];
}

export interface ConflictOut {
  key: string;
  fingerprint: string;
  claims: { ref: string; value: string; source: string; quote?: string }[];
}

export interface VerifyInput {
  entityId: number;
  entity: { lat: number | null; lon: number | null };
  city: { lat: number | null; lon: number | null; radiusKm: number };
  candidates: CandidateIn[];
  liveFacts: LiveFactIn[];
  policy?: ConfidencePolicy;
}

function parseLatLon(v: string): { lat: number; lon: number } | null {
  const m = v.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  return { lat: Number(m[1]), lon: Number(m[2]) };
}

function valueInQuote(value: string, quote: string): boolean {
  const qTimes = new Set(timesIn(quote));
  const vTimes = timesIn(value);
  if (vTimes.length && vTimes.every((t) => qTimes.has(t))) return true;
  const qNums = new Set(numbersIn(quote));
  return numbersIn(value).every((n) => qNums.has(n));
}

export function verifyCandidates(input: VerifyInput): { candidates: CandidateOut[]; conflicts: ConflictOut[] } {
  const out = new Map<number, CandidateOut>();
  const conflicts: ConflictOut[] = [];

  for (const c of input.candidates) {
    const reasons: string[] = [];
    if (!CANDIDATE_TYPES.includes(c.type)) reasons.push(`type "${c.type}" is not allowed`);
    if (c.type !== 'coordinates' && !quoteFound(c.quote, c.docText)) reasons.push('quote not found in the source text');
    if (!valueInQuote(c.value, c.quote)) reasons.push('value has a number the quote does not');
    if (c.type === 'coordinates') {
      const p = parseLatLon(c.value);
      if (!p) reasons.push('coordinates do not parse');
      else if (input.city.lat != null && input.city.lon != null) {
        const km = haversineKm(p, { lat: input.city.lat, lon: input.city.lon });
        if (km > input.city.radiusKm) reasons.push(`coordinates are ${km.toFixed(1)} km from the city centre (limit ${input.city.radiusKm} km)`);
      }
    }
    out.set(c.id, {
      id: c.id,
      status: reasons.length ? 'rejected' : 'verified',
      confidence: null,
      corroboration: 0,
      reasons,
    });
  }

  const alive = input.candidates.filter((c) => out.get(c.id)!.status !== 'rejected');
  const byKey = new Map<string, CandidateIn[]>();
  for (const c of alive) byKey.set(c.key, [...(byKey.get(c.key) ?? []), c]);

  for (const [key, group] of byKey) {
    // Cluster agreeing values. Coordinates agree within COORD_AGREE_KM.
    type Claim = { ref: string; value: string; source: string; quote?: string; cand?: CandidateIn };
    const claims: Claim[] = group.map((c) => ({ ref: `c${c.id}`, value: c.value, source: c.sourceTitle, quote: c.quote, cand: c }));
    const live = input.liveFacts.find((f) => f.key === key);
    if (live) claims.push({ ref: `f${live.id}`, value: live.value, source: 'live fact' });
    if (key === 'coordinates' && input.entity.lat != null && input.entity.lon != null) {
      claims.push({ ref: 'entity', value: `${input.entity.lat},${input.entity.lon}`, source: 'entity record' });
    }
    const agree = (a: string, b: string) => {
      if (key === 'coordinates') {
        const pa = parseLatLon(a);
        const pb = parseLatLon(b);
        return !!pa && !!pb && haversineKm(pa, pb) <= COORD_AGREE_KM;
      }
      return sameClaim(a, b);
    };
    const clusters: Claim[][] = [];
    for (const cl of claims) {
      const home = clusters.find((k) => agree(k[0]!.value, cl.value));
      if (home) home.push(cl);
      else clusters.push([cl]);
    }

    if (clusters.length > 1) {
      const fingerprint = hashOf({ e: input.entityId, key, v: claims.map((c) => `${c.ref}=${c.value}`).sort() });
      conflicts.push({ key, fingerprint, claims: claims.map(({ cand: _c, ...rest }) => rest) });
      for (const c of group) {
        const o = out.get(c.id)!;
        o.status = 'held';
        o.reasons.push(`conflict on "${key}": ${clusters.map((k) => `"${k[0]!.value}"`).join(' vs ')}`);
      }
      continue;
    }

    const evidence = group.map((c) => ({ tier: c.tier, publisher: c.publisher, research: c.research }));
    const { confidence, corroboration } = computeConfidence(evidence, input.policy);
    for (const c of group) {
      const o = out.get(c.id)!;
      o.confidence = confidence;
      o.corroboration = corroboration + (live ? 1 : 0);
      if (live) o.reasons.push(`agrees with live fact f${live.id}`);
    }
  }

  return { candidates: [...out.values()], conflicts };
}
