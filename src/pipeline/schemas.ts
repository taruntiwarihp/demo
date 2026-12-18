/**
 * Strict schemas for everything a model returns. A reply that does not parse
 * is a failed attempt (retried with backoff, then dead), never "best effort".
 */
import { z } from 'zod';

const ref = z.string().regex(/^[fc]\d+$/, 'fact refs look like f12 or c40');

export const ExtractFact = z.object({
  doc_id: z.number().int().positive(),
  type: z.string().min(1).max(32),
  key: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
  value: z.string().min(1).max(200),
  quote: z.string().min(8).max(600),
});

export const ExtractReply = z.object({
  entities: z.array(z.object({
    entity_id: z.number().int().positive(),
    facts: z.array(ExtractFact).max(40),
  })).min(1),
});
export type ExtractReply = z.infer<typeof ExtractReply>;

/** The envelope is strict; single facts are checked one by one (below). */
const ExtractEnvelope = z.object({
  entities: z.array(z.object({
    entity_id: z.number().int().positive(),
    facts: z.array(z.unknown()),
  })).min(1),
});

/**
 * Extract replies are checked fact by fact: a batched call carries 30–45
 * claims for three entries, and one claim with a missing key or a 4-character
 * quote must not throw the other forty away (seen in the first wave 0 run,
 * 2026-12-18: 3 of 42 facts were malformed and the whole call was lost).
 * A malformed fact is dropped and counted; every kept fact still goes
 * through the code verifier (quote in the document, numbers in the quote).
 */
export function parseExtractReply(text: string): { reply: ExtractReply; dropped: number } {
  const env = ExtractEnvelope.safeParse(extractJson(text));
  if (!env.success) {
    const first = env.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`reply failed the schema: ${first}`);
  }
  let dropped = 0;
  const entities = env.data.entities.map((e) => {
    const facts: z.infer<typeof ExtractFact>[] = [];
    for (const f of e.facts) {
      const r = ExtractFact.safeParse(f);
      if (r.success && facts.length < 40) facts.push(r.data);
      else dropped++;
    }
    return { entity_id: e.entity_id, facts };
  });
  return { reply: { entities }, dropped };
}

/* ── cars (Phase 6) ── */

export const CarSpec = z.object({
  doc_id: z.number().int().positive(),
  variant: z.string().max(160).default(''),
  type: z.string().min(1).max(32),
  key: z.string().max(64).optional(),
  value: z.string().min(1).max(200),
  qualifier: z.string().max(64).optional().default(''),
  quote: z.string().min(8).max(600),
});
export type CarSpec = z.infer<typeof CarSpec>;
export interface CarExtractReply { models: { model_id: number; specs: CarSpec[] }[] }

const CarEnvelope = z.object({
  models: z.array(z.object({ model_id: z.number().int().positive(), specs: z.array(z.unknown()) })).min(1),
});

/** Like parseExtractReply: the envelope is strict, specs are checked one by one. */
export function parseCarExtractReply(text: string): { reply: CarExtractReply; dropped: number } {
  const env = CarEnvelope.safeParse(extractJson(text));
  if (!env.success) {
    const first = env.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`reply failed the schema: ${first}`);
  }
  let dropped = 0;
  const models = env.data.models.map((m) => {
    const specs: CarSpec[] = [];
    for (const s of m.specs) {
      const r = CarSpec.safeParse(s);
      if (r.success && specs.length < 40) specs.push(r.data);
      else dropped++;
    }
    return { model_id: m.model_id, specs };
  });
  return { reply: { models }, dropped };
}

export const WriteReply = z.object({
  entities: z.array(z.object({
    entity_id: z.number().int().positive(),
    answer: z.string().min(1).max(800),
    blocks: z.array(z.object({
      heading: z.string().min(1).max(120),
      body_md: z.string().min(1).max(3000),
      cited_fact_ids: z.array(ref).max(30),
    })).min(1).max(6),
    faqs: z.array(z.object({
      question: z.string().min(1).max(200),
      answer: z.string().min(1).max(800),
      cited_fact_ids: z.array(ref).max(20),
    })).max(6),
  })).min(1),
});
export type WriteReply = z.infer<typeof WriteReply>;

export const JudgeReply = z.object({
  entities: z.array(z.object({
    entity_id: z.number().int().positive(),
    usefulness: z.number().int().min(1).max(5),
    editorial: z.number().int().min(1).max(5),
    contradictions: z.array(z.object({
      text: z.string().max(400),
      fact_ref: ref.optional(),
      why: z.string().max(400),
    })).max(20),
    notes: z.array(z.string().max(400)).max(10),
  })).min(1),
});
export type JudgeReply = z.infer<typeof JudgeReply>;

/**
 * Models wrap JSON in prose or a ```json fence now and then. Take the first
 * balanced top-level object and parse only that.
 */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1]! : text;
  const start = body.indexOf('{');
  if (start < 0) throw new Error('no JSON object in the reply');
  const open: string[] = [];
  let inStr = false;
  let esc = false;
  for (let i = start; i < body.length; i++) {
    const ch = body[i]!;
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{' || ch === '[') open.push(ch);
    else if (ch === '}' || ch === ']') {
      open.pop();
      if (open.length === 0) return JSON.parse(body.slice(start, i + 1));
    }
  }
  // Seen in the first real run: the model left off the last closing brace.
  // Close what is still open, but only when the text stops cleanly after a
  // complete value; the zod schema still checks every field afterwards.
  const tail = body.slice(start).trimEnd();
  if (!inStr && open.length > 0 && open.length <= 3 && /[}\]"\d]$|true$|false$|null$/.test(tail)) {
    const closers = open.reverse().map((c) => (c === '{' ? '}' : ']')).join('');
    try {
      return JSON.parse(tail + closers);
    } catch {
      /* fall through to the error below */
    }
  }
  throw new Error('unterminated JSON object in the reply');
}

export function parseReply<T>(schema: z.ZodType<T>, text: string): T {
  const r = schema.safeParse(extractJson(text));
  if (!r.success) {
    const first = r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`reply failed the schema: ${first}`);
  }
  return r.data;
}
