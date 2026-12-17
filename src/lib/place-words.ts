/**
 * Words that frame a place rather than name it: "things to do in hanoi",
 * "dubai travel guide". The world gazetteer stage (lib/search.ts) strips them,
 * with the category lexicon, and looks the remainder up as a place name. The
 * whole query is always tried first, so "ho chi minh city" and "mexico city"
 * keep their last word. Pure, so tests can run it without a database.
 */
export const FRAME_WORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'in', 'at', 'to', 'of', 'on', 'for', 'and', 'with', 'near', 'around', 'from',
  'best', 'top', 'good', 'famous', 'popular', 'must', 'guide', 'travel', 'trip', 'tour', 'tourism',
  'tourist', 'holiday', 'holidays', 'vacation', 'visit', 'visiting', 'see', 'do', 'go', 'what',
  'where', 'when', 'how', 'is', 'are', 'city', 'town', 'info', 'about', 'weather', 'things',
]);

/** `q` is normaliseQuery() output; `phrases` are removed whole, longest first. */
export function placeRemainder(q: string, phrases: readonly string[]): string {
  let rest = ` ${q} `;
  for (const p of phrases) {
    // Repeat: adjacent copies share a space, so one pass leaves every second.
    while (rest.includes(` ${p} `)) rest = rest.split(` ${p} `).join(' ');
  }
  return rest
    .split(' ')
    .filter((w) => w && !FRAME_WORDS.has(w))
    .join(' ');
}
