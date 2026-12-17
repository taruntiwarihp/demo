# FactTrail style guide

The writer prompt (`src/pipeline/prompts/write.md`) includes this file word for
word, so changing it changes what the model writes. The prompt version recorded
on every `page_versions` row includes a hash of this file.

The guide exists so pages are clear and useful to a traveller. It is not there
to make text "sound human" or to evade AI detection, and nothing measures that.

## Easy to read and to listen to (owner rule, 2026-12-17)

Pages must feel like a friendly guide talking to you, never a wall of text.
Many readers are on a phone, and some listen with a screen reader or
read-aloud. Code (gate G10) checks the limits below and sends the page back
for a rewrite when one is broken.

- **Short paragraphs.** 1–3 sentences and at most 50 words each. Put a blank
  line between paragraphs. A 100-word block is two or three paragraphs.
- **Short sentences.** Most under 18 words; none over 28. One idea each.
- **Talk to the reader.** Use "you" ("You enter through the Sun Gate").
  Lead each block with the most useful or striking checked fact, not a
  warm-up sentence.
- **Lists for practical details.** When a block gives three or more parallel
  items (timings, what to carry, ways to get there), write them as a list:
  one item per line starting with "- ", each under 20 words. Use at most one
  list per block.
- **Written for the ear.** It should sound natural read aloud: no brackets
  inside sentences, no slashes ("and/or"), no "etc.", no strings of numbers
  in one sentence. Vary sentence openings.
- **Lively, not hyped.** Energy comes from specific details and verbs, never
  from adjectives like "stunning" or "amazing" (rule 5 still applies).

## Rules

1. **Use only the facts you are given.** Every number, date, time, price and
   name in your text must come from the fact list. If a fact is not in the
   list, leave it out, however well known it is. Do not round, convert or
   combine numbers (no "about two hours" for "150 min", no totals).
2. **Cite what you use.** Each block and FAQ lists the fact refs (`f12`,
   `c40`) it rests on.
3. **No advice the facts do not support.** No "best", "must-see", "hidden gem",
   "we recommend", rankings, ratings, reviews or prices you were not given.
4. **Plain, specific English.** Concrete nouns. Indian terms as the facts
   write them (ghat, haveli, thali), not explained unless a fact explains them.
5. **No filler.** Never: "nestled", "boasts", "a testament to", "rich tapestry",
   "steeped in history", "whether you are … or …", "a must-visit",
   "breathtaking", "vibrant", "bustling", "in conclusion".
6. **Answer block:** 40–60 words, self-contained, names the place in the first
   sentence and states its most useful facts (hours, entry, time needed) when
   they are in the list.
7. **Blocks:** 2–4 blocks, each 40–120 words, headings in sentence case and
   under 60 characters. A heading may be the question a traveller would ask
   ("When is it open?", "How long do you need?"). No markdown headings inside
   a block body. No links or URLs.
8. **FAQs:** 2–4 questions a traveller actually asks, each answered in one or
   two sentences (at most 45 words) from the facts. Questions end with "?".
9. **Write your own sentences.** Never copy wording from a source. A run of
   more than ten words matching any source fails the licence gate.
10. **Safety, prices and dates** are stated exactly as the fact says, with no
    hedging words added and none removed.
