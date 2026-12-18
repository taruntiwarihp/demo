/**
 * Stage handlers. Code stages (collect, verify, gate, queue) run to completion
 * here; model stages (extract, write, judge, rewrite) are split in two:
 * `build*Input` makes the request the host sends to the Claude CLI, and
 * `apply*` stores the reply. Every write is keyed so a re-run adds nothing.
 */
import { CONFIDENCE_RANK, TIER_BY_DOC_KIND, researchPolicyFromEnv, type Confidence } from './confidence.ts';
import {
  fetchOfficial, fetchWikidata, fetchWikiText, searchWikidata, wikidataMatches, type FetchedDoc, type CodeCandidate,
} from './collect.ts';
import { decideNext, judgeGates, gateG3, runCodeGates, KEY_FACT_TYPES } from './gates.ts';
import { enqueue, failJob, finishJob, type JobRow, type Q } from './jobs.ts';
import type { ExtractReply, JudgeReply, WriteReply } from './schemas.ts';
import { hashOf, normaliseValue } from './text.ts';
import type { DraftCopy, GateContext, GateResult, PageFact } from './types.ts';
import { verifyCandidates, CHIP_TYPES } from './verify.ts';

export interface StageCtx {
  q: Q;
  runId: number | null;
  fetcher?: typeof fetch;
  cityRadiusKm: number;
  log?: (msg: string) => void;
}

const DOC_CHARS_FOR_MODEL = 12_000;
const MIN_WRITER_FACTS = 4;
const NOT_FOR_PROSE = new Set(['coordinates', 'website']);

/* ── loaders ─────────────────────────────────────────────────────────────── */

export interface EntityRow {
  id: number; name: string; category: string; type_label: string; aliases: string[];
  lat: number | null; lon: number | null; wikidata_id: string | null; state: string;
  answer: string | null; city_name: string | null; city_lat: number | null; city_lon: number | null;
  neighbourhoods: string[]; state_name: string | null; country_name: string | null;
  country_slug: string | null;
}

/**
 * Wave 1 (owner brief 2026-12-18): outside India, facts come from research
 * text (Wikipedia, Wikivoyage) and Wikidata only, under the research policy.
 * No official site is fetched there, neither a stored source nor the item's
 * P856 website. India is unchanged. An entry with no country is India's (the
 * seed's dishes carry only a state).
 */
export function officialFetchAllowed(countrySlug: string | null): boolean {
  return countrySlug == null || countrySlug === 'india';
}

export async function loadEntity(q: Q, id: number): Promise<EntityRow> {
  const [e] = await q<EntityRow>(
    `SELECT e.id, e.name, e.category, e.type_label, e.aliases, e.lat, e.lon, e.wikidata_id, e.state, e.answer,
            c.name AS city_name, c.lat AS city_lat, c.lon AS city_lon, COALESCE(c.neighbourhoods, '[]'::jsonb) AS neighbourhoods,
            s.name AS state_name, co.name AS country_name, co.slug AS country_slug
       FROM entities e
       LEFT JOIN cities c ON c.id = e.city_id
       LEFT JOIN states s ON s.id = COALESCE(e.state_id, c.state_id)
       LEFT JOIN countries co ON co.id = s.country_id
      WHERE e.id = $1`,
    [id],
  );
  if (!e) throw new Error(`entity ${id} not found`);
  return e;
}

/** Live facts that render today: not expired, not low. */
async function liveFacts(q: Q, entityId: number) {
  return q<{ id: number; type: string; key: string; value: string; confidence: Confidence }>(
    `SELECT id, type::text AS type, key, value, confidence::text AS confidence FROM facts
      WHERE entity_id = $1 AND expires_at > NOW() ORDER BY sort_weight, id`,
    [entityId],
  );
}

