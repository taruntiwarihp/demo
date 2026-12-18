import { FACT_TYPES, type FactTypeKey } from '@/lib/facts';
import type { CEntity, CFact, Corpus, CRegion } from './types';

/* ===========================================================================
   Sentences with footnotes. A fact never appears in an answer except through
   factLine(), which always attaches the fact's footnote, so a claim without a
   source cannot be built. checkGrounded() verifies that after the fact.
   =========================================================================== */

export type Seg = string | { ref: number };
export interface Sentence { segs: Seg[] }

export interface FootnoteSource { title: string; url: string | null; publisher: string | null }

export interface Footnote {
  n: number;
  /** The fact row; null for a region's editorial best-season note. */
  factId: number | null;
  label: string;
  value: string;
  /** What the claim is about: "Amer Fort", "Rajasthan". */
  subject: string;
  /** The FactTrail page that shows this claim: the URL to cite. */
  href: string;
  verifiedAt: string | null;
  sources: FootnoteSource[];
  /** Set when no outside source is recorded (region notes). */
  note?: string;
}

export function sentence(...segs: Seg[]): Sentence {
  return { segs: segs.filter((s) => s !== '') };
}

export function sentenceText(s: Sentence): string {
  return s.segs.map((x) => (typeof x === 'string' ? x : '')).join('');
}

export interface Citer {
  notes: Footnote[];
  fact(e: CEntity, f: CFact): { ref: number };
  region(r: Pick<CRegion, 'name' | 'path' | 'bestSeason'>): { ref: number };
  factIds(): number[];
}

export function makeCiter(corpus: Corpus): Citer {
  const notes: Footnote[] = [];
  const byKey = new Map<string, number>();
  const add = (key: string, make: (n: number) => Footnote) => {
    const have = byKey.get(key);
    if (have) return { ref: have };
    const n = notes.length + 1;
    notes.push(make(n));
    byKey.set(key, n);
    return { ref: n };
  };
  return {
    notes,
    fact: (e, f) =>
      add(`f${f.id}`, (n) => ({
        n,
        factId: f.id,
        label: FACT_TYPES[f.type]?.label ?? f.type,
        value: f.value,
        subject: e.name,
        href: e.path,
        verifiedAt: f.verifiedAt.toISOString(),
        sources: f.sourceIds
          .map((id) => corpus.sources[id])
          .filter((s): s is NonNullable<typeof s> => !!s)
          .slice(0, 3)
          .map((s) => ({ title: s.title, url: s.url, publisher: s.publisher })),
      })),
    region: (r) =>
      add(`r${r.path}`, (n) => ({
        n,
        factId: null,
        label: 'Best season',
        value: r.bestSeason ?? '',
        subject: r.name,
        href: r.path,
        verifiedAt: null,
        sources: [],
        note: 'FactTrail editor note on the region page; no outside source is recorded for it.',
      })),
    factIds: () => notes.filter((x) => x.factId !== null).map((x) => x.factId!),
  };
}

const end = (v: string) => (/[.!?]$/.test(v) ? '' : '.');

/**
 * One fact as one short sentence, footnoted. `name` null = the subject is
 * already the heading of the list row, so the sentence drops it.
 */
export function factLine(cite: Citer, e: CEntity, f: CFact, withName = true): Sentence {
  const n = withName ? e.name : null;
  const r = cite.fact(e, f);
  const v = f.value;
  const t: FactTypeKey = f.type;
  const lead: Partial<Record<FactTypeKey, string>> = {
    opening_hours: n ? `Hours at ${n}: ` : 'Hours: ',
    duration: n ? `Plan ${v} for ${n}` : `Plan ${v}`,
    crowd: n ? `Crowds at ${n}: ` : 'Crowds: ',
    transit: n ? `To reach ${n}: ` : 'Getting there: ',
    veg_status: n ? `Diet at ${n}: ` : 'Diet: ',
    signature: n ? `Signature at ${n}: ` : 'Signature: ',
    season: n ? (e.typeKey === 'festival' ? `${n} falls in ` : `Season for ${n}: `) : 'Season: ',
    price: n ? `Price at ${n}: ` : 'Price: ',
    accessibility: n ? `Access at ${n}: ` : 'Access: ',
    contact: n ? `Contact for ${n}: ` : 'Contact: ',
  };
  if (t === 'duration') return sentence(`${lead[t]}.`, r);
  return sentence(`${lead[t] ?? `${FACT_TYPES[t]?.label ?? t}: `}${v}${end(v)}`, r);
}

/**
 * The code check from the roadmap (Phase 5 risks): every footnote reference
 * must sit in a sentence that contains its own fact value, and every footnote
 * must point at a fact that is in the corpus and live. A failing answer is
 * replaced by a coverage message by the caller.
 */
export function checkGrounded(
  parts: Sentence[],
  notes: Footnote[],
  corpus: Corpus,
  now: Date,
): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const live = new Map<number, CFact>();
  for (const e of corpus.entities) for (const f of e.facts) if (f.expiresAt.getTime() > now.getTime()) live.set(f.id, f);
  for (const note of notes) {
    if (note.factId === null) continue;
    const f = live.get(note.factId);
    if (!f) problems.push(`footnote ${note.n}: fact ${note.factId} is not live`);
    else if (f.value !== note.value) problems.push(`footnote ${note.n}: value differs from fact ${note.factId}`);
  }
  for (const s of parts) {
    const text = sentenceText(s);
    for (const seg of s.segs) {
      if (typeof seg === 'string') continue;
      const note = notes[seg.ref - 1];
      if (!note) problems.push(`ref ${seg.ref} has no footnote`);
      else if (note.value && !text.includes(note.value)) problems.push(`ref ${seg.ref}: "${note.value}" not in "${text}"`);
    }
  }
  return { ok: problems.length === 0, problems };
}
