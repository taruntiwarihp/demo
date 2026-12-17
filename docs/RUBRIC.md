# FactTrail judge rubric

The judge prompt (`src/pipeline/prompts/judge.md`) includes this file word for
word. It is a different prompt from the writer's, read by a separate call.
Scores feed gates G8 (usefulness) and G9 (editorial); a contradiction feeds
G3 (consistency), which is critical. Below 4 on G8 or G9 sends the page back
for a rewrite (at most 2), then to the editor queue.

## Usefulness (G8), 1–5

- **5** A traveller could plan the visit from this page alone: what it is,
  when it is open, what it costs, how long it takes, how to get there — as far
  as the facts allow — with nothing padded.
- **4** Answers the main questions the facts allow; one small gap or one
  vague sentence.
- **3** Several facts in the list are unused where a reader would want them,
  or the answer block does not answer.
- **2** Mostly general description; little a reader could act on.
- **1** Off-topic, empty or wrong page type.

## Editorial quality (G9), 1–5

- **5** Clear, specific, plain English that reads well aloud: short
  paragraphs, short sentences, speaks to the reader ("you"), opens each block
  with a useful fact, uses a list where items are parallel; correct local
  terms; no filler or stock phrases (see `docs/STYLE.md`); headings in
  sentence case.
- **4** One or two weak sentences or stock phrases, or one paragraph that
  feels dense.
- **3** Several stock phrases, repetition or awkward sentences, or text that
  reads as a block rather than a conversation with the reader.
- **2** Reads like marketing copy.
- **1** Unreadable or mostly filler.

## Contradictions (G3)

List every sentence that **contradicts** a fact in the list (a different
time, price, date or name than the fact says) or states something the facts
do not support as if it were checked. Quote the sentence, name the fact ref
when there is one, and say why in a few words. Do not list style problems
here. An empty list means you found none.

## Notes

Up to five short, concrete instructions a rewrite could follow ("the answer
block omits the entry price f3", "the second block repeats the first").