/** Resolve "f12" / "c40" refs to the facts the writer saw, with today's confidence. */
export async function resolveFacts(q: Q, refs: string[]): Promise<PageFact[]> {
  const fIds = refs.filter((r) => r.startsWith('f')).map((r) => Number(r.slice(1)));
  const cIds = refs.filter((r) => r.startsWith('c')).map((r) => Number(r.slice(1)));
  const out: PageFact[] = [];
  if (fIds.length) {
    for (const f of await q<{ id: number; type: string; key: string; value: string; confidence: Confidence }>(
      `SELECT id, type::text AS type, key, value, confidence::text AS confidence FROM facts WHERE id = ANY($1::int[])`, [fIds])) {
      out.push({ ref: `f${f.id}`, type: f.type, key: f.key, value: f.value, confidence: f.confidence });
    }
  }
  if (cIds.length) {
    for (const c of await q<{ id: number; type: string; key: string; value: string; confidence: Confidence | null; status: string }>(
      `SELECT id, type, key, value, confidence, status FROM fact_candidates WHERE id = ANY($1::int[])`, [cIds])) {
      out.push({ ref: `c${c.id}`, type: c.type, key: c.key, value: c.value,
        confidence: c.status === 'verified' ? (c.confidence ?? 'low') : 'low' });
    }
  }
  const order = new Map(refs.map((r, i) => [r, i]));
  return out.sort((a, b) => (order.get(a.ref) ?? 0) - (order.get(b.ref) ?? 0));
}

/* ── collect (code) ──────────────────────────────────────────────────────── */

export async function storeDoc(q: Q, entityId: number, d: FetchedDoc): Promise<number> {
  const [row] = await q<{ id: number }>(
    `INSERT INTO raw_documents (entity_id, source_id, kind, url, title, licence, tier, research_only, text, content_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (entity_id, url, content_hash) DO UPDATE SET retrieved_at = NOW()
     RETURNING id`,
    [entityId, d.sourceId ?? null, d.kind, d.url, d.title.slice(0, 256), d.licence, d.tier ?? TIER_BY_DOC_KIND[d.kind] ?? 6,
      d.researchOnly, d.text, d.contentHash],
  );
  return row!.id;
}

export async function insertCandidate(
  q: Q, entityId: number, docId: number, tier: number,
  c: CodeCandidate, extractedBy: string,
): Promise<number | null> {
  const rows = await q<{ id: number }>(
    `INSERT INTO fact_candidates (entity_id, raw_document_id, type, key, value, value_norm, quote, tier, extracted_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (entity_id, key, value_norm, raw_document_id) DO NOTHING RETURNING id`,
    [entityId, docId, c.type, c.key, c.value, normaliseValue(c.value), c.quote, tier, extractedBy],
  );
  return rows[0]?.id ?? null;
}

