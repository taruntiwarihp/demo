import type { Confidence } from './confidence.ts';

/** A fact the writer may use. `ref` is "f<id>" for a live fact, "c<id>" for a verified candidate. */
export interface PageFact {
  ref: string;
  type: string;
  key: string;
  value: string;
  confidence: Confidence;
}

export interface CopyBlock { heading: string; bodyMd: string; citedFactIds: string[] }
export interface CopyFaq { question: string; answer: string; citedFactIds: string[] }

export interface DraftCopy {
  answer: string;
  blocks: CopyBlock[];
  faqs: CopyFaq[];
}

export interface GateEntity {
  id: number;
  name: string;
  category: string;
  typeLabel: string;
  aliases: string[];
  cityName: string | null;
  stateName: string | null;
  countryName: string | null;
  neighbourhoods: string[];
  lat: number | null;
  lon: number | null;
  hasHeroImage: boolean;
}

export interface GateSource { title: string; licence: string | null; tier: number; publisher: string }

export interface GateContext {
  entity: GateEntity;
  city: { lat: number | null; lon: number | null; radiusKm: number };
  /** Facts the writer was given (confidence ≥ medium). */
  facts: PageFact[];
  /** Every source behind the page: entity sources and the documents candidates came from. */
  sources: GateSource[];
  images: { licence: string | null; attribution: string | null }[];
  /** Everything the collector fetched for this entity. */
  research: { licence: string; text: string; url: string }[];
  openConflicts: { key: string }[];
  /** Current copy of other pages of the same category. */
  sameTypeTexts: { entityId: number; text: string }[];
  /** Owner research policy (PIPELINE_RESEARCH_FACTS=1): G6 accepts a tier 4 source as the best one. */
  researchFacts?: boolean;
}

export interface GateResult {
  gate: 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6' | 'G7' | 'G8' | 'G9' | 'G10';
  passed: boolean;
  critical: boolean;
  score: number | null;
  reasons: string[];
}

export interface JudgeVerdict {
  usefulness: number;
  editorial: number;
  contradictions: { text: string; factRef?: string; why: string }[];
  notes: string[];
}
