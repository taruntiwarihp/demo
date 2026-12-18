/**
 * Which entries a night run starts (runner.ts pickTargets), against a
 * throwaway copy of the live database in a transaction that is rolled back.
 * Runs in the app image via scripts/pipeline-selftest.sh. No model is called.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { enqueue, type Q } from '../../src/pipeline/jobs.ts';
import { pickTargets } from '../../src/pipeline/runner.ts';

const url = process.env.DATABASE_URL ?? '';
if (!url || /\/wandergrid(\?|$)/.test(url)) throw new Error('refusing: DATABASE_URL must be a throwaway copy');

const client = new pg.Client({ connectionString: url });
const q: Q = async <T,>(text: string, params?: unknown[]) => (await client.query(text, params as unknown[])).rows as T[];
const CYCLE = 'selftest-targets';
let cityA = 0;
let cityB = 0;

before(async () => {
  await client.connect();
  await client.query('BEGIN');
  // Only the rows this test makes are candidates: everything else is put out of reach for the transaction.
  await client.query(`UPDATE entities SET state = 'archived' WHERE state IN ('published', 'draft', 'research', 'needs_recheck')`);
  // Two India stub cities: since wave 1 the country decides the interleave, so the city must be pinned to India.
  const cs = await q<{ id: number; state_id: number }>(
    `SELECT c.id, c.state_id FROM cities c JOIN states s ON s.id = c.state_id JOIN countries co ON co.id = s.country_id
      WHERE c.state = 'draft' AND co.slug = 'india' ORDER BY c.id LIMIT 2`);
  assert.equal(cs.length, 2, 'the copy has two India stub cities');
  [cityA, cityB] = [cs[0]!.id, cs[1]!.id];
  // City A has five new places, city B two; one published page in A.
  const add = (city: number, name: string, pop: number, state = 'research') => q(
    `INSERT INTO entities (city_id, category, slug, name, type_key, type_label, state, popularity)
     VALUES ($1, 'places', $2, $2, 'fort', 'Fort', $3::editorial_state, $4)`, [city, `selftest-${name}`, state, pop]);
  for (const [i, n] of ['a1', 'a2', 'a3', 'a4', 'a5'].entries()) await add(cityA, n, 50 - i);
  await add(cityB, 'b1', 5);
  await add(cityB, 'b2', 4);
  await add(cityA, 'a-live', 999, 'published');
});

after(async () => {
  await client.query('ROLLBACK');
  await client.end();
});

const names = async (ids: number[]) => {
  const r = await q<{ id: number; name: string }>('SELECT id, name FROM entities WHERE id = ANY($1::int[])', [ids]);
  const m = new Map(r.map((x) => [x.id, x.name.replace('selftest-', '')]));
  return ids.map((id) => m.get(id));
};

test('fair across cities: the best of each city before the second of any; live pages last', async () => {
  const picked = await names(await pickTargets(q, 8, CYCLE));
  assert.deepEqual(picked.slice(0, 2).sort(), ['a1', 'b1']);
  assert.deepEqual(picked.slice(2, 4).sort(), ['a2', 'b2']);
  assert.deepEqual(picked.slice(4, 7), ['a3', 'a4', 'a5']);
  assert.equal(picked[7], 'a-live');
});

test('an entry already started in this cycle is not picked again (its slot is not wasted)', async () => {
  const first = await pickTargets(q, 2, CYCLE);
  for (const id of first) await enqueue(q, { targetId: id, stage: 'collect', input: { cycle: CYCLE } });
  const next = await names(await pickTargets(q, 2, CYCLE));
  assert.deepEqual(next.sort(), ['a2', 'b2']);
});

test('wave 1: about two India entries for every entry abroad, both queues fair', async () => {
  const [th] = await q<{ id: number }>(
    `SELECT c.id FROM cities c JOIN states s ON s.id = c.state_id JOIN countries co ON co.id = s.country_id
      WHERE co.slug = 'thailand' AND c.state = 'draft' ORDER BY c.population DESC NULLS LAST, c.id LIMIT 1`);
  assert.ok(th, 'the copy has a Thai stub city');
  for (const [i, n] of ['t1', 't2', 't3', 't4'].entries()) {
    await q(`INSERT INTO entities (city_id, category, slug, name, type_key, type_label, state, popularity)
             VALUES ($1, 'places', $2, $2, 'temple', 'Temple', 'research', $3)`, [th!.id, `selftest-${n}`, 40 - i]);
  }
  const picked = await names(await pickTargets(q, 9, 'selftest-wave1', 2));
  // India drafts a1 b1 a2 b2 a3 a4 a5 (fair as before), Thai t1..t4: I I T I I T I I T.
  assert.deepEqual(picked.map((n) => (n!.startsWith('t') ? 'T' : 'I')).join(''), 'IITIITIIT');
  assert.deepEqual(picked.filter((n) => n!.startsWith('t')), ['t1', 't2', 't3']);
  // When India's drafts run out the rest comes from abroad; rewrites of live pages stay last.
  const wide = await names(await pickTargets(q, 12, 'selftest-wave1', 2));
  assert.deepEqual(wide.slice(9), ['a5', 't4', 'a-live']);
});