export async function runCollect(ctx: StageCtx, job: JobRow): Promise<void> {
  const { q } = ctx;
  const f = ctx.fetcher ?? fetch;
  const e = await loadEntity(q, job.target_id);
  const docs: FetchedDoc[] = [];
  const errors: string[] = [];
  let codeCandidates: CodeCandidate[] = [];
  let enwiki: string | null = null;
  let enwikivoyage: string | null = null;

  // The stored Wikidata id is used only if it is really this place; otherwise
  // search by name. A found id passed the same check (coordinates within 3 km),
  // so it is written back to the entry (the id renders nowhere public) and
  // shown to the editor; the old value stays in the job payload.
  let wikidataSuggestion: string | null = null;
  let wikidataReplaced: string | null = null;
  let wd: Awaited<ReturnType<typeof fetchWikidata>> | null = null;
  try {
    if (e.wikidata_id) {
      wd = await fetchWikidata(e.wikidata_id, f);
      const m = wikidataMatches(wd, e);
      if (!m.ok) { errors.push(`stored Wikidata id ${e.wikidata_id} not used: ${m.why}`); wd = null; }
    }
    if (!wd) {
      const found = await searchWikidata(e, f);
      if (found) {
        wd = await fetchWikidata(found, f);
        wikidataSuggestion = found;
        wikidataReplaced = e.wikidata_id;
        await q('UPDATE entities SET wikidata_id = $2 WHERE id = $1 AND wikidata_id IS DISTINCT FROM $2', [e.id, found]);
      }
    }
  } catch (err) { errors.push(`wikidata: ${(err as Error).message}`); }
  if (wd) {
    docs.push(wd.doc);
    codeCandidates = wd.candidates;
    enwiki = wd.enwiki;
    enwikivoyage = wd.enwikivoyage;
  }
  if (enwiki) {
    try { const d = await fetchWikiText('en.wikipedia.org', enwiki, {}, f); if (d) docs.push(d); }
    catch (err) { errors.push(`wikipedia: ${(err as Error).message}`); }
  }
  try {
    const d = enwikivoyage
      ? await fetchWikiText('en.wikivoyage.org', enwikivoyage, {}, f)
      : e.city_name ? await fetchWikiText('en.wikivoyage.org', e.city_name, { mustMention: [e.name, ...e.aliases] }, f) : null;
    if (d) docs.push(d);
  } catch (err) { errors.push(`wikivoyage: ${(err as Error).message}`); }

  const officialOk = officialFetchAllowed(e.country_slug);
  if (!officialOk) errors.push(`official sites not fetched outside India (${e.country_slug}): research and Wikidata only`);
  const official = !officialOk ? [] : await q<{ id: number; url: string; title: string; licence: string | null; tier: number }>(
    `SELECT s.id, s.url, s.title, s.license AS licence, s.tier FROM entity_sources es
       JOIN sources s ON s.id = es.source_id
      WHERE es.entity_id = $1 AND s.url IS NOT NULL AND s.url <> '' AND s.tier <= 2 AND s.status <> 'gone'
      ORDER BY s.tier, es.sort_weight LIMIT 3`,
    [e.id],
  );
  for (const s of official) {
    try { docs.push(await fetchOfficial(s, f)); }
    catch (err) { errors.push(`official ${s.url}: ${(err as Error).message}`); }
  }
  // The item's own official website (Wikidata P856), once the item is known to be this place.
  const site = wd?.candidates.find((c) => c.key === 'official_website')?.value;
  if (officialOk && site && !official.some((s) => s.url === site)) {
    try {
      const host = new URL(site).hostname;
      docs.push(await fetchOfficial({ id: 0, url: site, title: `Official website — ${host}`, licence: 'Official', tier: 2 }, f));
    } catch (err) { errors.push(`official ${site}: ${(err as Error).message}`); }
  }

  if (!docs.length) {
    await failJob(q, job.id, `no document could be fetched: ${errors.join(' | ')}`);
    return;
  }

  const docIds: number[] = [];
  for (const d of docs) {
    const id = await storeDoc(q, e.id, d);
    docIds.push(id);
    if (d.kind === 'wikidata') {
      for (const c of codeCandidates) await insertCandidate(q, e.id, id, 4, c, 'code:wikidata');
    }
  }
  // Research-only text (Wikipedia, Wikivoyage) can never lift a claim above
  // low confidence, so a model call over it alone buys nothing the writer may
  // use. Without an official page the extract call is skipped (cost rule);
  // PIPELINE_EXTRACT_RESEARCH_ONLY=1 reads research text anyway (conflict hunting).
  const hasOfficial = docs.some((d) => d.kind === 'official');
  const readable = hasOfficial || process.env.PIPELINE_EXTRACT_RESEARCH_ONLY === '1'
    ? docs.filter((d) => d.kind !== 'wikidata') : [];
  const next = readable.length
    ? await enqueue(q, { targetId: e.id, stage: 'extract', input: readable.map((d) => d.contentHash).sort(), payload: { docIds }, runId: ctx.runId })
    : await enqueue(q, { targetId: e.id, stage: 'verify', input: { docs: docs.map((d) => d.contentHash).sort() }, runId: ctx.runId });
  await finishJob(q, job.id, { docs: docs.length, errors, wikidataSuggestion, wikidataReplaced, next: next.id });
}

/* ── extract (model) ─────────────────────────────────────────────────────── */

export async function buildExtractInput(q: Q, jobs: JobRow[]) {
  const entities = [];
  for (const job of jobs) {
    const e = await loadEntity(q, job.target_id);
    const docIds = (job.payload.docIds as number[] | undefined) ?? [];
    const docs = await q<{ id: number; kind: string; title: string; text: string }>(
      `SELECT id, kind, title, text FROM raw_documents WHERE id = ANY($1::int[]) AND kind <> 'wikidata' ORDER BY tier, id`,
      [docIds],
    );
    const existing = await liveFacts(q, e.id);
    entities.push({
      entity_id: e.id, name: e.name, city: e.city_name,
      existing_facts: existing.map((f) => ({ key: f.key, type: f.type, value: f.value })),
      documents: docs.map((d) => ({ doc_id: d.id, kind: d.kind, title: d.title, text: d.text.slice(0, DOC_CHARS_FOR_MODEL) })),
    });
  }
  return { entities };
}

