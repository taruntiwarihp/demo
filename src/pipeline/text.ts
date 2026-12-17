/**
 * Text helpers for the content pipeline. No imports: this file runs inside
 * Next (admin diff), under vitest, and under `node --experimental-strip-types`
 * in the night runner.
 */

/** Lower-case, unify quotes/dashes, collapse whitespace. */
export function normalise(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Comparable form of a fact value: normalised, punctuation dropped. */
export function normaliseValue(s: string): string {
  return normalise(s).replace(/[^\p{L}\p{N}:.₹ ]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Words for n-gram work: letters and digits only. */
export function words(s: string): string[] {
  return normalise(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export function ngrams(tokens: string[], n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i + n <= tokens.length; i++) out.push(tokens.slice(i, i + n).join(' '));
  return out;
}

/**
 * Share of the prose's word n-grams that also occur in the research text,
 * plus the longest run of consecutive copied words. Gate G4 uses both: a low
 * share can still hide one copied sentence.
 */
export function overlap(prose: string, research: string, n = 6): { share: number; longestRun: number } {
  const p = words(prose);
  const r = words(research);
  if (p.length < n || r.length < n) return { share: 0, longestRun: 0 };
  const bag = new Set(ngrams(r, n));
  const grams = ngrams(p, n);
  let hit = 0;
  let run = 0;
  let longest = 0;
  for (const g of grams) {
    if (bag.has(g)) {
      hit++;
      run = run === 0 ? n : run + 1;
      longest = Math.max(longest, run);
    } else {
      run = 0;
    }
  }
  return { share: hit / grams.length, longestRun: longest };
}

/** Character-trigram Jaccard similarity (what pg_trgm's similarity() approximates). */
export function trigramSimilarity(a: string, b: string): number {
  const tri = (s: string) => {
    const set = new Set<string>();
    for (const w of words(s)) {
      const padded = `  ${w} `;
      for (let i = 0; i + 3 <= padded.length; i++) set.add(padded.slice(i, i + 3));
    }
    return set;
  };
  const A = tri(a);
  const B = tri(b);
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

/** Every number in a string, commas removed: "₹1,200" -> "1200", "8:00" -> "8", "00". */
export function numbersIn(s: string): string[] {
  return (s.replace(/(\d),(?=\d{3}\b)/g, '$1').match(/\d+(?:\.\d+)?/g) ?? []).map((n) =>
    n.includes('.') ? String(Number(n)) : String(Number(n)),
  );
}

/** Times written as 5:30 pm / 17:30 / 5 pm become minutes after midnight. */
export function timesIn(s: string): number[] {
  const out: number[] = [];
  const re = /\b(\d{1,2})(?::|\.)?(\d{2})?\s*(am|pm|a\.m\.|p\.m\.)?/gi;
  for (const m of normalise(s).matchAll(re)) {
    const h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    const ap = m[3]?.replace(/\./g, '');
    if (!m[2] && !ap) continue; // a bare number is not a time
    if (h > 24 || min > 59) continue;
    let hh = h;
    if (ap === 'pm' && h < 12) hh += 12;
    if (ap === 'am' && h === 12) hh = 0;
    out.push(hh * 60 + min);
  }
  return out;
}

/** Two values say the same thing: same normalised text, or the same numbers/times. */
export function sameClaim(a: string, b: string): boolean {
  const na = normaliseValue(a);
  const nb = normaliseValue(b);
  if (na === nb) return true;
  const ta = timesIn(a).sort((x, y) => x - y).join(',');
  const tb = timesIn(b).sort((x, y) => x - y).join(',');
  if (ta && ta === tb) return true;
  const ka = numbersIn(a).sort().join(',');
  const kb = numbersIn(b).sort().join(',');
  if (ka && ka === kb) return true;
  if (!ka && !kb) return na.includes(nb) || nb.includes(na);
  return false;
}

/** Does `quote` occur in `doc`? Whitespace, case and quote marks are ignored. */
export function quoteFound(quote: string, doc: string): boolean {
  const q = normalise(quote).replace(/["']/g, '');
  if (q.length < 8) return false;
  return normalise(doc).replace(/["']/g, '').includes(q);
}

export type DiffPart = { op: 'same' | 'add' | 'del'; text: string };

/**
 * Word-level diff (LCS) for the review screen. Inputs are a few hundred words,
 * so the O(n·m) table is fine; past 4,000 words it falls back to del+add.
 */
export function wordDiff(before: string, after: string): DiffPart[] {
  const a = before.split(/(\s+)/).filter((x) => x.length);
  const b = after.split(/(\s+)/).filter((x) => x.length);
  if (a.length * b.length > 16_000_000) {
    return [
      ...(before ? [{ op: 'del' as const, text: before }] : []),
      ...(after ? [{ op: 'add' as const, text: after }] : []),
    ];
  }
  const n = a.length;
  const m = b.length;
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const out: DiffPart[] = [];
  const push = (op: DiffPart['op'], text: string) => {
    const last = out[out.length - 1];
    if (last && last.op === op) last.text += text;
    else out.push({ op, text });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { push('same', a[i]!); i++; j++; }
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) { push('del', a[i]!); i++; }
    else { push('add', b[j]!); j++; }
  }
  while (i < n) push('del', a[i++]!);
  while (j < m) push('add', b[j++]!);
  return out;
}

/** Stable short hash for idempotency keys (FNV-1a 64, hex). No crypto import needed. */
export function hashOf(value: unknown): string {
  const s = typeof value === 'string' ? value : stableJson(value);
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, '0');
}

export function stableJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`).join(',')}}`;
}

export function wordCount(s: string): number {
  return words(s).length;
}

/** A block body split into paragraphs (blank line between). A run of "- " lines is one list. */
export function paragraphsOf(body: string): { kind: 'p' | 'list'; lines: string[] }[] {
  return body
    .split(/\n[ \t]*\n/)
    .map((chunk) => chunk.split('\n').map((l) => l.trim()).filter(Boolean))
    .filter((lines) => lines.length > 0)
    .map((lines) => lines.every((l) => /^[-*•]\s+/.test(l))
      ? { kind: 'list' as const, lines: lines.map((l) => l.replace(/^[-*•]\s+/, '')) }
      : { kind: 'p' as const, lines: [lines.join(' ')] });
}

const ABBREV = new Set(['st', 'dr', 'mr', 'mrs', 'ms', 'no', 'rs', 'approx', 'e.g', 'i.e', 'vs', 'mt', 'ft']);

/** Sentences, split after . ! ? before a capital or digit; "St." and "a.m. to" do not split. */
export function sentencesOf(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  const re = /[.!?]+["”’)]*\s+(?=["“‘(]?[\p{Lu}\p{N}])/gu;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const before = text.slice(start, m.index).split(/\s+/).pop()!.toLowerCase().replace(/^[("“‘]+/, '');
    if (ABBREV.has(before)) continue;
    out.push(text.slice(start, m.index + m[0].trimEnd().length).trim());
    start = m.index + m[0].length;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

/** Great-circle distance in km. */
export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
