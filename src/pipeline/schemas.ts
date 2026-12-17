/**
 * Strict schemas for everything a model returns. A reply that does not parse
 * is a failed attempt (retried with backoff, then dead), never "best effort".
 */
import { z } from 'zod';

const ref = z.string().regex(/^[fc]\d+$/, 'fact refs look like f12 or c40');

export const ExtractReply = z.object({
  entities: z.array(z.object({
    entity_id: z.number().int().positive(),
    facts: z.array(z.object({
      doc_id: z.number().int().positive(),
      type: z.string().min(1).max(32),
      key: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
      value: z.string().min(1).max(200),
      quote: z.string().min(8).max(600),
    })).max(40),
  })).min(1),
});
export type ExtractReply = z.infer<typeof ExtractReply>;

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
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < body.length; i++) {
    const ch = body[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return JSON.parse(body.slice(start, i + 1));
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