export async function applyExtract(
  ctx: StageCtx, job: JobRow, reply: ExtractReply, model: string, promptVersion: string, malformedInReply = 0,
): Promise<void> {
  const { q } = ctx;
  const item = reply.entities.find((x) => x.entity_id === job.target_id);
  if (!item) { await failJob(q, job.id, 'the reply has no entry for this entity'); return; }
  const docIds = new Set((job.payload.docIds as number[] | undefined) ?? []);
  const tiers = new Map((await q<{ id: number; tier: number }>(
    'SELECT id, tier FROM raw_documents WHERE id = ANY($1::int[])', [[...docIds]])).map((d) => [d.id, d.tier]));
  let added = 0;
  let dropped = 0;
  for (const fct of item.facts) {
    if (!docIds.has(fct.doc_id) || !tiers.has(fct.doc_id)) { dropped++; continue; }
    const id = await insertCandidate(q, job.target_id, fct.doc_id, tiers.get(fct.doc_id)!, fct,
      `model:${model}/${promptVersion}`);
    if (id) added++;
  }
  const cands = await q<{ id: number; value_norm: string }>(
    'SELECT id, value_norm FROM fact_candidates WHERE entity_id = $1 ORDER BY id', [job.target_id]);
  const next = await enqueue(q, { targetId: job.target_id, stage: 'verify', input: cands, runId: ctx.runId });
  await finishJob(q, job.id, { added, dropped, malformedInReply, next: next.id });
}

/* ── verify (code) ───────────────────────────────────────────────────────── */

const PUBLISHER_BY_KIND: Record<string, string> = { wikidata: 'Wikidata', wikipedia: 'Wikipedia', wikivoyage: 'Wikivoyage' };

