import { paragraphsOf, sentencesOf } from '@/pipeline/text';

/** STYLE.md: a paragraph is at most 50 words. */
const MAX_WORDS = 50;
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/**
 * Older copy (written before the 2026-12-17 style rule) is often one long
 * paragraph. For display only, split such a paragraph between sentences into
 * pieces of 50 words or fewer where the sentences allow it. The words and
 * their order never change, only where the breaks fall.
 */
function shortParagraphs(text: string): string[] {
  if (words(text) <= MAX_WORDS) return [text];
  const out: string[] = [];
  let cur = '';
  for (const s of sentencesOf(text)) {
    const next = cur ? `${cur} ${s}` : s;
    if (cur && words(next) > MAX_WORDS) {
      out.push(cur);
      cur = s;
    } else {
      cur = next;
    }
  }
  if (cur) out.push(cur);
  // Never drop text: if the sentence split lost anything, show the original.
  return words(out.join(' ')) === words(text) ? out : [text];
}

/**
 * A copy block's body: short paragraphs (blank line between) and "- " lists.
 * A long paragraph is shown as short ones, split between sentences.
 */
export function ProseBody({ body, className = '' }: { body: string; className?: string }) {
  const parts = paragraphsOf(body).flatMap((p) =>
    p.kind === 'list' ? [p] : shortParagraphs(p.lines[0] ?? '').map((line) => ({ kind: 'p' as const, lines: [line] })),
  );
  return (
    <div className={`wg-prose ${className}`}>
      {parts.map((p, i) =>
        p.kind === 'list' ? (
          <ul key={i} className={`${i ? 'mt-4' : ''} list-disc space-y-2 pl-5 marker:text-accent-700`}>
            {p.lines.map((l, j) => <li key={j}>{l}</li>)}
          </ul>
        ) : (
          <p key={i} className={i ? 'mt-4' : undefined}>{p.lines[0]}</p>
        ),
      )}
    </div>
  );
}
