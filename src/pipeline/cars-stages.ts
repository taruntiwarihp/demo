/**
 * Car stages (Phase 6, India EVs). target_type = 'car_model'.
 *
 *   car_collect  (code)  the manufacturer's own model page + its spec page on the
 *                        same site, robots.txt respected, one request every few
 *                        seconds per host, our user agent. Nothing else.
 *   car_extract  (CLI)   spec claims with a verbatim quote (prompts/car_extract.md)
 *   car_verify   (code)  cars-verify.ts: quote, numbers, units, sane ranges,
 *                        test cycle for range, NCAP + year for ratings, conflicts
 *   car_queue    (code)  the model waits in /admin/cars for an editor
 *
 * Nothing here writes `facts` or publishes anything: only an editor's approval
 * in /admin/cars copies a verified claim into `facts`.
 */
import { getText, htmlToText, robotsAllows, USER_AGENT, type Fetcher } from './collect.ts';
import { enqueue, failJob, finishJob, type JobRow, type Q } from './jobs.ts';
import type { CarExtractReply } from './schemas.ts';
import { hashOf, normaliseValue } from './text.ts';
import { carKeyFor, isCarSpecType, verifyCarCandidates } from './cars-verify.ts';
import type { StageCtx } from './stages.ts';

/** Never read, whatever a seed file or a link says (roadmap §7: official sources only). */
export const BLOCKED_CAR_HOSTS =
  /(^|\.)(cardekho\.com|carwale\.com|zigwheels\.com|bikewale\.com|cars24\.com|spinny\.com|v3cars\.com|carandbike\.com|team-bhp\.com|autocarindia\.com|rushlane\.com|91wheels\.com|droom\.in|gaadiwaadi\.com|overdrive\.in|google\.[a-z.]+|wikipedia\.org)$/i;

const DOC_CHARS_STORED = 150_000;
const DOC_CHARS_FOR_MODEL = Number(process.env.PIPELINE_CAR_DOC_CHARS || 12_000);
const MIN_TEXT = 300;
/** Politeness: at least this long between two requests to one host. */
const GAP_MS = Number(process.env.PIPELINE_CAR_FETCH_GAP_MS || 4_000);

const lastHit = new Map<string, number>();
const robotsCache = new Map<string, string>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function politeGet(url: string, f: Fetcher, accept?: string): Promise<string> {
  const host = new URL(url).hostname;
  if (BLOCKED_CAR_HOSTS.test(host)) throw new Error(`${host} is never read (not an official source)`);
  const wait = (lastHit.get(host) ?? 0) + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(host, Date.now());
  return getText(url, f, accept);
}

async function allowedByRobots(url: string, f: Fetcher): Promise<boolean> {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    let txt = '';
    try { txt = await politeGet(`${u.origin}/robots.txt`, f, 'text/plain'); } catch { txt = ''; }
    robotsCache.set(u.origin, txt);
  }
  return robotsAllows(robotsCache.get(u.origin)!, (u.pathname || '/') + u.search);
}