export async function runVerify(ctx: StageCtx, job: JobRow): Promise<void> {
  const { q } = ctx;
  const e = await loadEntity(q, job.target_id);
  const rows = await q<{
    id: number; type: string; key: string; value: string; quote: string; tier: number;
    kind: string; url: string; title: string; text: string; publisher: string | null;
  }>(
    `SELECT fc.id, fc.type, fc.key, fc.value, fc.quote, fc.tier, d.kind, d.url, d.title, d.text, s.publisher
       FROM fact_candidates fc
       JOIN raw_documents d ON d.id = fc.raw_document_id
       LEFT JOIN sources s ON s.id = d.source_id
      WHERE fc.entity_id = $1 AND fc.status IN ('extracted', 'verified', 'held')
      ORDER BY fc.id`,
    [e.id],
  );
  const live = await liveFacts(q, e.id);
  // Conflicts are checked against every stored fact, expired ones included:
  // a source that disagrees with a lapsed price is exactly what an editor needs to see.
  const stored = await q<{ id: number; key: string; value: string }>(
    'SELECT id, key, value FROM facts WHERE entity_id = $1 ORDER BY id', [e.id]);
  const result = verifyCandidates({
    entityId: e.id,
    entity: { lat: e.lat, lon: e.lon },
    city: { lat: e.city_lat, lon: e.city_lon, radiusKm: ctx.cityRadiusKm },
    candidates: rows.map((r) => ({
      id: r.id, type: r.type, key: r.key, value: r.value, quote: r.quote, tier: r.tier,
      publisher: r.publisher || PUBLISHER_BY_KIND[r.kind] || new URL(r.url).hostname,
      sourceTitle: r.title, docText: r.text, research: r.kind === 'wikipedia' || r.kind === 'wikivoyage',
    })),
    liveFacts: stored,
    policy: researchPolicyFromEnv(),
  });
  for (const c of result.candidates) {
    await q(
      `UPDATE fact_candidates SET status = $2, confidence = $3, corroboration_count = $4, reasons = $5::jsonb WHERE id = $1`,
      [c.id, c.status, c.confidence, c.corroboration, JSON.stringify(c.reasons)],
    );
  }
  for (const k of result.conflicts) {
    await q(
      `INSERT INTO fact_conflicts (entity_id, key, claims, fingerprint) VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (fingerprint) DO NOTHING`,
      [e.id, k.key, JSON.stringify(k.claims), k.fingerprint],
    );
  }

  // The writer's fact list: live facts first, then checked candidates on keys the page does not have yet.
  const usableLive = live.filter((f) => CONFIDENCE_RANK[f.confidence] >= CONFIDENCE_RANK.medium);
  const liveKeys = new Set(stored.map((f) => f.key));
  const best = new Map<string, { id: number; rank: number; tier: number }>();
  for (const c of result.candidates) {
    const r = rows.find((x) => x.id === c.id)!;
    if (c.status !== 'verified' || !c.confidence || CONFIDENCE_RANK[c.confidence] < CONFIDENCE_RANK.medium) continue;
    if (liveKeys.has(r.key) || NOT_FOR_PROSE.has(r.type)) continue;
    // Hours and prices must be high to appear in prose (G2): a medium one would only fail the page.
    if (KEY_FACT_TYPES.has(r.type) && c.confidence !== 'high') continue;
    const cur = best.get(r.key);
    const rank = CONFIDENCE_RANK[c.confidence];
    // Ties go to the lower id so a re-run builds the same writer input (and so the same job key).
    if (!cur || rank > cur.rank || (rank === cur.rank && (r.tier < cur.tier || (r.tier === cur.tier && c.id < cur.id)))) {
      best.set(r.key, { id: c.id, rank, tier: r.tier });
    }
  }
  const factRefs = [...usableLive.map((f) => `f${f.id}`), ...[...best.values()].map((b) => `c${b.id}`)];
  const summary = {
    verified: result.candidates.filter((c) => c.status === 'verified').length,
    held: result.candidates.filter((c) => c.status === 'held').length,
    rejected: result.candidates.filter((c) => c.status === 'rejected').length,
    conflicts: result.conflicts.length,
    factRefs,
  };
  if (factRefs.length < MIN_WRITER_FACTS) {
    // Not worth a model call: the page could not pass G6 anyway.
    await finishJob(q, job.id, { ...summary, stopped: `only ${factRefs.length} usable facts (need ${MIN_WRITER_FACTS})` });
    return;
  }
  const facts = await resolveFacts(q, factRefs);
  const next = await enqueue(q, {
    targetId: e.id, stage: 'write', input: facts.map((f) => `${f.ref}=${f.value}`), payload: { factRefs }, runId: ctx.runId,
  });
  await finishJob(q, job.id, { ...summary, next: next.id });
}

/* ── write / rewrite (model) ─────────────────────────────────────────────── */

async function versionRow(q: Q, id: number) {
  const [v] = await q<{
    id: number; entity_id: number; answer: string | null; blocks: DraftCopy['blocks']; faqs: DraftCopy['faqs'];
    fact_refs: string[]; rewrite_no: number; status: string; judge: Record<string, unknown> | null;
  }>('SELECT id, entity_id, answer, blocks, faqs, fact_refs, rewrite_no, status, judge FROM page_versions WHERE id = $1', [id]);
  if (!v) throw new Error(`page version ${id} not found`);
  return v;
}

const copyOf = (v: { answer: string | null; blocks: DraftCopy['blocks']; faqs: DraftCopy['faqs'] }): DraftCopy =>
  ({ answer: v.answer ?? '', blocks: v.blocks, faqs: v.faqs });

