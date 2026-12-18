import 'server-only';
import { db } from '@/db';
import { askLog } from '@/db/schema';
import { getPublishedCars, getPublishedCorpus, nearestCovered } from '@/lib/queries';
import { answerCarQuestion } from '@/lib/cars-ask';
import { lookupUncoveredPlace } from '@/lib/search';
import { normaliseQuery } from '@/lib/format';
import { answerQuestion, type AskAnswer, type UncoveredPlace } from './answer';
import { parseAsk, type AskContext } from './intent';

/* ===========================================================================
   Ask FactTrail on the server: corpus (cached), the world-gazetteer check for
   places FactTrail does not cover, the answer, and the log row. No model call.
   =========================================================================== */

export type AskSource = 'page' | 'panel' | 'mcp';

/** "e:12" / "c:3" -> the page the panel was opened on. */
export function parseCtx(raw: string | null | undefined): AskContext | undefined {
  const m = (raw ?? '').match(/^([ec]):(\d{1,9})$/);
  if (!m) return undefined;
  return m[1] === 'e' ? { entityId: Number(m[2]) } : { cityId: Number(m[2]) };
}

export async function runAsk(question: string, opts: { ctx?: AskContext; source: AskSource; smoke: boolean }): Promise<AskAnswer> {
  const started = performance.now();
  const q = question.trim().slice(0, 300);
  const now = new Date();
  // Phase 6: a car question is answered from published car facts only. With
  // no published model this returns null and the travel path runs as before.
  const carAnswer = answerCarQuestion(await getPublishedCars(), q, now);
  if (carAnswer) {
    if (!opts.smoke && q) logAsk({ question: q, kind: 'cars', intent: carAnswer.intent, factIds: carAnswer.factIds, coverage: carAnswer.coverage, latencyMs: Math.round(performance.now() - started), source: opts.source });
    return carAnswer;
  }
  const corpus = await getPublishedCorpus();
  const intent = parseAsk(q, corpus, { now, ctx: opts.ctx });

  let uncovered: UncoveredPlace | null = null;
  const hasPlace = intent.entityIds.length || intent.cityIds.length || intent.regionSlugs.length;
  if (!hasPlace && intent.rest && intent.kind !== 'unsupported') {
    const hit = await lookupUncoveredPlace(intent.rest);
    if (hit) {
      const near = await nearestCovered(hit.lat, hit.lon, 2);
      uncovered = {
        name: hit.name,
        href: hit.href,
        nearest: near
          .map((n) => {
            const c = corpus.cities.find((x) => x.id === n.id);
            return c ? { name: c.name, href: c.path, km: Math.round(n.distanceM / 1000) } : null;
          })
          .filter((x): x is NonNullable<typeof x> => !!x),
      };
    }
  }

  const answer = answerQuestion(corpus, q, { now, ctx: opts.ctx, uncovered, intent });
  const latencyMs = Math.round(performance.now() - started);
  if (!opts.smoke && q) logAsk({ question: q, kind: uncovered ? 'uncovered' : intent.kind, intent, factIds: answer.factIds, coverage: answer.coverage, latencyMs, source: opts.source });
  return answer;
}

/** Fire-and-forget: an answer never waits on its own telemetry. No personal data. */
export function logAsk(row: {
  question: string; kind: string; intent: object; factIds: number[]; coverage: boolean; latencyMs: number; source: AskSource;
}): void {
  void db
    .insert(askLog)
    .values({
      question: row.question.slice(0, 300),
      qNorm: normaliseQuery(row.question).slice(0, 300),
      kind: row.kind.slice(0, 24),
      intent: { ...row.intent } as Record<string, unknown>,
      factIds: row.factIds.slice(0, 200),
      coverage: row.coverage,
      latencyMs: row.latencyMs,
      source: row.source,
    })
    .catch((err: unknown) => console.warn('[ask] log failed:', err instanceof Error ? err.message : err));
}
