import 'server-only';
import { sql } from 'drizzle-orm';
import { db } from '@/db';

/**
 * Reads for /admin/pipeline and the review section of /admin/queue. Admin
 * only: none of this is public, so it lives outside lib/queries.ts (whose job
 * is the three public rendering rules).
 */

type Row = Record<string, unknown>;
async function rows<T extends Row>(q: ReturnType<typeof sql>): Promise<T[]> {
  return (await db.execute(q)).rows as T[];
}

export const STAGE_ORDER = ['collect', 'extract', 'verify', 'write', 'gate', 'judge', 'rewrite', 'queue', 'car_collect', 'car_extract', 'car_verify', 'car_queue'] as const;

export const GATE_LABELS: Record<string, string> = {
  G1: 'Grounding', G2: 'Source reliability', G3: 'Consistency', G4: 'Licensing',
  G5: 'Uniqueness', G6: 'Completeness', G7: 'Technical', G8: 'Usefulness', G9: 'Editorial', G10: 'Readability',
};

export async function pipelineOverview() {
  const [funnel, lastRun, calls, gateFails, dead, conflicts, stopped, versions] = await Promise.all([
    rows<{ stage: string; status: string; n: number }>(sql`
      SELECT stage, status::text AS status, COUNT(*)::int AS n FROM content_jobs GROUP BY 1, 2`),
    rows<{ id: number; started_at: Date; finished_at: Date | null; status: string; max_calls: number; max_items: number; note: string | null; calls: number }>(sql`
      SELECT r.*, (SELECT COUNT(*)::int FROM llm_calls c WHERE c.run_id = r.id) AS calls
        FROM pipeline_runs r ORDER BY r.id DESC LIMIT 5`),
    rows<{ n: number; failed: number; ms: number | null; tokens_in: number | null; tokens_out: number | null }>(sql`
      SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE exit_status <> 0)::int AS failed,
             AVG(duration_ms)::int AS ms, SUM(COALESCE(input_tokens, 0) + COALESCE(cache_tokens, 0))::int AS tokens_in,
             SUM(output_tokens)::int AS tokens_out
        FROM llm_calls WHERE started_at >= date_trunc('month', NOW())`),
    rows<{ gate: string; n: number }>(sql`
      SELECT gate, COUNT(*)::int AS n FROM content_scores WHERE NOT passed GROUP BY gate ORDER BY gate`),
    rows<{ id: number; stage: string; target_id: number; name: string | null; attempts: number; last_error: string | null; updated_at: Date; status: string }>(sql`
      SELECT j.id, j.stage, j.target_id, e.name, j.attempts, j.last_error, j.updated_at, j.status::text AS status
        FROM content_jobs j LEFT JOIN entities e ON e.id = j.target_id
       WHERE j.status IN ('dead', 'failed') ORDER BY j.status, j.updated_at DESC LIMIT 50`),
    rows<{ id: number; entity_id: number; name: string; key: string; claims: { ref: string; value: string; source: string; quote?: string }[]; created_at: Date }>(sql`
      SELECT c.id, c.entity_id, e.name, c.key, c.claims, c.created_at
        FROM fact_conflicts c JOIN entities e ON e.id = c.entity_id
       WHERE c.status = 'open' ORDER BY c.created_at DESC LIMIT 50`),
    rows<{ target_id: number; name: string | null; stopped: string; suggestion: string | null; updated_at: Date }>(sql`
      SELECT DISTINCT ON (j.target_id) j.target_id, e.name, j.payload->>'stopped' AS stopped,
             (SELECT c.payload->>'wikidataSuggestion' FROM content_jobs c
               WHERE c.target_id = j.target_id AND c.stage = 'collect' ORDER BY c.id DESC LIMIT 1) AS suggestion,
             j.updated_at
        FROM content_jobs j LEFT JOIN entities e ON e.id = j.target_id
       WHERE j.stage = 'verify' AND j.payload ? 'stopped'
       ORDER BY j.target_id, j.id DESC LIMIT 50`),
    rows<{ status: string; n: number }>(sql`SELECT status, COUNT(*)::int AS n FROM page_versions GROUP BY status`),
  ]);
  return { funnel, lastRun, calls: calls[0], gateFails, dead, conflicts, stopped, versions };
}

export interface ReviewVersion {
  id: number;
  entityId: number;
  entityName: string;
  cityName: string | null;
  entityState: string;
  status: string;
  model: string;
  promptVersion: string;
  rewriteNo: number;
  outcome: string | null;
  createdAt: Date;
  judge: { usefulness?: number; editorial?: number; notes?: string[]; contradictions?: { text: string; why: string }[] } | null;
  answer: string;
  blocks: { heading: string; bodyMd: string; citedFactIds: string[] }[];
  faqs: { question: string; answer: string; citedFactIds: string[] }[];
  scores: { gate: string; passed: boolean; critical: boolean; score: number | null; reasons: string[] }[];
  current: { answer: string; blocks: { heading: string; bodyMd: string }[]; faqs: { question: string; answer: string }[] };
  wikidataSuggestion: string | null;
}

/** Owner review mode (roadmap §23): every one of the first 200 generated pages is read by a person. */
export const FULL_REVIEW_PAGES = 200;

export async function reviewProgress() {
  const [r] = await rows<{ reviewed: number; approved: number; rejected: number; waiting: number; failed: number }>(sql`
    SELECT COUNT(*) FILTER (WHERE status IN ('approved', 'rejected') AND reviewed_at IS NOT NULL)::int AS reviewed,
           COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
           COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected,
           COUNT(*) FILTER (WHERE status = 'editor_review')::int AS waiting,
           COUNT(*) FILTER (WHERE status = 'gate_failed')::int AS failed
      FROM page_versions`);
  return { ...(r ?? { reviewed: 0, approved: 0, rejected: 0, waiting: 0, failed: 0 }), of: FULL_REVIEW_PAGES };
}