export async function buildWriteInput(q: Q, jobs: JobRow[]) {
  const entities = [];
  for (const job of jobs) {
    const e = await loadEntity(q, job.target_id);
    let refs = (job.payload.factRefs as string[] | undefined) ?? [];
    let previous: unknown;
    let feedback: string[] | undefined;
    if (job.stage === 'rewrite') {
      const v = await versionRow(q, job.payload.versionId as number);
      refs = v.fact_refs;
      const c = copyOf(v);
      previous = {
        answer: c.answer,
        blocks: c.blocks.map((b) => ({ heading: b.heading, body_md: b.bodyMd, cited_fact_ids: b.citedFactIds })),
        faqs: c.faqs.map((f) => ({ question: f.question, answer: f.answer, cited_fact_ids: f.citedFactIds })),
      };
      feedback = job.payload.feedback as string[];
    }
    const facts = await resolveFacts(q, refs);
    entities.push({
      entity_id: e.id, name: e.name, type: e.type_label, category: e.category, city: e.city_name, state: e.state_name,
      facts: facts.map((f) => ({ ref: f.ref, type: f.type, key: f.key, value: f.value })),
      ...(previous ? { previous, feedback } : {}),
    });
  }
  return { entities };
}

export async function applyWrite(ctx: StageCtx, job: JobRow, reply: WriteReply, model: string, promptVersion: string): Promise<void> {
  const { q } = ctx;
  const item = reply.entities.find((x) => x.entity_id === job.target_id);
  if (!item) { await failJob(q, job.id, 'the reply has no entry for this entity'); return; }
  let refs = (job.payload.factRefs as string[] | undefined) ?? [];
  let rewriteNo = 0;
  let parentId: number | null = null;
  if (job.stage === 'rewrite') {
    const parent = await versionRow(q, job.payload.versionId as number);
    refs = parent.fact_refs;
    rewriteNo = parent.rewrite_no + 1;
    parentId = parent.id;
  }
  const blocks = item.blocks.map((b) => ({ heading: b.heading, bodyMd: b.body_md, citedFactIds: b.cited_fact_ids }));
  const faqs = item.faqs.map((f) => ({ question: f.question, answer: f.answer, citedFactIds: f.cited_fact_ids }));
  const inputHash = hashOf({ job: job.input_hash, stage: job.stage, rewriteNo });
  const ins = await q<{ id: number }>(
    `INSERT INTO page_versions (entity_id, status, answer, blocks, faqs, fact_refs, model, prompt_version, rewrite_no, parent_id, input_hash)
     VALUES ($1, 'draft', $2, $3::jsonb, $4::jsonb, $5::jsonb, $6, $7, $8, $9, $10)
     ON CONFLICT (entity_id, input_hash) DO NOTHING RETURNING id`,
    [job.target_id, item.answer, JSON.stringify(blocks), JSON.stringify(faqs), JSON.stringify(refs), model, promptVersion,
      rewriteNo, parentId, inputHash],
  );
  const versionId = ins[0]?.id
    ?? (await q<{ id: number }>('SELECT id FROM page_versions WHERE entity_id = $1 AND input_hash = $2', [job.target_id, inputHash]))[0]!.id;
  const next = await enqueue(q, { targetId: job.target_id, stage: 'gate', input: { versionId }, payload: { versionId }, runId: ctx.runId });
  await finishJob(q, job.id, { versionId, next: next.id });
}

/* ── gate (code) ─────────────────────────────────────────────────────────── */

