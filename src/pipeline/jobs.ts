/**
 * The job table: idempotent enqueue, claim, finish, fail with backoff, and
 * the per-run budget. Plain SQL over a `Q` function so it runs on a pg Pool,
 * a single client inside a test transaction, or anything else.
 */
import { hashOf } from './text.ts';

export type Q = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export const STAGES = [
  'collect', 'extract', 'verify', 'write', 'gate', 'judge', 'rewrite', 'queue',
  // Phase 6 cars (target_type 'car_model'): official page -> spec claims -> code checks -> /admin/cars.
  'car_collect', 'car_extract', 'car_verify', 'car_queue',
] as const;
export type Stage = (typeof STAGES)[number];
export const LLM_STAGES = new Set<Stage>(['extract', 'write', 'judge', 'rewrite', 'car_extract']);
export const CAR_STAGES = new Set<Stage>(['car_collect', 'car_extract', 'car_verify', 'car_queue']);
export const isCarStage = (s: string) => CAR_STAGES.has(s as Stage);
export type RequestPurpose = 'extract' | 'write' | 'judge' | 'car_extract';
export const MAX_ATTEMPTS = 3;

export function idempotencyKey(targetType: string, targetId: number, stage: Stage, inputHash: string): string {
  return `${targetType}:${targetId}:${stage}:${inputHash}`;
}

export interface JobRow {
  id: number;
  target_type: string;
  target_id: number;
  stage: Stage;
  status: string;
  attempts: number;
  input_hash: string;
  payload: Record<string, unknown>;
  request_id: string | null;
}

/** Insert a job unless one with the same key exists. Returns the job id and whether it was new. */
export async function enqueue(
  q: Q,
  job: { targetType?: string; targetId: number; stage: Stage; input: unknown; payload?: Record<string, unknown>; runId?: number | null },
): Promise<{ id: number; created: boolean }> {
  const targetType = job.targetType ?? 'entity';
  const inputHash = hashOf(job.input);
  const key = idempotencyKey(targetType, job.targetId, job.stage, inputHash);
  const ins = await q<{ id: number }>(
    `INSERT INTO content_jobs (target_type, target_id, stage, idempotency_key, input_hash, payload, run_id)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
     ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
    [targetType, job.targetId, job.stage, key, inputHash, JSON.stringify(job.payload ?? {}), job.runId ?? null],
  );
  if (ins[0]) return { id: ins[0].id, created: true };
  const [row] = await q<{ id: number }>('SELECT id FROM content_jobs WHERE idempotency_key = $1', [key]);
  return { id: row!.id, created: false };
}

export async function dueJobs(q: Q, stages: readonly Stage[], limit: number): Promise<JobRow[]> {
  return q<JobRow>(
    `SELECT id, target_type, target_id, stage, status, attempts, input_hash, payload, request_id
       FROM content_jobs
      WHERE status IN ('queued', 'failed') AND next_run_at <= NOW() AND stage = ANY($1::text[])
      ORDER BY next_run_at, id LIMIT $2`,
    [stages as unknown as string[], limit],
  );
}

export async function finishJob(q: Q, id: number, payload?: Record<string, unknown>): Promise<void> {
  await q(
    `UPDATE content_jobs SET status = 'done', request_id = NULL, last_error = NULL,
            payload = payload || $2::jsonb, updated_at = NOW() WHERE id = $1`,
    [id, JSON.stringify(payload ?? {})],
  );
}

/** Exponential backoff (10, 20, 40 min); the third failure makes the job dead. */
export async function failJob(q: Q, id: number, error: string): Promise<'failed' | 'dead'> {
  const [row] = await q<{ status: 'failed' | 'dead' }>(
    `UPDATE content_jobs
        SET attempts = attempts + 1,
            status = CASE WHEN attempts + 1 >= $3 THEN 'dead'::job_status ELSE 'failed'::job_status END,
            next_run_at = NOW() + (INTERVAL '10 minutes' * POWER(2, attempts)),
            last_error = $2, request_id = NULL, updated_at = NOW()
      WHERE id = $1 RETURNING status`,
    [id, error.slice(0, 2000), MAX_ATTEMPTS],
  );
  return row?.status ?? 'failed';
}

export async function markWaiting(q: Q, ids: number[], requestId: string, runId: number | null): Promise<void> {
  await q(
    `UPDATE content_jobs SET status = 'waiting_llm', request_id = $2, run_id = COALESCE($3, run_id), updated_at = NOW()
      WHERE id = ANY($1::int[])`,
    [ids, requestId, runId],
  );
}

/** A request that never got an answer (the run stopped) goes back in the queue. */
export async function releaseWaiting(q: Q, keepRequestIds: string[] = []): Promise<number> {
  const rows = await q(
    `UPDATE content_jobs SET status = 'queued', request_id = NULL, updated_at = NOW()
      WHERE status = 'waiting_llm' AND NOT (request_id = ANY($1::text[])) RETURNING id`,
    [keepRequestIds],
  );
  return rows.length;
}

/* ── budget ──────────────────────────────────────────────────────────────── */

export interface Budget { maxCalls: number; callsUsed: number; pending: number }

/**
 * Group due model jobs into requests of `batch` items, stopping at the call
 * cap. `capped` is true when work was left behind because of the cap — the
 * run then ends as stopped_cap rather than done.
 */
export type BatchSizes = number | Partial<Record<RequestPurpose, number>>;

/** Items per model call for a purpose. One cold CLI call costs ~30k tokens before any work,
 *  so batching several entries into one call is the main saving. */
export function batchFor(batch: BatchSizes, purpose: RequestPurpose): number {
  const n = typeof batch === 'number' ? batch : batch[purpose] ?? 2;
  return Math.max(1, Math.floor(n));
}

export function planRequests<T extends { id: number; stage: Stage }>(
  jobs: T[], budget: Budget, batch: BatchSizes,
): { requests: { purpose: RequestPurpose; jobs: T[] }[]; capped: boolean } {
  let left = Math.max(0, budget.maxCalls - budget.callsUsed - budget.pending);
  const groups = new Map<string, T[]>();
  for (const j of jobs) {
    const purpose = j.stage === 'rewrite' ? 'write' : j.stage;
    // A rewrite and a first draft share a prompt but not a batch: the rewrite carries feedback.
    const k = `${purpose}:${j.stage}`;
    groups.set(k, [...(groups.get(k) ?? []), j]);
  }
  const requests: { purpose: RequestPurpose; jobs: T[] }[] = [];
  let capped = false;
  for (const [k, list] of groups) {
    const purpose = k.split(':')[0] as RequestPurpose;
    const size = batchFor(batch, purpose);
    for (let i = 0; i < list.length; i += size) {
      if (left <= 0) { capped = true; break; }
      requests.push({ purpose, jobs: list.slice(i, i + size) });
      left--;
    }
  }
  return { requests, capped };
}
