/**
 * Pipeline tests that need Postgres and zod. They run inside the app image
 * (scripts/pipeline-selftest.sh), against a STAGING database, inside one
 * transaction that is always rolled back: nothing they write survives.
 * No model is called.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { enqueue, failJob, type JobRow, type Q } from '../../src/pipeline/jobs.ts';
import { applyWrite, insertCandidate, runVerify, saveScores, storeDoc } from '../../src/pipeline/stages.ts';
import { ExtractReply, JudgeReply, WriteReply, parseReply } from '../../src/pipeline/schemas.ts';
import { hashOf } from '../../src/pipeline/text.ts';

const url = process.env.DATABASE_URL ?? '';
if (!url || /\/wandergrid(\?|$)/.test(url)) throw new Error('refusing: DATABASE_URL must be a staging database');

const client = new pg.Client({ connectionString: url });
const q: Q = async <T,>(text: string, params?: unknown[]) => (await client.query(text, params as unknown[])).rows as T[];
const count = async (sql: string, params: unknown[] = []) => (await q<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${sql}`, params))[0]!.n;
let entityId = 0;
let snapshot = '';

async function liveSnapshot(id: number) {
  const r = await q<{ s: string }>(
    `SELECT md5(CONCAT_WS('|', (SELECT answer FROM entities WHERE id = $1),
       (SELECT string_agg(heading || body_md, '|' ORDER BY id) FROM content_blocks WHERE entity_id = $1),
       (SELECT string_agg(question || answer, '|' ORDER BY id) FROM faqs WHERE entity_id = $1),
       (SELECT string_agg(key || value || confidence, '|' ORDER BY id) FROM facts WHERE entity_id = $1))) AS s`, [id]);
  return r[0]!.s;
}

before(async () => {
  await client.connect();
  await client.query('BEGIN');
  const [e] = await q<{ id: number }>(`SELECT id FROM entities WHERE state = 'published' ORDER BY id LIMIT 1`);
  assert.ok(e, 'staging has a published entity');
  entityId = e.id;
  snapshot = await liveSnapshot(entityId);
});

after(async () => {
  await client.query('ROLLBACK');
  await client.end();
});

test('enqueue: the same target, stage and input is one job', async () => {
  const a = await enqueue(q, { targetId: entityId, stage: 'collect', input: { cycle: 'selftest' } });
  const b = await enqueue(q, { targetId: entityId, stage: 'collect', input: { cycle: 'selftest' } });
  assert.equal(a.created, true);
  assert.equal(b.created, false);
  assert.equal(a.id, b.id);
  assert.equal(await count(`content_jobs WHERE target_id = $1 AND stage = 'collect' AND payload = '{}'::jsonb AND input_hash = $2`,
    [entityId, hashOf({ cycle: 'selftest' })]), 1);
});

test('failures back off and the third makes the job dead', async () => {
  const j = await enqueue(q, { targetId: entityId, stage: 'collect', input: { cycle: 'selftest-fail' } });
  assert.equal(await failJob(q, j.id, 'one'), 'failed');
  assert.equal(await failJob(q, j.id, 'two'), 'failed');
  assert.equal(await failJob(q, j.id, 'three'), 'dead');
});

test('documents, candidates, verify, versions and scores do not duplicate on a re-run', async () => {
  const doc = { kind: 'official' as const, url: 'https://example.gov.in/selftest', title: 'Selftest', licence: 'Official',
    researchOnly: false, text: 'Entry fee: ₹999 for Indian citizens. Open daily from 8:00 to 17:30.', contentHash: 'selftest-hash', tier: 2 };
  const d1 = await storeDoc(q, entityId, doc);
  const d2 = await storeDoc(q, entityId, doc);
  assert.equal(d1, d2);

  const live = await q<{ key: string }>(`SELECT key FROM facts WHERE entity_id = $1 AND type = 'price' LIMIT 1`, [entityId]);
  const key = live[0]?.key ?? 'entry';
  const cand = { type: 'price', key, value: '₹999 Indian', quote: 'Entry fee: ₹999 for Indian citizens.' };
  const c1 = await insertCandidate(q, entityId, d1, 2, cand, 'selftest');
  const c2 = await insertCandidate(q, entityId, d1, 2, cand, 'selftest');
  assert.ok(c1);
  assert.equal(c2, null);

  const job = (id: number, stage: string, payload: Record<string, unknown> = {}): JobRow =>
    ({ id, target_type: 'entity', target_id: entityId, stage: stage as JobRow['stage'], status: 'running', attempts: 0,
      input_hash: 'selftest', payload, request_id: null });
  const ctx = { q, runId: null, cityRadiusKm: 40 };
  const v1 = await enqueue(q, { targetId: entityId, stage: 'verify', input: 'selftest-verify' });
  await runVerify(ctx, job(v1.id, 'verify'));
  const conflicts = await count(`fact_conflicts WHERE entity_id = $1`, [entityId]);
  const writes = await count(`content_jobs WHERE target_id = $1 AND stage = 'write'`, [entityId]);
  await runVerify(ctx, job(v1.id, 'verify'));
  assert.equal(await count(`fact_conflicts WHERE entity_id = $1`, [entityId]), conflicts, 'a second verify adds no conflict');
  assert.equal(await count(`content_jobs WHERE target_id = $1 AND stage = 'write'`, [entityId]), writes, 'nor a second write job');
  if (live[0]) {
    const [c] = await q<{ status: string }>('SELECT status FROM fact_candidates WHERE id = $1', [c1]);
    assert.equal(c!.status, 'held', 'a price that disagrees with the live fact is held');
  }

  const reply = parseReply(WriteReply, JSON.stringify({ entities: [{ entity_id: entityId, answer: 'Selftest answer.',
    blocks: [{ heading: 'What it is', body_md: 'Selftest body.', cited_fact_ids: [] }], faqs: [] }] }));
  const w = await enqueue(q, { targetId: entityId, stage: 'write', input: 'selftest-write', payload: { factRefs: [] } });
  await applyWrite(ctx, job(w.id, 'write', { factRefs: [] }), reply, 'sonnet', 'write-test');
  await applyWrite(ctx, job(w.id, 'write', { factRefs: [] }), reply, 'sonnet', 'write-test');
  const versions = await q<{ id: number }>(`SELECT id FROM page_versions WHERE entity_id = $1 AND prompt_version = 'write-test'`, [entityId]);
  assert.equal(versions.length, 1, 'one version for one write input');
  assert.equal(await count(`content_jobs WHERE target_id = $1 AND stage = 'gate' AND payload->>'versionId' = $2`,
    [entityId, String(versions[0]!.id)]), 1);

  const res = [{ gate: 'G1' as const, passed: true, critical: true, score: null, reasons: [] }];
  await saveScores(q, versions[0]!.id, res);
  await saveScores(q, versions[0]!.id, res);
  assert.equal(await count('content_scores WHERE page_version_id = $1', [versions[0]!.id]), 1);

  assert.equal(await liveSnapshot(entityId), snapshot, 'the live page is untouched by every pipeline stage');
});

test('replies that do not fit the schema are refused', () => {
  const ok = parseReply(ExtractReply, 'Here you go:\n```json\n{"entities":[{"entity_id":1,"facts":[{"doc_id":2,"type":"history","key":"built_year","value":"Built in 1592","quote":"It was built in 1592."}]}]}\n```');
  assert.equal(ok.entities[0]!.facts[0]!.key, 'built_year');
  assert.throws(() => parseReply(ExtractReply, '{"entities":[{"entity_id":1,"facts":[{"doc_id":2,"type":"x","key":"Bad Key","value":"v","quote":"long enough quote"}]}]}'), /schema/);
  assert.throws(() => parseReply(WriteReply, '{"entities":[{"entity_id":1,"answer":"a","blocks":[{"heading":"h","body_md":"b","cited_fact_ids":["x1"]}],"faqs":[]}]}'), /schema/);
  assert.throws(() => parseReply(JudgeReply, '{"entities":[{"entity_id":1,"usefulness":9,"editorial":4,"contradictions":[],"notes":[]}]}'), /schema/);
  assert.throws(() => parseReply(JudgeReply, 'no json here'), /no JSON/);
});