export async function gateContext(q: Q, entityId: number, factRefs: string[], cityRadiusKm: number): Promise<GateContext> {
  const e = await loadEntity(q, entityId);
  const facts = await resolveFacts(q, factRefs);
  const entitySources = await q<{ title: string; license: string | null; tier: number; publisher: string | null; url: string | null }>(
    `SELECT s.title, s.license, s.tier, s.publisher, s.url FROM entity_sources es JOIN sources s ON s.id = es.source_id
      WHERE es.entity_id = $1`, [entityId]);
  const cIds = factRefs.filter((r) => r.startsWith('c')).map((r) => Number(r.slice(1)));
  const candDocs = cIds.length ? await q<{ title: string; licence: string; tier: number; kind: string; url: string; publisher: string | null }>(
    `SELECT DISTINCT d.title, d.licence, d.tier, d.kind, d.url, s.publisher FROM fact_candidates fc
       JOIN raw_documents d ON d.id = fc.raw_document_id LEFT JOIN sources s ON s.id = d.source_id
      WHERE fc.id = ANY($1::int[])`, [cIds]) : [];
  const images = await q<{ license: string | null; attribution_text: string | null; role: string }>(
    `SELECT i.license, i.attribution_text, ei.role FROM entity_images ei JOIN images i ON i.id = ei.image_id
      WHERE ei.entity_id = $1 AND i.cleared_at IS NOT NULL`, [entityId]);
  const research = await q<{ licence: string; text: string; url: string }>(
    'SELECT licence, text, url FROM raw_documents WHERE entity_id = $1', [entityId]);
  const conflicts = await q<{ key: string }>(
    `SELECT key FROM fact_conflicts WHERE entity_id = $1 AND status = 'open'`, [entityId]);
  const others = await q<{ id: number; text: string }>(
    `SELECT e.id, CONCAT_WS(' ', e.answer,
              (SELECT string_agg(b.body_md, ' ') FROM content_blocks b WHERE b.entity_id = e.id),
              (SELECT string_agg(f.question || ' ' || f.answer, ' ') FROM faqs f WHERE f.entity_id = e.id)) AS text
       FROM entities e WHERE e.category = $1::category_slug AND e.id <> $2`, [e.category, entityId]);
  const hostOf = (u: string | null) => { try { return u ? new URL(u).hostname : ''; } catch { return ''; } };
  return {
    entity: {
      id: e.id, name: e.name, category: e.category, typeLabel: e.type_label, aliases: e.aliases,
      cityName: e.city_name, stateName: e.state_name, countryName: e.country_name, neighbourhoods: e.neighbourhoods,
      lat: e.lat, lon: e.lon, hasHeroImage: images.some((i) => i.role === 'hero'),
    },
    city: { lat: e.city_lat, lon: e.city_lon, radiusKm: cityRadiusKm },
    facts,
    sources: [
      ...entitySources.map((s) => ({ title: s.title, licence: s.license, tier: s.tier, publisher: s.publisher || hostOf(s.url) || s.title })),
      ...candDocs.map((d) => ({ title: d.title, licence: d.licence, tier: d.tier,
        publisher: d.publisher || PUBLISHER_BY_KIND[d.kind] || hostOf(d.url) })),
    ],
    images: images.map((i) => ({ licence: i.license, attribution: i.attribution_text })),
    research,
    openConflicts: conflicts,
    sameTypeTexts: others.map((o) => ({ entityId: o.id, text: o.text ?? '' })),
    researchFacts: researchPolicyFromEnv().researchCounts,
  };
}

export async function saveScores(q: Q, versionId: number, results: GateResult[]): Promise<void> {
  for (const r of results) {
    await q(
      `INSERT INTO content_scores (page_version_id, gate, passed, critical, score, reasons)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (page_version_id, gate) DO UPDATE
         SET passed = EXCLUDED.passed, critical = EXCLUDED.critical, score = EXCLUDED.score,
             reasons = EXCLUDED.reasons, created_at = NOW()`,
      [versionId, r.gate, r.passed, r.critical, r.score, JSON.stringify(r.reasons)],
    );
  }
}

async function routeNext(ctx: StageCtx, job: JobRow, versionId: number, next: ReturnType<typeof decideNext>) {
  const { q } = ctx;
  if (next.kind === 'judge') {
    return enqueue(q, { targetId: job.target_id, stage: 'judge', input: { versionId }, payload: { versionId }, runId: ctx.runId });
  }
  if (next.kind === 'rewrite') {
    await q(`UPDATE page_versions SET status = 'superseded', outcome = $2 WHERE id = $1`,
      [versionId, `rewritten: ${next.feedback.join(' | ')}`.slice(0, 4000)]);
    return enqueue(q, { targetId: job.target_id, stage: 'rewrite', input: { versionId },
      payload: { versionId, feedback: next.feedback.slice(0, 20) }, runId: ctx.runId });
  }
  return enqueue(q, { targetId: job.target_id, stage: 'queue', input: { versionId },
    payload: { versionId, status: next.status, reasons: next.reasons }, runId: ctx.runId });
}

