/**
 * Publishing quality gates (roadmap §9.3). G1–G7 and G10 (readability) are code; G8/G9 come from
 * the judge call and G3 takes the judge's contradiction list too.
 *
 * A failed critical gate blocks publishing whatever the scores say. Nothing
 * here publishes anything: the outcome only decides between "rewrite" and
 * "editor queue".
 */
import { CONFIDENCE_RANK, licenceAllowed } from './confidence.ts';
import { haversineKm, normalise, numbersIn, overlap, paragraphsOf, sentencesOf, timesIn, trigramSimilarity, wordCount } from './text.ts';
import type { DraftCopy, GateContext, GateResult, JudgeVerdict, PageFact } from './types.ts';

export const MAX_REWRITES = 2;
/** G4: share of 6-word sequences shared with any research text. */
export const COPY_SHARE_MAX = 0.08;
/** G4: a run of this many consecutive copied words fails on its own. */
export const COPY_RUN_MAX = 12;
/** G5: trigram similarity to another page of the same category. */
export const SIMILARITY_MAX = 0.35;
/** Fact types whose claim must be high confidence to appear in prose (G2). */
export const KEY_FACT_TYPES = new Set(['price', 'opening_hours']);

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september',
  'october', 'november', 'december', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec'];
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DEMONYMS: Record<string, string[]> = { india: ['indian', 'indians'] };
/** Words that open a sentence before a name ("The Amer Road bus") without being part of it. */
const OPENERS = new Set(('the a an this that these those its it in on at from for by with to of and but or if when where ' +
  'what how why which who each every most some many both after before during between inside outside near there here ' +
  'take visit allow plan come go walk ask book buy').split(' '));

export function proseOf(copy: DraftCopy, withHeadings = true): string {
  return [
    copy.answer,
    ...copy.blocks.flatMap((b) => (withHeadings ? [b.heading, b.bodyMd] : [b.bodyMd])),
    ...copy.faqs.flatMap((f) => [f.question, f.answer]),
  ].join('\n\n');
}

/* ── G1 grounding ─────────────────────────────────────────────────────────── */

const TIME_RE = /\b\d{1,2}(?:[:.]\d{2})\s*(?:am|pm|a\.m\.|p\.m\.)?|\b\d{1,2}\s*(?:am|pm|a\.m\.|p\.m\.)/gi;

/** Proper-noun candidates: capitalised words that do not open a sentence,
 *  plus a sentence-opening word that is followed by another capitalised word
 *  ("Raja Man Singh"). A lone sentence-opening word is not checked: without a
 *  dictionary it cannot be told apart from "Tickets" or "Visitors". */
export function properNouns(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\n+/)) {
    const clean = line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').replace(/[*_`#>]/g, ' ');
    for (const sentence of clean.split(/(?<=[.!?:;])\s+|\s+[–—-]\s+|[()"“”]/)) {
      const toks = sentence.split(/\s+/).filter(Boolean);
      toks.forEach((raw, i) => {
        const w = raw.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').replace(/['’]s$/, '');
        if (!w || !/^\p{Lu}/u.test(w)) return;
        if (i === 0) {
          const next = toks[1]?.replace(/^[^\p{L}]+/u, '');
          if (!next || !/^\p{Lu}/u.test(next) || OPENERS.has(w.toLowerCase())) return;
        }
        if (w !== 'I') out.push(w);
      });
    }
  }
  return out;
}

