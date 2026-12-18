/**
 * Night runner (roadmap Phase 3). Runs inside the app image with
 * `node --experimental-strip-types`; the Claude CLI lives on the host, so the
 * two talk through files in PIPELINE_WORK:
 *
 *   req/<id>.json   written here: one model request (system prompt + input)
 *   res/<id>.json   written by scripts/pipeline-call.sh after one `claude -p`
 *   done/           both files move here once the reply is stored
 *
 * Commands:
 *   start-run --max-calls N --max-items M [--entities 1,18] [--cycle tag]
 *   step --run R        ingest replies, run code stages, write new requests
 *   finish-run --run R --status done|stopped_cap|stopped_kill|stopped_usage|failed [--note "..."]
 *   status
 *
 * Every model call is logged twice: logs/pipeline-cli.jsonl on the host and
 * llm_calls here (copied from the reply file's metadata).
 */
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { dueJobs, enqueue, failJob, finishJob, isCarStage, LLM_STAGES, markWaiting, planRequests, releaseWaiting, type JobRow, type Q, type Stage } from './jobs.ts';
import { loadPrompt, MODEL, type Purpose } from './prompts.ts';
import { JudgeReply, parseCarExtractReply, parseExtractReply, parseReply, WriteReply } from './schemas.ts';
import { applyCarExtract, buildCarExtractInput, CAR_CODE_HANDLERS, enqueueCarCollect, pickCarTargets } from './cars-stages.ts';
import {
  applyExtract, applyJudge, applyWrite, buildExtractInput, buildJudgeInput, buildWriteInput, CODE_HANDLERS, type StageCtx,
} from './stages.ts';
import { hashOf } from './text.ts';

const WORK = process.env.PIPELINE_WORK || '/work';
const BATCH_DEFAULT = Math.max(1, Number(process.env.PIPELINE_BATCH || 2));
/** Per purpose: PIPELINE_BATCH_EXTRACT / _WRITE / _JUDGE override PIPELINE_BATCH. */
const BATCH = {
  extract: Number(process.env.PIPELINE_BATCH_EXTRACT || BATCH_DEFAULT),
  write: Number(process.env.PIPELINE_BATCH_WRITE || BATCH_DEFAULT),
  judge: Number(process.env.PIPELINE_BATCH_JUDGE || BATCH_DEFAULT),
};
const RADIUS_KM = Number(process.env.PIPELINE_CITY_RADIUS_KM || 40);
const JUDGE_MODEL = process.env.PIPELINE_JUDGE_MODEL || MODEL;
const TRAVEL_CODE_STAGES: Stage[] = ['collect', 'verify', 'gate', 'queue'];
const CAR_CODE_STAGES: Stage[] = ['car_collect', 'car_verify', 'car_queue'];

/**
 * Cars (Phase 6) share the night's caps with travel, and travel goes first:
 * cars run only when travel has nothing left to send in this run, and then
 * use at most PIPELINE_CARS_MAX_CALLS (default 3) of the run's calls for at
 * most PIPELINE_CARS_MAX_ITEMS (default 3) models. PIPELINE_SCOPE=cars|travel
 * limits a run to one side (testing; the cron line leaves it at "all").
 */
export const SCOPE = (process.env.PIPELINE_SCOPE || 'all') as 'all' | 'travel' | 'cars';
export const CARS_MAX_CALLS = Math.max(0, Number(process.env.PIPELINE_CARS_MAX_CALLS ?? 3));
export const CARS_MAX_ITEMS = Math.max(0, Number(process.env.PIPELINE_CARS_MAX_ITEMS ?? 3));
const CARS_BATCH = Math.max(1, Number(process.env.PIPELINE_BATCH_CARS || 3));
const CODE_STAGES: Stage[] = SCOPE === 'travel' ? TRAVEL_CODE_STAGES : SCOPE === 'cars' ? CAR_CODE_STAGES : [...TRAVEL_CODE_STAGES, ...CAR_CODE_STAGES];