/** The model's spec page, if its own page links one on the same site. */
export function specLinkIn(html: string, pageUrl: string): string | null {
  const base = new URL(pageUrl);
  const found: string[] = [];
  for (const m of html.matchAll(/href\s*=\s*"([^"#]+)"/gi)) {
    let u: URL;
    try { u = new URL(m[1]!.replace(/&amp;/g, '&'), base); } catch { continue; }
    if (u.hostname !== base.hostname || !/spec/i.test(u.pathname) || /\.(css|js|pdf|png|jpe?g|svg|webp)$/i.test(u.pathname)) continue;
    // Stay with this model: the spec page sits under the model's own path.
    const stem = base.pathname.replace(/\/(overview|highlights|showroom)(\.html)?$/i, '').replace(/(\.html|\/)$/i, '');
    if (stem.length > 1 && !u.pathname.startsWith(stem)) continue;
    found.push(u.toString());
  }
  return found.find((u) => u !== pageUrl) ?? null;
}

/**
 * The parts of a long page a model needs: windows around spec words, merged,
 * in page order. Every window is a substring of the stored text, so a quote
 * taken from it is still found in the document by the verifier.
 */
export function specPassages(text: string, max = DOC_CHARS_FOR_MODEL): string {
  if (text.length <= max) return text;
  const re = /\b(kwh|km|kw|nm|ncap|ex-?showroom|warranty|seat(s|er|ing)?|boot|litres?|range|charg\w*|battery|midc|arai|wltp|lakh)\b|₹/gi;
  const spans: [number, number][] = [];
  for (const m of text.matchAll(re)) {
    const s = Math.max(0, m.index! - 200);
    const e = Math.min(text.length, m.index! + 200);
    const last = spans[spans.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else spans.push([s, e]);
  }
  // Densest first: a figure with its unit beats a menu that says "Charging".
  // (₹ and lakh alone do not count: site menus list every model's "starting at ₹… lakh".)
  const figure = /\d[\d,.]*\s*(kwh|km|kw|nm|l|litres?|seats?|seater|years?|stars?)\b|ex-?showroom|ncap|midc|arai|wltp/gi;
  const scored = spans.map(([s, e], i) => ({ s, e, i, score: (text.slice(s, e).match(figure)?.length ?? 0) / Math.sqrt(e - s) }));
  const picked: typeof scored = [];
  let used = 0;
  for (const sp of [...scored].sort((a, b) => b.score - a.score || a.i - b.i)) {
    if (sp.score === 0) break;
    const len = sp.e - sp.s + 5;
    if (used + len > max) continue;
    picked.push(sp);
    used += len;
  }
  const out = picked.sort((a, b) => a.i - b.i).map((sp) => text.slice(sp.s, sp.e)).join('\n…\n');
  return out || text.slice(0, max);
}

export interface CarModelRow {
  id: number; name: string; slug: string; official_url: string; state: string; brand_name: string; brand_slug: string;
}

export async function loadCarModel(q: Q, id: number): Promise<CarModelRow> {
  const [m] = await q<CarModelRow>(
    `SELECT m.id, m.name, m.slug, m.official_url, m.state::text AS state, b.name AS brand_name, b.slug AS brand_slug
       FROM car_models m JOIN car_brands b ON b.id = m.brand_id WHERE m.id = $1`, [id]);
  if (!m) throw new Error(`car model ${id} not found`);
  return m;
}

/* ── which models a run starts ──────────────────────────────────────────── */

/** Never-collected models first, then the longest-unchecked; one collect per model per cycle. */
export async function pickCarTargets(q: Q, maxItems: number, cycle: string): Promise<number[]> {
  if (maxItems <= 0) return [];
  const rows = await q<{ id: number }>(
    `SELECT m.id FROM car_models m
      WHERE m.state <> 'archived'
        AND NOT EXISTS (SELECT 1 FROM content_jobs j WHERE j.target_type = 'car_model' AND j.target_id = m.id
                          AND j.stage = 'car_collect' AND j.input_hash = $2)
      ORDER BY m.last_collected_at NULLS FIRST, m.id LIMIT $1`,
    [maxItems, hashOf({ cycle })]);
  return rows.map((r) => r.id);
}

export async function enqueueCarCollect(q: Q, modelIds: number[], cycle: string, runId: number | null): Promise<number> {
  let created = 0;
  for (const id of modelIds) {
    const e = await enqueue(q, { targetType: 'car_model', targetId: id, stage: 'car_collect', input: { cycle }, runId });
    if (e.created) created++;
  }
  return created;
}

/* ── car_collect (code) ─────────────────────────────────────────────────── */

export async function runCarCollect(ctx: StageCtx, job: JobRow): Promise<void> {
  const { q } = ctx;
  const f = ctx.fetcher ?? fetch;
  const m = await loadCarModel(q, job.target_id);
  const errors: string[] = [];
  const docIds: number[] = [];

  const read = async (url: string, title: string): Promise<string | null> => {
    try {
      if (!(await allowedByRobots(url, f))) { errors.push(`robots.txt disallows ${url}`); return null; }
      const html = await politeGet(url, f);
      const text = htmlToText(html).slice(0, DOC_CHARS_STORED);
      if (text.length < MIN_TEXT) { errors.push(`${url}: no readable text (${text.length} chars; the page draws its content with JavaScript)`); return html; }
      const [row] = await q<{ id: number }>(
        `INSERT INTO car_documents (model_id, url, title, publisher, tier, text, content_hash)
         VALUES ($1, $2, $3, $4, 2, $5, $6)
         ON CONFLICT (model_id, url, content_hash) DO UPDATE SET retrieved_at = NOW() RETURNING id`,
        [m.id, url, title.slice(0, 256), m.brand_name, text, hashOf(text)]);
      docIds.push(row!.id);
      return html;
    } catch (err) {
      errors.push(`${url}: ${(err as Error).message}`);
      return null;
    }
  };

  const html = await read(m.official_url, `${m.brand_name} ${m.name} — official page`);
  const spec = html ? specLinkIn(html, m.official_url) : null;
  if (spec) await read(spec, `${m.brand_name} ${m.name} — official specifications`);

  const note = docIds.length ? (errors.length ? errors.join(' | ').slice(0, 1000) : null) : (errors.join(' | ') || 'nothing fetched').slice(0, 1000);
  await q('UPDATE car_models SET last_collected_at = NOW(), last_collect_note = $2 WHERE id = $1', [m.id, note]);
  if (!docIds.length) {
    // A blocked or JavaScript-only site is not retried tonight: the next cycle tries again.
    await finishJob(q, job.id, { blocked: note, docs: 0 });
    return;
  }
  const hashes = await q<{ content_hash: string }>('SELECT content_hash FROM car_documents WHERE id = ANY($1::int[]) ORDER BY id', [docIds]);
  const next = await enqueue(q, {
    targetType: 'car_model', targetId: m.id, stage: 'car_extract',
    input: hashes.map((h) => h.content_hash).sort(), payload: { docIds }, runId: ctx.runId,
  });
  await finishJob(q, job.id, { docs: docIds.length, errors, spec, next: next.id });
}

/* ── car_extract (model) ────────────────────────────────────────────────── */

export async function buildCarExtractInput(q: Q, jobs: JobRow[]) {
  const models = [];
  for (const job of jobs) {
    const m = await loadCarModel(q, job.target_id);
    const docIds = (job.payload.docIds as number[] | undefined) ?? [];
    const docs = await q<{ id: number; url: string; title: string; text: string }>(
      'SELECT id, url, title, text FROM car_documents WHERE id = ANY($1::int[]) ORDER BY id', [docIds]);
    models.push({
      model_id: m.id, brand: m.brand_name, model: m.name,
      documents: docs.map((d) => ({ doc_id: d.id, url: d.url, title: d.title, text: specPassages(d.text) })),
    });
  }
  return { models };
}

export async function applyCarExtract(
  ctx: StageCtx, job: JobRow, reply: CarExtractReply, model: string, promptVersion: string, malformed = 0,
): Promise<void> {
  const { q } = ctx;
  const item = reply.models.find((x) => x.model_id === job.target_id);
  if (!item) { await failJob(q, job.id, 'the reply has no entry for this model'); return; }
  const docIds = new Set((job.payload.docIds as number[] | undefined) ?? []);
  let added = 0;
  let dropped = 0;
  for (const s of item.specs) {
    if (!docIds.has(s.doc_id) || !isCarSpecType(s.type)) { dropped++; continue; }
    const rows = await q<{ id: number }>(
      `INSERT INTO car_spec_candidates (model_id, document_id, variant_name, type, key, value, value_norm, qualifier, quote, tier, extracted_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 2, $10)
       ON CONFLICT (model_id, variant_name, key, value_norm, document_id) DO NOTHING RETURNING id`,
      [job.target_id, s.doc_id, (s.variant ?? '').trim().slice(0, 160), s.type, carKeyFor(s.type, s.key), s.value.trim(),
        normaliseValue(s.value), (s.qualifier ?? '').trim().slice(0, 64) || null, s.quote, `model:${model}/${promptVersion}`.slice(0, 64)]);
    if (rows[0]) added++;
  }
  const cands = await q<{ id: number }>('SELECT id FROM car_spec_candidates WHERE model_id = $1 ORDER BY id', [job.target_id]);
  const next = await enqueue(q, { targetType: 'car_model', targetId: job.target_id, stage: 'car_verify', input: cands.map((c) => c.id), runId: ctx.runId });
  await finishJob(q, job.id, { added, dropped, malformedInReply: malformed, next: next.id });
}

/* ── car_verify (code) ──────────────────────────────────────────────────── */

export async function runCarVerify(ctx: StageCtx, job: JobRow): Promise<void> {
  const { q } = ctx;
  const rows = await q<{ id: number; variant_name: string; type: string; key: string; value: string; qualifier: string | null; quote: string; text: string }>(
    `SELECT c.id, c.variant_name, c.type, c.key, c.value, c.qualifier, c.quote, d.text
       FROM car_spec_candidates c JOIN car_documents d ON d.id = c.document_id
      WHERE c.model_id = $1 AND c.status IN ('extracted', 'verified', 'held', 'rejected') ORDER BY c.id`, [job.target_id]);
  const result = verifyCarCandidates(rows.map((r) => ({
    id: r.id, variantName: r.variant_name, type: r.type, key: r.key, value: r.value, qualifier: r.qualifier, quote: r.quote, docText: r.text,
  })));
  for (const c of result.candidates) {
    await q(
      `UPDATE car_spec_candidates SET status = $2, numeric_value = $3, unit = $4, qualifier = $5, reasons = $6::jsonb WHERE id = $1`,
      [c.id, c.status, c.numericValue, c.unit, c.qualifier, JSON.stringify(c.reasons)]);
  }
  const summary = {
    verified: result.candidates.filter((c) => c.status === 'verified').length,
    held: result.candidates.filter((c) => c.status === 'held').length,
    rejected: result.candidates.filter((c) => c.status === 'rejected').length,
    conflicts: result.conflicts.length,
  };
  const next = await enqueue(q, { targetType: 'car_model', targetId: job.target_id, stage: 'car_queue', input: summary, payload: summary, runId: ctx.runId });
  await finishJob(q, job.id, { ...summary, next: next.id });
}

/* ── car_queue (code) ───────────────────────────────────────────────────── */

export async function runCarQueue(ctx: StageCtx, job: JobRow): Promise<void> {
  const { q } = ctx;
  const [n] = await q<{ ready: number }>(
    `SELECT COUNT(*) FILTER (WHERE status IN ('verified', 'held'))::int AS ready FROM car_spec_candidates WHERE model_id = $1`, [job.target_id]);
  // A draft model with claims to review moves to editor_review; a live model keeps its state.
  if ((n?.ready ?? 0) > 0) {
    await q(`UPDATE car_models SET state = 'editor_review', updated_at = NOW() WHERE id = $1 AND state IN ('draft', 'research', 'ai_draft')`, [job.target_id]);
  }
  await finishJob(q, job.id, { ready: n?.ready ?? 0 });
}

export const CAR_CODE_HANDLERS = { car_collect: runCarCollect, car_verify: runCarVerify, car_queue: runCarQueue } as const;
