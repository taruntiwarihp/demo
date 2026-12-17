/**
 * Source tiers (roadmap §9.1) and computed fact confidence (§9.2).
 *
 *   high   = a tier 1–2 source, OR two independent sources at tier ≤ 4
 *   medium = one source at tier 3–4
 *   low    = everything else — never renders publicly, never reaches the writer
 *
 * Research policy (owner, 2026-12-17; on when PIPELINE_RESEARCH_FACTS=1):
 * official sites mostly block us, so a claim quoted verbatim from Wikipedia
 * or Wikivoyage and written up in our own words may stand at **medium** —
 * never high, so it never carries a price or opening hours (G2 wants high
 * for those) and never counts towards "two independent sources".
 *
 * "Independent" means different publishers: two pages of one tourism board
 * are one voice.
 */

export type Confidence = 'high' | 'medium' | 'low';

export const TIER_BY_SOURCE_TYPE: Record<string, number> = {
  government: 1, asi: 1, unesco: 1,
  tourism_board: 2, official_site: 2,
  wikidata: 4, openstreetmap: 4,
  press: 5,
  wikimedia: 6, openverse: 6, first_hand: 6, other: 6,
};

/** Raw-document kinds the collector produces. Wikipedia and Wikivoyage are
 *  research input only, so they sit at tier 6 and can never carry a fact alone. */
export const TIER_BY_DOC_KIND: Record<string, number> = {
  official: 2, wikidata: 4, wikipedia: 6, wikivoyage: 6,
};

export interface Evidence {
  tier: number;
  /** Publisher or host; evidence from one publisher counts once. */
  publisher: string;
  /** Research-only text (Wikipedia, Wikivoyage). */
  research?: boolean;
}

export interface ConfidencePolicy {
  /** Research claims may stand at medium (owner policy, PIPELINE_RESEARCH_FACTS=1). */
  researchCounts?: boolean;
}

export function researchPolicyFromEnv(env: Record<string, string | undefined> = process.env): ConfidencePolicy {
  return { researchCounts: env.PIPELINE_RESEARCH_FACTS === '1' };
}

export function computeConfidence(evidence: Evidence[], policy: ConfidencePolicy = {}): { confidence: Confidence; corroboration: number } {
  const best = new Map<string, number>();
  for (const e of evidence) {
    const p = e.publisher.trim().toLowerCase();
    best.set(p, Math.min(best.get(p) ?? 9, e.tier));
  }
  const tiers = [...best.values()];
  const corroboration = tiers.length;
  if (tiers.some((t) => t <= 2)) return { confidence: 'high', corroboration };
  if (tiers.filter((t) => t <= 4).length >= 2) return { confidence: 'high', corroboration };
  if (tiers.some((t) => t >= 3 && t <= 4)) return { confidence: 'medium', corroboration };
  if (policy.researchCounts && evidence.some((e) => e.research)) return { confidence: 'medium', corroboration };
  return { confidence: 'low', corroboration };
}

export const CONFIDENCE_RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };

/** Licences a source or image may carry and still be used (G4). Matched
 *  case-insensitively against the start of the stored licence string. */
export const ALLOWED_LICENCES = [
  'cc0', 'public domain', 'pd', 'cc-by', 'cc by', 'cc-by-sa', 'cc by-sa', 'odbl',
  'goi', 'godl', 'official', 'first-hand', 'press', 'ogl',
];

export function licenceAllowed(licence: string | null | undefined): boolean {
  if (!licence) return false;
  const l = licence.trim().toLowerCase();
  if (/all rights reserved|proprietary|unknown|non-?commercial|\bnc\b|no-?deriv|\bnd\b/.test(l)) return false;
  return ALLOWED_LICENCES.some((a) => l.startsWith(a));
}

/** Text under these licences may inform research but must not be copied (G4). */
export function isShareAlike(licence: string): boolean {
  return /by-?sa|share.?alike/i.test(licence);
}