/** How many model calls cars may still make in this run. Pure, for the tests. */
export function carCallsLeft(o: { maxCalls: number; callsUsed: number; pending: number; carCallsUsed: number; carPending: number; carsMax: number }): number {
  const overall = o.maxCalls - o.callsUsed - o.pending;
  const cars = o.carsMax - o.carCallsUsed - o.carPending;
  return Math.max(0, Math.min(overall, cars));
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function makeQ(pool: pg.Pool): Q {
  return async <T,>(text: string, params?: unknown[]) => (await pool.query(text, params as unknown[])).rows as T[];
}

/* ── replies ─────────────────────────────────────────────────────────────── */

interface Reply {
  id: string; purpose: Purpose; model: string; prompt_version: string; item_ids: number[]; run_id: number | null;
  started_at: string; duration_ms: number; exit_status: number; output_bytes: number;
  result?: string; is_error?: boolean; error?: string;
  usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
}

export async function ingestReplies(ctx: StageCtx, work = WORK): Promise<{ ingested: number; failed: number }> {
  const { q } = ctx;
  const resDir = join(work, 'res');
  if (!existsSync(resDir)) return { ingested: 0, failed: 0 };
  mkdirSync(join(work, 'done'), { recursive: true });
  let ingested = 0;
  let failed = 0;
  for (const file of readdirSync(resDir).filter((f) => f.endsWith('.json')).sort()) {
    const path = join(resDir, file);
    const r = JSON.parse(readFileSync(path, 'utf8')) as Reply;
    const u = r.usage ?? {};
    await q(
      `INSERT INTO llm_calls (run_id, request_id, purpose, item_ids, model, prompt_version, started_at, duration_ms,
                              exit_status, output_bytes, input_tokens, output_tokens, cache_tokens, error)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (request_id) DO NOTHING`,
      [r.run_id, r.id, r.purpose, JSON.stringify(r.item_ids), r.model, r.prompt_version, r.started_at, r.duration_ms,
        r.exit_status, r.output_bytes, u.input_tokens ?? null, u.output_tokens ?? null,
        (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) || null, r.error?.slice(0, 2000) ?? null],
    );
    const jobs = await q<JobRow>(
      `SELECT id, target_type, target_id, stage, status, attempts, input_hash, payload, request_id
         FROM content_jobs WHERE request_id = $1 AND status = 'waiting_llm'`, [r.id]);
    const bad = r.exit_status !== 0 || r.is_error || !r.result;
    for (const job of jobs) {
      try {
        if (bad) throw new Error(`CLI call failed (exit ${r.exit_status}): ${(r.error || r.result || '').slice(0, 300)}`);
        if (r.purpose === 'extract') {
          const { reply, dropped } = parseExtractReply(r.result!);
          await applyExtract(ctx, job, reply, r.model, r.prompt_version, dropped);
        }
        else if (r.purpose === 'car_extract') {
          const { reply, dropped } = parseCarExtractReply(r.result!);
          await applyCarExtract(ctx, job, reply, r.model, r.prompt_version, dropped);
        }
        else if (r.purpose === 'write') await applyWrite(ctx, job, parseReply(WriteReply, r.result!), r.model, r.prompt_version);
        else await applyJudge(ctx, job, parseReply(JudgeReply, r.result!));
        ingested++;
      } catch (err) {
        failed++;
        await failJob(q, job.id, (err as Error).message);
      }
    }
    renameSync(path, join(work, 'done', file));
    const req = join(work, 'req', file);
    if (existsSync(req)) renameSync(req, join(work, 'done', file.replace(/\.json$/, '.req.json')));
  }
  return { ingested, failed };
}

/* ── code stages ─────────────────────────────────────────────────────────── */

export async function runCodeStages(ctx: StageCtx, limit = 200): Promise<number> {
  let done = 0;
  while (done < limit) {
    const jobs = await dueJobs(ctx.q, CODE_STAGES, 20);
    if (!jobs.length) break;
    for (const job of jobs) {
      await ctx.q(`UPDATE content_jobs SET status = 'running', updated_at = NOW() WHERE id = $1`, [job.id]);
      try {
        const handlers = { ...CODE_HANDLERS, ...CAR_CODE_HANDLERS };
        await handlers[job.stage as keyof typeof handlers](ctx, job);
      } catch (err) {
        await failJob(ctx.q, job.id, (err as Error).stack?.slice(0, 1500) ?? String(err));
      }
      done++;
    }
  }
  return done;
}

/* ── model requests ──────────────────────────────────────────────────────── */

export async function writeRequests(ctx: StageCtx, runId: number, maxCalls: number, work = WORK) {
  const { q } = ctx;
  const due = await dueJobs(q, [...LLM_STAGES], 200);
  const [{ n: used }] = await q<{ n: number }>('SELECT COUNT(*)::int AS n FROM llm_calls WHERE run_id = $1', [runId]) as [{ n: number }];
  const [{ n: carUsed }] = await q<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM llm_calls WHERE run_id = $1 AND purpose = 'car_extract'`, [runId]) as [{ n: number }];
  const pendingList = existsSync(join(work, 'req')) ? readdirSync(join(work, 'req')).filter((f) => f.endsWith('.json')) : [];
  const pendingFiles = pendingList.length;
  const carPending = pendingList.filter((f) => f.includes('-car_extract-')).length;
  const travelDue = SCOPE === 'cars' ? [] : due.filter((j) => !isCarStage(j.stage));
  const carDue = SCOPE === 'travel' ? [] : await latestPerModel(q, due.filter((j) => isCarStage(j.stage)));
  const plan = planRequests(travelDue, { maxCalls, callsUsed: used, pending: pendingFiles }, BATCH);
  let capped = plan.capped;
  // Travel first: car requests only when travel sends nothing in this step and waits on nothing.
  if (carDue.length && plan.requests.length === 0 && pendingFiles - carPending === 0 && (await travelIdle(q))) {
    const left = carCallsLeft({ maxCalls, callsUsed: used, pending: pendingFiles, carCallsUsed: carUsed, carPending, carsMax: CARS_MAX_CALLS });
    const carPlan = planRequests(carDue, { maxCalls: left, callsUsed: 0, pending: 0 }, { car_extract: CARS_BATCH });
    plan.requests.push(...carPlan.requests);
    capped = capped || carPlan.capped;
  }
  mkdirSync(join(work, 'req'), { recursive: true });
  const written: string[] = [];
  for (const r of plan.requests) {
    const prompt = loadPrompt(r.purpose);
    const input = r.purpose === 'extract' ? await buildExtractInput(q, r.jobs)
      : r.purpose === 'write' ? await buildWriteInput(q, r.jobs)
      : r.purpose === 'car_extract' ? await buildCarExtractInput(q, r.jobs)
      : await buildJudgeInput(q, r.jobs);
    const id = `r${runId}-${r.purpose}-${hashOf(r.jobs.map((j) => j.id)).slice(0, 10)}-${Date.now().toString(36)}`;
    const model = r.purpose === 'judge' ? JUDGE_MODEL : MODEL;
    writeFileSync(join(work, 'req', `${id}.json`), JSON.stringify({
      id, purpose: r.purpose, model, prompt_version: prompt.version, run_id: runId,
      item_ids: r.jobs.map((j) => j.target_id), system: prompt.system, input: JSON.stringify(input),
    }));
    await markWaiting(q, r.jobs.map((j) => j.id), id, runId);
    written.push(id);
  }
  return { requests: written.length, capped, due: due.length, callsUsed: used };
}

/** Two extract jobs for one model (an old one released, a newer collect): only the newest is sent. */
async function latestPerModel(q: Q, jobs: JobRow[]): Promise<JobRow[]> {
  const newest = new Map<string, JobRow>();
  for (const j of jobs) {
    const k = `${j.stage}:${j.target_id}`;
    const cur = newest.get(k);
    if (!cur || j.id > cur.id) newest.set(k, j);
  }
  const keep = new Set([...newest.values()].map((j) => j.id));
  for (const j of jobs) {
    if (!keep.has(j.id)) await finishJob(q, j.id, { superseded: newest.get(`${j.stage}:${j.target_id}`)!.id });
  }
  return jobs.filter((j) => keep.has(j.id));
}

/** Travel has nothing left to run now: no travel job due, running or waiting on a reply. */
export async function travelIdle(q: Q): Promise<boolean> {
  if (SCOPE === 'cars') return true;
  if (SCOPE === 'travel') return false;
  const [r] = await q<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM content_jobs
      WHERE target_type <> 'car_model'
        AND (status IN ('running', 'waiting_llm') OR (status IN ('queued', 'failed') AND next_run_at <= NOW()))`);
  return (r?.n ?? 0) === 0;
}