function groundingVocabulary(ctx: GateContext): Set<string> {
  const e = ctx.entity;
  const vocab = new Set<string>();
  const add = (s: string | null | undefined) => {
    if (!s) return;
    for (const w of normalise(s).split(/[^\p{L}\p{N}]+/u)) if (w) vocab.add(w.replace(/'s$/, ''));
  };
  [e.name, e.typeLabel, e.cityName, e.stateName, e.countryName, ...e.aliases, ...e.neighbourhoods].forEach(add);
  ctx.facts.forEach((f) => add(f.value));
  MONTHS.forEach((m) => vocab.add(m));
  DAYS.forEach((d) => vocab.add(d));
  (DEMONYMS[normalise(e.countryName ?? '')] ?? []).forEach((d) => vocab.add(d));
  return vocab;
}

export function gateG1(copy: DraftCopy, ctx: GateContext): GateResult & { groundedBy: Set<string> } {
  const reasons: string[] = [];
  const groundedBy = new Set<string>();
  const factTimes = new Map<number, string[]>();
  const factNumbers = new Map<string, string[]>();
  for (const f of ctx.facts) {
    for (const t of timesIn(f.value)) factTimes.set(t, [...(factTimes.get(t) ?? []), f.ref]);
    for (const n of numbersIn(f.value)) factNumbers.set(n, [...(factNumbers.get(n) ?? []), f.ref]);
  }
  // Numbers inside the entity's own name ("Jantar Mantar" has none; "Hotel 1559 AD" has one) are grounded.
  for (const n of numbersIn(ctx.entity.name)) factNumbers.set(n, [...(factNumbers.get(n) ?? []), 'name']);

  const prose = proseOf(copy);
  // Times first, so "5:30 pm" is compared as a time and not as "5" and "30".
  for (const m of prose.matchAll(TIME_RE)) {
    const mins = timesIn(m[0]);
    const t = mins[0];
    if (t === undefined) continue;
    const refs = factTimes.get(t);
    if (refs) refs.forEach((r) => groundedBy.add(r));
    else reasons.push(`time "${m[0].trim()}" is not in any fact`);
  }
  const rest = prose.replace(TIME_RE, ' ');
  for (const n of new Set(numbersIn(rest))) {
    const refs = factNumbers.get(n);
    if (refs) refs.forEach((r) => groundedBy.add(r));
    else reasons.push(`number "${n}" is not in any fact`);
  }

  const vocab = groundingVocabulary(ctx);
  const nounText = [copy.answer, ...copy.blocks.map((b) => b.bodyMd), ...copy.faqs.flatMap((f) => [f.question, f.answer])].join('\n');
  for (const noun of new Set(properNouns(nounText))) {
    const key = normalise(noun).replace(/'s$/, '');
    const parts = key.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    if (parts.length && parts.every((p) => vocab.has(p))) {
      for (const f of ctx.facts) if (parts.some((p) => normalise(f.value).includes(p))) groundedBy.add(f.ref);
      continue;
    }
    reasons.push(`name "${noun}" is not in any fact`);
  }

  // Wave 1: a page outside India never states an amount in rupees, even one a fact gives.
  if (!isIndiaCountry(ctx.entity.countryName)) {
    const m = prose.match(RUPEE_RE);
    if (m) reasons.push(`rupee amount "${m[0].trim()}" on a page outside India (${ctx.entity.countryName}): prices there are in the local currency`);
  }

  return { gate: 'G1', passed: reasons.length === 0, critical: true, score: null, reasons, groundedBy };
}

/** ₹, Rs, INR or the word rupee(s). */
export const RUPEE_RE = /₹\s*\d*|\bRs\.?\s*\d|\bINR\b|\brupees?\b/i;

/** No country (a seeded dish carries only a state) counts as India. */
export function isIndiaCountry(countryName: string | null | undefined): boolean {
  return !countryName || normalise(countryName) === 'india';
}

/* ── G2 source reliability ───────────────────────────────────────────────── */

export function gateG2(copy: DraftCopy, ctx: GateContext, groundedBy: Set<string>): GateResult {
  const reasons: string[] = [];
  const byRef = new Map<string, PageFact>(ctx.facts.map((f) => [f.ref, f]));
  const cited = new Set<string>([
    ...copy.blocks.flatMap((b) => b.citedFactIds),
    ...copy.faqs.flatMap((f) => f.citedFactIds),
  ]);
  for (const ref of cited) if (!byRef.has(ref)) reasons.push(`cites "${ref}", which is not a fact on this page`);
  for (const ref of new Set([...cited, ...groundedBy])) {
    const f = byRef.get(ref);
    if (!f) continue;
    if (CONFIDENCE_RANK[f.confidence] < CONFIDENCE_RANK.medium) reasons.push(`${ref} (${f.key}) is low confidence`);
    else if (KEY_FACT_TYPES.has(f.type) && f.confidence !== 'high') {
      reasons.push(`${ref} (${f.key}) is a ${f.type} fact at ${f.confidence} confidence; key facts must be high`);
    }
  }
  return { gate: 'G2', passed: reasons.length === 0, critical: true, score: null, reasons };
}

/* ── G3 consistency (code half; the judge adds contradictions) ───────────── */

export function gateG3(ctx: GateContext, judge?: JudgeVerdict | null): GateResult {
  const reasons = ctx.openConflicts.map((c) => `open conflict on "${c.key}" — a person must resolve it`);
  for (const c of judge?.contradictions ?? []) {
    reasons.push(`judge: "${c.text}" contradicts ${c.factRef ?? 'the facts'} — ${c.why}`);
  }
  return { gate: 'G3', passed: reasons.length === 0, critical: true, score: null, reasons };
}

/* ── G4 licensing ────────────────────────────────────────────────────────── */

export function gateG4(copy: DraftCopy, ctx: GateContext): GateResult {
  const reasons: string[] = [];
  for (const s of ctx.sources) {
    if (!licenceAllowed(s.licence)) reasons.push(`source "${s.title}" has licence "${s.licence ?? 'none'}", which is not allowed`);
  }
  ctx.images.forEach((img, i) => {
    if (!licenceAllowed(img.licence)) reasons.push(`image ${i + 1} has licence "${img.licence ?? 'none'}"`);
    if (!img.attribution?.trim()) reasons.push(`image ${i + 1} has no attribution`);
  });
  const prose = proseOf(copy, false);
  let worst = 0;
  for (const doc of ctx.research) {
    const o = overlap(prose, doc.text);
    worst = Math.max(worst, o.share);
    if (o.share >= COPY_SHARE_MAX) {
      reasons.push(`${Math.round(o.share * 100)} % of the wording matches ${doc.url} (${doc.licence}); limit ${COPY_SHARE_MAX * 100} %`);
    } else if (o.longestRun >= COPY_RUN_MAX) {
      reasons.push(`a run of ${o.longestRun} words is copied from ${doc.url} (${doc.licence})`);
    }
  }
  return { gate: 'G4', passed: reasons.length === 0, critical: true, score: worst, reasons };
}

/* ── G5 uniqueness ───────────────────────────────────────────────────────── */

export function gateG5(copy: DraftCopy, ctx: GateContext): GateResult {
  const prose = proseOf(copy, false);
  let worst = 0;
  const reasons: string[] = [];
  for (const other of ctx.sameTypeTexts) {
    if (other.entityId === ctx.entity.id) continue;
    const s = trigramSimilarity(prose, other.text);
    worst = Math.max(worst, s);
    if (s >= SIMILARITY_MAX) reasons.push(`similarity ${s.toFixed(2)} to entity ${other.entityId} (limit ${SIMILARITY_MAX})`);
  }
  return { gate: 'G5', passed: reasons.length === 0, critical: true, score: worst, reasons };
}

/* ── G6 completeness (entity page minimum, roadmap §6) ───────────────────── */

export function gateG6(copy: DraftCopy, ctx: GateContext): GateResult {
  const reasons: string[] = [];
  const usable = ctx.facts.filter((f) => CONFIDENCE_RANK[f.confidence] >= CONFIDENCE_RANK.medium);
  if (usable.length < 4) reasons.push(`${usable.length} facts at medium confidence or better; the minimum is 4`);
  const publishers = new Set(ctx.sources.map((s) => s.publisher.trim().toLowerCase()).filter(Boolean));
  if (publishers.size < 2) reasons.push(`${publishers.size} independent source(s); the minimum is 2`);
  const notes: string[] = [];
  if (!ctx.sources.some((s) => s.tier <= 3)) {
    // Owner policy 2026-12-17: research-sourced pages are allowed, with an open-data (tier 4) source at least.
    if (ctx.researchFacts && ctx.sources.some((s) => s.tier <= 4)) notes.push('no tier 1–3 source: research-sourced page (owner policy), best source is tier 4');
    else reasons.push('no tier 1–3 source');
  }
  const { lat, lon } = ctx.entity;
  if (lat == null || lon == null) reasons.push('no coordinates');
  else if (ctx.city.lat != null && ctx.city.lon != null) {
    const km = haversineKm({ lat, lon }, { lat: ctx.city.lat, lon: ctx.city.lon });
    if (km > ctx.city.radiusKm) reasons.push(`coordinates are ${km.toFixed(1)} km from the city centre (limit ${ctx.city.radiusKm} km)`);
  }
  if (!ctx.entity.hasHeroImage) reasons.push('no cleared hero image');
  if (!copy.answer.trim()) reasons.push('no answer block');
  if (copy.blocks.length < 2) reasons.push(`${copy.blocks.length} copy block(s); the minimum is 2`);
  if (copy.faqs.length < 2) reasons.push(`${copy.faqs.length} FAQ(s); the minimum is 2`);
  // A passing gate may carry notes (shown to the editor); only failures block.
  return { gate: 'G6', passed: reasons.length === 0, critical: true, score: null, reasons: reasons.length ? reasons : notes };
}

/* ── G7 technical (not critical; fixed in place) ─────────────────────────── */

function sentenceCase(heading: string, keep: Set<string>): string {
  return heading
    .split(/(\s+)/)
    .map((w, i) => {
      if (i === 0 || /^\s+$/.test(w)) return w;
      const bare = normalise(w).replace(/[^\p{L}\p{N}]/gu, '');
      if (keep.has(bare) || /^\p{Lu}{2,}$/u.test(w)) return w;
      return w.charAt(0).toLowerCase() + w.slice(1);
    })
    .join('');
}

export function gateG7(copy: DraftCopy, ctx: GateContext): { result: GateResult; fixed: DraftCopy } {
  const reasons: string[] = [];
  const keep = groundingVocabulary(ctx);
  for (const m of MONTHS.concat(DAYS)) keep.delete(m); // months stay capitalised by the rule below anyway
  const fixed: DraftCopy = {
    answer: copy.answer.trim(),
    blocks: copy.blocks.map((b) => {
      let heading = b.heading.replace(/^#+\s*/, '').trim();
      const sc = sentenceCase(heading, keep);
      if (sc !== heading) { reasons.push(`heading "${heading}" set in sentence case`); heading = sc; }
      if (heading.length > 70) reasons.push(`heading "${heading.slice(0, 30)}…" is ${heading.length} characters`);
      let bodyMd = b.bodyMd.trim();
      if (/^#\s/m.test(bodyMd)) { reasons.push('a block carried its own H1; demoted'); bodyMd = bodyMd.replace(/^#\s/gm, '### '); }
      if (/https?:\/\//.test(bodyMd)) reasons.push(`block "${heading}" contains a URL; links come from sources, not prose`);
      return { ...b, heading, bodyMd };
    }),
    faqs: copy.faqs.map((f) => {
      let question = f.question.trim();
      if (!question.endsWith('?')) { reasons.push(`FAQ "${question.slice(0, 30)}…" did not end with "?"`); question += '?'; }
      return { ...f, question, answer: f.answer.trim() };
    }),
  };
  const n = wordCount(fixed.answer);
  if (n < 40 || n > 60) reasons.push(`answer is ${n} words; the target is 40–60`);
  if (fixed.blocks.some((b) => !b.bodyMd)) reasons.push('an empty copy block');
  // Passing means nothing was left unfixed: auto-fixes are notes, not failures.
  const unfixed = reasons.filter((r) => !/sentence case|demoted|did not end/.test(r));
  return {
    result: { gate: 'G7', passed: unfixed.length === 0, critical: false, score: null, reasons },
    fixed,
  };
}

/* ── G10 readability (critical, rewritable) ──────────────────────────────── */

/** Owner rule 2026-12-17: short paragraphs, easy to read and to listen to — never a wall of text. */
export const READ = {
  paragraphWords: 50,
  paragraphSentences: 3,
  sentenceWords: 28,
  blockWords: 130,
  listItemWords: 20,
  faqAnswerWords: 45,
} as const;

export function gateG10(copy: DraftCopy): GateResult {
  const reasons: string[] = [];
  const clip = (t: string) => `"${t.slice(0, 40)}${t.length > 40 ? '…' : ''}"`;
  const longSentences = (text: string, where: string) => {
    for (const s of sentencesOf(text)) {
      const n = wordCount(s);
      if (n > READ.sentenceWords) reasons.push(`${where}: a ${n}-word sentence ${clip(s)}; keep sentences under ${READ.sentenceWords} words`);
    }
  };
  longSentences(copy.answer, 'answer');
  for (const b of copy.blocks) {
    const total = wordCount(b.bodyMd);
    if (total > READ.blockWords) reasons.push(`block "${b.heading}" is ${total} words; the limit is ${READ.blockWords}`);
    for (const para of paragraphsOf(b.bodyMd)) {
      if (para.kind === 'list') {
        for (const item of para.lines) {
          const n = wordCount(item);
          if (n > READ.listItemWords) reasons.push(`block "${b.heading}": a ${n}-word list item ${clip(item)}; the limit is ${READ.listItemWords}`);
        }
        continue;
      }
      const text = para.lines[0]!;
      const n = wordCount(text);
      const ss = sentencesOf(text).length;
      if (n > READ.paragraphWords) reasons.push(`block "${b.heading}": a ${n}-word paragraph ${clip(text)}; split it (limit ${READ.paragraphWords} words)`);
      else if (ss > READ.paragraphSentences) reasons.push(`block "${b.heading}": a ${ss}-sentence paragraph ${clip(text)}; split it (limit ${READ.paragraphSentences})`);
      longSentences(text, `block "${b.heading}"`);
    }
  }
  for (const f of copy.faqs) {
    const n = wordCount(f.answer);
    if (n > READ.faqAnswerWords) reasons.push(`FAQ ${clip(f.question)}: answer is ${n} words; the limit is ${READ.faqAnswerWords}`);
    longSentences(f.answer, `FAQ ${clip(f.question)}`);
  }
  return { gate: 'G10', passed: reasons.length === 0, critical: true, score: null, reasons };
}

/* ── G8 / G9 from the judge ──────────────────────────────────────────────── */

export function judgeGates(judge: JudgeVerdict): GateResult[] {
  return [
    { gate: 'G8', passed: judge.usefulness >= 4, critical: false, score: judge.usefulness,
      reasons: judge.usefulness >= 4 ? [] : [`usefulness ${judge.usefulness}/5`, ...judge.notes] },
    { gate: 'G9', passed: judge.editorial >= 4, critical: false, score: judge.editorial,
      reasons: judge.editorial >= 4 ? [] : [`editorial ${judge.editorial}/5`, ...judge.notes] },
  ];
}

/* ── G1–G7 together, and what happens next ───────────────────────────────── */

export function runCodeGates(copy: DraftCopy, ctx: GateContext): { results: GateResult[]; fixed: DraftCopy } {
  const g7 = gateG7(copy, ctx);
  const c = g7.fixed;
  const g1 = gateG1(c, ctx);
  const { groundedBy, ...g1Result } = g1;
  return {
    results: [g1Result, gateG2(c, ctx, groundedBy), gateG3(ctx), gateG4(c, ctx), gateG5(c, ctx), gateG6(c, ctx), g7.result, gateG10(c)],
    fixed: c,
  };
}

/** Gates a rewrite can fix. G2/G3/G4/G6 are data problems: rewording does not help. */
const REWRITABLE = new Set(['G1', 'G5', 'G8', 'G9', 'G10']);

export type Next =
  | { kind: 'judge' }
  | { kind: 'rewrite'; feedback: string[] }
  | { kind: 'queue'; status: 'editor_review' | 'gate_failed'; reasons: string[] };

/**
 * After the code gates (`judged` = false) or after the judge (`judged` = true).
 * Every path ends in the editor queue; the only question is whether a rewrite
 * or the judge call comes first.
 */
export function decideNext(results: GateResult[], rewriteNo: number, judged: boolean): Next {
  const failedCritical = results.filter((r) => r.critical && !r.passed);
  const failedSoft = results.filter((r) => !r.critical && !r.passed && r.gate !== 'G7');
  const reasons = [...failedCritical, ...failedSoft].flatMap((r) => r.reasons.map((x) => `${r.gate}: ${x}`));
  const canRewrite = rewriteNo < MAX_REWRITES;

  if (failedCritical.some((r) => !REWRITABLE.has(r.gate))) {
    return { kind: 'queue', status: 'gate_failed', reasons };
  }
  if (failedCritical.length) {
    return canRewrite ? { kind: 'rewrite', feedback: reasons } : { kind: 'queue', status: 'gate_failed', reasons };
  }
  if (!judged) return { kind: 'judge' };
  if (failedSoft.length && canRewrite) return { kind: 'rewrite', feedback: reasons };
  return { kind: 'queue', status: 'editor_review', reasons };
}