/** Cities that have a version waiting, for the queue's city filter (only one country's when one is chosen). */
export async function reviewCities(countrySlug?: string) {
  return rows<{ slug: string; name: string; n: number }>(sql`
    SELECT c.slug, c.name, COUNT(*)::int AS n
      FROM page_versions v JOIN entities e ON e.id = v.entity_id JOIN cities c ON c.id = e.city_id
      JOIN states s ON s.id = c.state_id JOIN countries co ON co.id = s.country_id
     WHERE v.status IN ('editor_review', 'gate_failed')
       AND (${countrySlug ?? null}::text IS NULL OR co.slug = ${countrySlug ?? null})
     GROUP BY c.slug, c.name ORDER BY c.name`);
}

/** Countries with a version waiting or a target city (Phase 4 wave 1), for the queue's country filter. */
export async function reviewCountries() {
  return rows<{ slug: string; name: string; n: number }>(sql`
    SELECT co.slug, co.name, COUNT(v.id)::int AS n
      FROM countries co
      JOIN states s ON s.country_id = co.id
      JOIN cities c ON c.state_id = s.id
      JOIN entities e ON e.city_id = c.id
      LEFT JOIN page_versions v ON v.entity_id = e.id AND v.status IN ('editor_review', 'gate_failed')
     WHERE e.state <> 'archived'
     GROUP BY co.slug, co.name
     ORDER BY (co.slug = 'india') DESC, co.name`);
}

/** Generated versions waiting on a person, OLDEST first (the order they should be read in), with what the page says now. */
export async function versionsForReview(
  limit = 20, opts: { citySlug?: string; countrySlug?: string; status?: 'editor_review' | 'gate_failed' } = {},
): Promise<ReviewVersion[]> {
  const statuses = opts.status ? [opts.status] : ['editor_review', 'gate_failed'];
  const vs = await rows<{
    city_name: string | null;
    id: number; entity_id: number; name: string; state: string; status: string; model: string; prompt_version: string;
    rewrite_no: number; outcome: string | null; created_at: Date; judge: ReviewVersion['judge']; answer: string | null;
    blocks: ReviewVersion['blocks']; faqs: ReviewVersion['faqs']; current_answer: string | null; suggestion: string | null;
  }>(sql`
    SELECT v.id, v.entity_id, e.name,
           c.name || CASE WHEN co.slug IS NOT NULL AND co.slug <> 'india' THEN ', ' || co.name ELSE '' END AS city_name,
           e.state::text AS state, v.status, v.model, v.prompt_version, v.rewrite_no, v.outcome,
           v.created_at, v.judge, v.answer, v.blocks, v.faqs, e.answer AS current_answer,
           (SELECT c.payload->>'wikidataSuggestion' FROM content_jobs c
             WHERE c.target_id = v.entity_id AND c.stage = 'collect' ORDER BY c.id DESC LIMIT 1) AS suggestion
      FROM page_versions v JOIN entities e ON e.id = v.entity_id LEFT JOIN cities c ON c.id = e.city_id
      LEFT JOIN states s ON s.id = c.state_id LEFT JOIN countries co ON co.id = s.country_id
     WHERE v.status IN (${sql.join(statuses.map((s) => sql`${s}`), sql`, `)})
       AND (${opts.citySlug ?? null}::text IS NULL OR c.slug = ${opts.citySlug ?? null})
       AND (${opts.countrySlug ?? null}::text IS NULL OR co.slug = ${opts.countrySlug ?? null})
     ORDER BY v.created_at, v.id LIMIT ${limit}`);
  if (!vs.length) return [];
  const ids = vs.map((v) => v.id);
  const entityIds = [...new Set(vs.map((v) => v.entity_id))];
  const [scores, blocks, faqs] = await Promise.all([
    rows<{ page_version_id: number; gate: string; passed: boolean; critical: boolean; score: number | null; reasons: string[] }>(sql`
      SELECT page_version_id, gate, passed, critical, score, reasons FROM content_scores
       WHERE page_version_id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) ORDER BY gate`),
    rows<{ entity_id: number; heading: string; body_md: string }>(sql`
      SELECT entity_id, heading, body_md FROM content_blocks
       WHERE entity_id IN (${sql.join(entityIds.map((i) => sql`${i}`), sql`, `)}) ORDER BY sort_weight, id`),
    rows<{ entity_id: number; question: string; answer: string }>(sql`
      SELECT entity_id, question, answer FROM faqs
       WHERE entity_id IN (${sql.join(entityIds.map((i) => sql`${i}`), sql`, `)}) ORDER BY sort_weight, id`),
  ]);
  return vs.map((v) => ({
    id: v.id,
    entityId: v.entity_id,
    entityName: v.name,
    cityName: v.city_name,
    entityState: v.state,
    status: v.status,
    model: v.model,
    promptVersion: v.prompt_version,
    rewriteNo: v.rewrite_no,
    outcome: v.outcome,
    createdAt: v.created_at,
    judge: v.judge,
    answer: v.answer ?? '',
    blocks: v.blocks,
    faqs: v.faqs,
    scores: scores.filter((s) => s.page_version_id === v.id),
    current: {
      answer: v.current_answer ?? '',
      blocks: blocks.filter((b) => b.entity_id === v.entity_id).map((b) => ({ heading: b.heading, bodyMd: b.body_md })),
      faqs: faqs.filter((f) => f.entity_id === v.entity_id).map((f) => ({ question: f.question, answer: f.answer })),
    },
    wikidataSuggestion: v.suggestion,
  }));
}