/** Start car work once per run, when travel is idle (or the run is cars-only). */
export async function maybeStartCars(ctx: StageCtx, runId: number, cycle: string): Promise<number> {
  if (SCOPE === 'travel' || CARS_MAX_ITEMS === 0 || CARS_MAX_CALLS === 0) return 0;
  const [started] = await ctx.q<{ n: number; named: boolean }>(
    `SELECT (SELECT COUNT(*)::int FROM content_jobs WHERE run_id = $1 AND target_type = 'car_model') AS n,
            COALESCE((SELECT note LIKE 'cars:%' FROM pipeline_runs WHERE id = $1), FALSE) AS named`, [runId]);
  if ((started?.n ?? 0) > 0 || started?.named || !(await travelIdle(ctx.q))) return 0;
  return enqueueCarCollect(ctx.q, await pickCarTargets(ctx.q, CARS_MAX_ITEMS, cycle), cycle, runId);
}

/* ── which entries a run starts ─────────────────────────────────────────── */

/**
 * India first (Phase 4 wave 1): about this many India entries are started for
 * every entry outside India, while both have work. PIPELINE_INDIA_RATIO
 * overrides it; the cron line's caps are unchanged.
 */
export const INDIA_PER_WAVE1 = Math.max(1, Number(process.env.PIPELINE_INDIA_RATIO || 2));