export async function runGate(ctx: StageCtx, job: JobRow): Promise<void> {
  const { q } = ctx;
  const versionId = job.payload.versionId as number;
  const v = await versionRow(q, versionId);
  const gctx = await gateContext(q, v.entity_id, v.fact_refs, ctx.cityRadiusKm);
  const { results, fixed } = runCodeGates(copyOf(v), gctx);
  // G7 fixes are applied to the stored version; the original is the model's reply, kept in llm_calls output size only.
  await q(`UPDATE page_versions SET answer = $2, blocks = $3::jsonb, faqs = $4::jsonb WHERE id = $1`,
    [versionId, fixed.answer, JSON.stringify(fixed.blocks), JSON.stringify(fixed.faqs)]);
  await saveScores(q, versionId, results);
  const next = await routeNext(ctx, job, versionId, decideNext(results, v.rewrite_no, false));
  await finishJob(q, job.id, { versionId, passed: results.filter((r) => r.passed).map((r) => r.gate), next: next.id });
}

/* ── judge (model) ───────────────────────────────────────────────────────── */

export async function buildJudgeInput(q: Q, jobs: JobRow[]) {
  const entities = [];
  for (const job of jobs) {
    const v = await versionRow(q, job.payload.versionId as number);
    const e = await loadEntity(q, v.entity_id);
    const facts = await resolveFacts(q, v.fact_refs);
    entities.push({
      entity_id: e.id, name: e.name,
      facts: facts.map((f) => ({ ref: f.ref, type: f.type, key: f.key, value: f.value })),
      copy: {
        answer: v.answer,
        blocks: v.blocks.map((b) => ({ heading: b.heading, body_md: b.bodyMd })),
        faqs: v.faqs.map((f) => ({ question: f.question, answer: f.answer })),
      },
    });
  }
  return { entities };
}

export async function applyJudge(ctx: StageCtx, job: JobRow, reply: JudgeReply): Promise<void> {
  const { q } = ctx;
  const item = reply.entities.find((x) => x.entity_id === job.target_id);
  if (!item) { await failJob(q, job.id, 'the reply has no entry for this entity'); return; }
  const versionId = job.payload.versionId as number;
  const v = await versionRow(q, versionId);
  const verdict = {
    usefulness: item.usefulness, editorial: item.editorial,
    contradictions: item.contradictions.map((c) => ({ text: c.text, factRef: c.fact_ref, why: c.why })),
    notes: item.notes,
  };
  await q('UPDATE page_versions SET judge = $2::jsonb WHERE id = $1', [versionId, JSON.stringify(verdict)]);
  const gctx = await gateContext(q, v.entity_id, v.fact_refs, ctx.cityRadiusKm);
  await saveScores(q, versionId, [gateG3(gctx, verdict), ...judgeGates(verdict)]);
  const all = await q<GateResult>(
    `SELECT gate, passed, critical, score, reasons FROM content_scores WHERE page_version_id = $1 ORDER BY gate`, [versionId]);
  const next = await routeNext(ctx, job, versionId, decideNext(all, v.rewrite_no, true));
  await finishJob(q, job.id, { versionId, next: next.id });
}

/* ── queue (code) ────────────────────────────────────────────────────────── */

export async function runQueue(ctx: StageCtx, job: JobRow): Promise<void> {
  const { q } = ctx;
  const versionId = job.payload.versionId as number;
  const status = job.payload.status === 'editor_review' ? 'editor_review' : 'gate_failed';
  const reasons = (job.payload.reasons as string[] | undefined) ?? [];
  const v = await versionRow(q, versionId);
  await q(
    `UPDATE page_versions SET status = 'superseded'
      WHERE entity_id = $1 AND id <> $2 AND status IN ('draft', 'editor_review', 'gate_failed')`,
    [v.entity_id, versionId],
  );
  await q('UPDATE page_versions SET status = $2, outcome = $3 WHERE id = $1',
    [versionId, status, reasons.length ? reasons.join(' | ').slice(0, 4000) : 'all gates passed']);
  // A page that is not live yet waits in review; a live page keeps its current copy until an editor approves.
  await q(`UPDATE entities SET state = 'ai_draft', updated_at = NOW() WHERE id = $1 AND state IN ('draft', 'research')`, [v.entity_id]);
  await finishJob(q, job.id, { versionId, status });
}

export const CODE_HANDLERS = { collect: runCollect, verify: runVerify, gate: runGate, queue: runQueue } as const;
export { CHIP_TYPES };
