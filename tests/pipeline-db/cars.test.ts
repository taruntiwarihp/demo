/**
 * Phase 6 car stages against a STAGING database (scripts/pipeline-selftest.sh),
 * inside one transaction that is always rolled back. No model is called and
 * no real site is fetched: a fake fetcher plays the manufacturer's site.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { enqueue, type JobRow, type Q } from '../../src/pipeline/jobs.ts';
import type { StageCtx } from '../../src/pipeline/stages.ts';
import { applyCarExtract, enqueueCarCollect, runCarCollect, runCarQueue, runCarVerify } from '../../src/pipeline/cars-stages.ts';

const url = process.env.DATABASE_URL ?? '';
if (!url || /\/wandergrid(\?|$)/.test(url)) throw new Error('refusing: DATABASE_URL must be a staging database');

const client = new pg.Client({ connectionString: url });
const q: Q = async <T,>(text: string, params?: unknown[]) => (await client.query(text, params as unknown[])).rows as T[];
const count = async (sql: string, params: unknown[] = []) => (await q<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${sql}`, params))[0]!.n;

const PAGE = `<html><body><nav>Home Models Dealers</nav><h1>ZZ EV</h1>
<p>${'The ZZ EV is an electric SUV made for city and highway driving. '.repeat(6)}</p>
<a href="/zz-ev/specifications">Specifications</a></body></html>`;
const SPEC = `<html><body><h1>ZZ EV specifications</h1>
<p>Battery capacity 45 kWh. Claimed range (MIDC P1+P2) 489 km. DC fast charging 60 kW.</p>
<p>Ex-showroom price ₹13.99 lakh to ₹17.49 lakh. Seating 5. Boot space 350 L.</p>
<p>${'Every figure on this page is from the manufacturer. '.repeat(5)}</p></body></html>`;
const hits: string[] = [];
const fakeFetch = (async (u: string | URL) => {
  const s = String(u);
  hits.push(s);
  if (s.endsWith('/robots.txt')) return new Response('User-agent: *\nDisallow: /private\n', { status: 200 });
  if (s === 'https://maker.test/zz-ev') return new Response(PAGE, { status: 200 });
  if (s === 'https://maker.test/zz-ev/specifications') return new Response(SPEC, { status: 200 });
  return new Response('not found', { status: 404 });
}) as typeof fetch;

const ctx = (): StageCtx => ({ q, runId: null, fetcher: fakeFetch, cityRadiusKm: 0 });
const jobRow = async (id: number) => (await q<JobRow>('SELECT * FROM content_jobs WHERE id = $1', [id]))[0]!;
let brandId = 0;
let modelId = 0;
let factsBefore = 0;

before(async () => {
  await client.connect();
  await client.query('BEGIN');
  [{ id: brandId }] = await q<{ id: number }>(`INSERT INTO car_brands (slug, name) VALUES ('zz-selftest', 'ZZ Selftest') RETURNING id`);
  [{ id: modelId }] = await q<{ id: number }>(
    `INSERT INTO car_models (brand_id, slug, name, official_url) VALUES ($1, 'zz-ev', 'ZZ EV', 'https://maker.test/zz-ev') RETURNING id`, [brandId]);
  factsBefore = await count('facts');
});

after(async () => {
  await client.query('ROLLBACK');
  await client.end();
});

test('car_collect reads the official page and its spec page, once per cycle', async () => {
  assert.equal(await enqueueCarCollect(q, [modelId], 'selftest', null), 1);
  assert.equal(await enqueueCarCollect(q, [modelId], 'selftest', null), 0);
  const [j] = await q<{ id: number }>(`SELECT id FROM content_jobs WHERE target_type = 'car_model' AND target_id = $1 AND stage = 'car_collect'`, [modelId]);
  await runCarCollect(ctx(), await jobRow(j!.id));
  assert.ok(hits.includes('https://maker.test/robots.txt'));
  assert.equal(await count('car_documents WHERE model_id = $1', [modelId]), 2);
  assert.equal(await count(`content_jobs WHERE target_id = $1 AND target_type = 'car_model' AND stage = 'car_extract'`, [modelId]), 1);
});

test('extract → verify → queue: checked claims wait for the editor, nothing reaches facts', async () => {
  const [ex] = await q<{ id: number }>(`SELECT id FROM content_jobs WHERE target_id = $1 AND target_type = 'car_model' AND stage = 'car_extract'`, [modelId]);
  const job = await jobRow(ex!.id);
  const docs = (job.payload.docIds as number[]);
  const specDoc = (await q<{ id: number }>(`SELECT id FROM car_documents WHERE model_id = $1 AND url LIKE '%specifications'`, [modelId]))[0]!.id;
  assert.ok(docs.includes(specDoc));
  const reply = { models: [{ model_id: modelId, specs: [
    { doc_id: specDoc, variant: '', type: 'range_km', key: 'range_km', value: '489 km', qualifier: 'MIDC', quote: 'Claimed range (MIDC P1+P2) 489 km' },
    { doc_id: specDoc, variant: '', type: 'battery_kwh', key: 'battery_kwh', value: '45 kWh', qualifier: '', quote: 'Battery capacity 45 kWh' },
    { doc_id: specDoc, variant: '', type: 'price_range', key: 'price_range', value: '₹13.99 lakh – ₹17.49 lakh', qualifier: 'ex-showroom', quote: 'Ex-showroom price ₹13.99 lakh to ₹17.49 lakh' },
    // Invented: the page never says this.
    { doc_id: specDoc, variant: '', type: 'torque_nm', key: 'torque_nm', value: '250 Nm', qualifier: '', quote: 'Maximum torque of 250 Nm' },
    // A document the job never sent: dropped.
    { doc_id: 999_999_999, variant: '', type: 'seats', key: 'seats', value: '5 seats', qualifier: '', quote: 'Seating 5 for all' },
  ] }] };
  await applyCarExtract(ctx(), job, reply, 'selftest', 'car-extract-v1');
  await applyCarExtract(ctx(), job, reply, 'selftest', 'car-extract-v1');
  assert.equal(await count('car_spec_candidates WHERE model_id = $1', [modelId]), 4);

  const [v] = await q<{ id: number }>(`SELECT id FROM content_jobs WHERE target_id = $1 AND target_type = 'car_model' AND stage = 'car_verify'`, [modelId]);
  await runCarVerify(ctx(), await jobRow(v!.id));
  const st = Object.fromEntries((await q<{ type: string; status: string }>('SELECT type, status FROM car_spec_candidates WHERE model_id = $1', [modelId])).map((r) => [r.type, r.status]));
  assert.deepEqual(st, { range_km: 'verified', battery_kwh: 'verified', price_range: 'verified', torque_nm: 'rejected' });

  const [qj] = await q<{ id: number }>(`SELECT id FROM content_jobs WHERE target_id = $1 AND target_type = 'car_model' AND stage = 'car_queue'`, [modelId]);
  await runCarQueue(ctx(), await jobRow(qj!.id));
  const [m] = await q<{ state: string }>('SELECT state::text FROM car_models WHERE id = $1', [modelId]);
  assert.equal(m!.state, 'editor_review');
  assert.equal(await count('facts'), factsBefore, 'the pipeline never writes facts');
});

test('robots.txt and aggregator sites are respected', async () => {
  const [{ id: blocked }] = await q<{ id: number }>(
    `INSERT INTO car_models (brand_id, slug, name, official_url) VALUES ($1, 'zz-private', 'ZZ Private', 'https://maker.test/private/zz') RETURNING id`, [brandId]);
  const [{ id: agg }] = await q<{ id: number }>(
    `INSERT INTO car_models (brand_id, slug, name, official_url) VALUES ($1, 'zz-agg', 'ZZ Agg', 'https://www.cardekho.com/zz') RETURNING id`, [brandId]);
  for (const id of [blocked, agg]) {
    const e = await enqueue(q, { targetType: 'car_model', targetId: id, stage: 'car_collect', input: { cycle: 'selftest' } });
    await runCarCollect(ctx(), await jobRow(e.id));
  }
  assert.ok(!hits.some((h) => h.includes('/private/') || h.includes('cardekho')));
  const notes = await q<{ id: number; last_collect_note: string }>('SELECT id, last_collect_note FROM car_models WHERE id = ANY($1::int[])', [[blocked, agg]]);
  assert.match(notes.find((n) => n.id === blocked)!.last_collect_note, /robots\.txt/);
  assert.match(notes.find((n) => n.id === agg)!.last_collect_note, /never read/);
  assert.equal(await count('car_documents WHERE model_id = ANY($1::int[])', [[blocked, agg]]), 0);
});