/**
 * Fair across cities: each city's entries are ranked (never-written first,
 * then most-linked, then oldest version), and the run takes rank 1 of every
 * city before rank 2 of any. Unpublished entries (wave 0) go before rewrites
 * of live pages. An entry whose collect job for this cycle already exists is
 * skipped: re-enqueueing it would add nothing and waste the slot.
 *
 * Wave 1: inside each of those tiers India and the other countries form two
 * fair queues, interleaved INDIA_PER_WAVE1 : 1 (India, India, abroad, India,
 * India, abroad …). When one queue is empty the other fills the run.
 */
export async function pickTargets(q: Q, maxItems: number, cycle: string, indiaPerWave1 = INDIA_PER_WAVE1): Promise<number[]> {
  const collectHash = hashOf({ cycle });
  const rows = await q<{ id: number }>(
    `WITH c AS (
       SELECT e.id, e.city_id, e.state, e.popularity,
              COALESCE(co.slug = 'india', TRUE) AS india,
              (SELECT MAX(v.created_at) FROM page_versions v WHERE v.entity_id = e.id) AS last_version
         FROM entities e
         LEFT JOIN cities ci ON ci.id = e.city_id
         LEFT JOIN states st ON st.id = COALESCE(ci.state_id, e.state_id)
         LEFT JOIN countries co ON co.id = st.country_id
        WHERE e.state IN ('published', 'draft', 'research', 'needs_recheck')
          AND NOT EXISTS (SELECT 1 FROM content_jobs j
                           WHERE j.target_type = 'entity' AND j.target_id = e.id AND j.stage = 'collect' AND j.input_hash = $2)
     ), r AS (
       SELECT c.*, ROW_NUMBER() OVER (
                PARTITION BY c.city_id, (c.state = 'published')
                ORDER BY c.last_version NULLS FIRST, c.popularity DESC, c.id) AS rn
         FROM c
     ), f AS (
       SELECT r.*, ROW_NUMBER() OVER (
                PARTITION BY (r.state = 'published'), (r.last_version IS NOT NULL), r.india
                ORDER BY r.rn, r.city_id NULLS LAST, r.id) AS pos
         FROM r
     )
     SELECT id FROM f
      ORDER BY (state = 'published'), (last_version IS NOT NULL),
               CASE WHEN india THEN pos::float8 ELSE pos * $3::float8 + 0.5 END,
               india DESC, id
      LIMIT $1`,
    [maxItems, collectHash, indiaPerWave1]);
  return rows.map((r) => r.id);
}

/* ── commands ────────────────────────────────────────────────────────────── */

async function main() {
  const cmd = process.argv[2];
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const q = makeQ(pool);
  const runIdArg = Number(arg('run') || 0) || null;
  const ctx: StageCtx = { q, runId: runIdArg, cityRadiusKm: RADIUS_KM };
  try {
    if (cmd === 'start-run') {
      const maxCalls = Number(arg('max-calls') || 6);
      const maxItems = Number(arg('max-items') || 2);
      const [{ id }] = await q<{ id: number }>(
        `INSERT INTO pipeline_runs (max_calls, max_items) VALUES ($1, $2) RETURNING id`, [maxCalls, maxItems]) as [{ id: number }];
      // Requests from a run that stopped early go back in the queue; their files are moved aside.
      const reqDir = join(WORK, 'req');
      if (existsSync(reqDir)) {
        mkdirSync(join(WORK, 'done'), { recursive: true });
        for (const f of readdirSync(reqDir)) renameSync(join(reqDir, f), join(WORK, 'done', `stale-${f}`));
      }
      const released = await releaseWaiting(q);
      const ids = arg('entities')?.split(',').map(Number).filter(Boolean);
      const carIds = arg('cars')?.split(',').map(Number).filter(Boolean) ?? [];
      const cycle = arg('cycle') || 'c1';
      const targets = SCOPE === 'cars' ? [] : ids?.length ? ids.slice(0, maxItems) : await pickTargets(q, maxItems, cycle);
      // Named car models (testing / a hand-run): started now, still under the car call cap.
      const carsCreated = carIds.length ? await enqueueCarCollect(q, carIds.slice(0, Math.max(1, CARS_MAX_ITEMS)), cycle, id) : 0;
      // A run that named its car models picks no others.
      if (carIds.length) await q('UPDATE pipeline_runs SET note = $2 WHERE id = $1', [id, `cars:${carIds.join(',')}`]);
      let created = 0;
      for (const t of targets) {
        const e = await enqueue(q, { targetId: t, stage: 'collect', input: { cycle }, runId: id });
        if (e.created) created++;
      }
      console.log(JSON.stringify({ run: id, scope: SCOPE, targets, created, cars: carIds, carsCreated, released }));
    } else if (cmd === 'step') {
      if (!runIdArg) throw new Error('--run is required');
      const [run] = await q<{ max_calls: number }>('SELECT max_calls FROM pipeline_runs WHERE id = $1', [runIdArg]);
      if (!run) throw new Error(`run ${runIdArg} not found`);
      const ing = await ingestReplies(ctx);
      let code = await runCodeStages(ctx);
      const carsStarted = await maybeStartCars(ctx, runIdArg, arg('cycle') || 'c1');
      if (carsStarted) code += await runCodeStages(ctx);
      const req = await writeRequests(ctx, runIdArg, run.max_calls);
      console.log(JSON.stringify({ ...ing, codeJobs: code, carsStarted, ...req }));
    } else if (cmd === 'finish-run') {
      if (!runIdArg) throw new Error('--run is required');
      const status = arg('status') || 'done';
      if (!['done', 'stopped_cap', 'stopped_kill', 'stopped_usage', 'failed'].includes(status)) throw new Error(`bad status ${status}`);
      const released = await releaseWaiting(q);
      await q('UPDATE pipeline_runs SET status = $2, finished_at = NOW(), note = $3 WHERE id = $1',
        [runIdArg, status, arg('note') ?? null]);
      console.log(JSON.stringify({ run: runIdArg, status, released }));
    } else if (cmd === 'plan') {
      // Read-only: which entries a run would start (PIPELINE_DRY_RUN=1 in the night script).
      const maxItems = Number(arg('max-items') || 2);
      const ids = SCOPE === 'cars' ? [] : await pickTargets(q, maxItems, arg('cycle') || 'c1');
      const named = ids.length ? await q<{ id: number; name: string; city: string | null; state: string }>(
        `SELECT e.id, e.name, c.name AS city, e.state::text AS state FROM entities e LEFT JOIN cities c ON c.id = e.city_id
          WHERE e.id = ANY($1::int[])`, [ids]) : [];
      const order = new Map(ids.map((id, i) => [id, i]));
      named.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
      const carIds = SCOPE === 'travel' ? [] : await pickCarTargets(q, CARS_MAX_ITEMS, arg('cycle') || 'c1');
      const cars = carIds.length ? await q<{ id: number; brand: string; model: string }>(
        `SELECT m.id, b.name AS brand, m.name AS model FROM car_models m JOIN car_brands b ON b.id = m.brand_id
          WHERE m.id = ANY($1::int[]) ORDER BY m.last_collected_at NULLS FIRST, m.id`, [carIds]) : [];
      console.log(JSON.stringify({ wouldStart: named, batch: BATCH, scope: SCOPE,
        carsIfTravelIdle: { models: cars, maxCalls: CARS_MAX_CALLS } }));
    } else if (cmd === 'status') {
      const jobs = await q('SELECT stage, status::text, COUNT(*)::int AS n FROM content_jobs GROUP BY 1, 2 ORDER BY 1, 2');
      const versions = await q('SELECT status, COUNT(*)::int AS n FROM page_versions GROUP BY 1');
      const calls = await q(`SELECT COUNT(*)::int AS n FROM llm_calls WHERE started_at >= date_trunc('month', NOW())`);
      console.log(JSON.stringify({ jobs, versions, callsThisMonth: calls[0] }, null, 1));
    } else {
      throw new Error('usage: runner.ts start-run | step --run R | finish-run --run R --status S | plan --max-items N | status');
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1]?.endsWith('runner.ts')) {
  main().catch((err) => {
    console.error('[pipeline]', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
