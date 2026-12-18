'use server';

import { revalidatePath } from 'next/cache';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { audit, requireRole } from '@/lib/admin-guard';
import { FACT_TYPES, expiryFor, isCarFactType, parseNumeric, type FactTypeKey } from '@/lib/facts';
import { routes } from '@/lib/routes';
import { stateAfterApproval } from '@/lib/city-publish';

/* ===========================================================================
   Pipeline review actions. Same order as app/admin/actions.ts: role check,
   change, audit row. Approving is the ONLY way pipeline output reaches the
   public site, and it needs an editor.
   =========================================================================== */

type Row = Record<string, unknown>;
const rows = async <T extends Row>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

interface VersionRow extends Row {
  id: number; entity_id: number; status: string; answer: string | null;
  blocks: { heading: string; bodyMd: string; citedFactIds: string[] }[];
  faqs: { question: string; answer: string; citedFactIds: string[] }[];
}

const SOURCE_TYPE_BY_KIND: Record<string, string> = {
  wikidata: 'wikidata', official: 'official_site', wikipedia: 'other', wikivoyage: 'other',
};
const PUBLISHER_BY_KIND: Record<string, string> = { wikidata: 'Wikidata', wikipedia: 'Wikipedia', wikivoyage: 'Wikivoyage' };

export async function approveVersion(versionId: number, formData?: FormData) {
  const session = await requireRole('editor');
  const note = String(formData?.get('note') ?? '').slice(0, 1000) || null;

  const result = await db.transaction(async (tx) => {
    const run = async <T extends Row>(q: ReturnType<typeof sql>) => (await tx.execute(q)).rows as T[];
    const [v] = await run<VersionRow>(sql`SELECT * FROM page_versions WHERE id = ${versionId} FOR UPDATE`);
    if (!v) throw new Error('Version not found');
    // A failed critical gate blocks publishing, whatever the reviewer thinks of the prose.
    if (v.status !== 'editor_review') throw new Error(`Only a version in review can be approved (this one is ${v.status})`);
    const [failed] = await run<{ n: number }>(sql`
      SELECT COUNT(*)::int AS n FROM content_scores WHERE page_version_id = ${versionId} AND critical AND NOT passed`);
    if ((failed?.n ?? 0) > 0) throw new Error('A critical gate failed on this version');

    const entityId = v.entity_id;
    const [before] = await run<{ answer: string | null }>(sql`SELECT answer FROM entities WHERE id = ${entityId}`);
    const beforeBlocks = await run(sql`SELECT heading, body_md FROM content_blocks WHERE entity_id = ${entityId} ORDER BY sort_weight, id`);
    const beforeFaqs = await run(sql`SELECT question, answer FROM faqs WHERE entity_id = ${entityId} ORDER BY sort_weight, id`);

    // Cited candidates of a chip type become facts, with their quote kept in fact_sources.
    const cited = new Set([...v.blocks.flatMap((b) => b.citedFactIds), ...v.faqs.flatMap((f) => f.citedFactIds)]);
    const cIds = [...cited].filter((r) => r.startsWith('c')).map((r) => Number(r.slice(1)));
    const refMap = new Map<string, number>();
    for (const r of cited) if (r.startsWith('f')) refMap.set(r, Number(r.slice(1)));
    const promoted: number[] = [];
    for (const cid of cIds) {
      const [c] = await run<{
        id: number; type: string; key: string; value: string; quote: string; confidence: string | null;
        corroboration_count: number; status: string; doc_id: number; source_id: number | null; kind: string;
        url: string; title: string | null; licence: string; tier: number; retrieved_at: Date;
      }>(sql`
        SELECT fc.id, fc.type, fc.key, fc.value, fc.quote, fc.confidence, fc.corroboration_count, fc.status,
               d.id AS doc_id, d.source_id, d.kind, d.url, d.title, d.licence, d.tier, d.retrieved_at
          FROM fact_candidates fc JOIN raw_documents d ON d.id = fc.raw_document_id
         WHERE fc.id = ${cid} AND fc.entity_id = ${entityId}`);
      if (!c || c.status !== 'verified' || !(c.type in FACT_TYPES) || isCarFactType(c.type) || !['high', 'medium'].includes(c.confidence ?? '')) continue;
      const type = c.type as FactTypeKey;
      let sourceId = c.source_id;
      if (!sourceId) {
        const [existing] = await run<{ id: number }>(sql`SELECT id FROM sources WHERE url = ${c.url} LIMIT 1`);
        sourceId = existing?.id ?? (await run<{ id: number }>(sql`
          INSERT INTO sources (title, url, publisher, type, license, tier, content_hash, last_checked_at)
          VALUES (${(c.title ?? c.url).slice(0, 256)}, ${c.url}, ${PUBLISHER_BY_KIND[c.kind] ?? new URL(c.url).hostname},
                  ${SOURCE_TYPE_BY_KIND[c.kind] ?? 'other'}::source_type, ${c.licence}, ${c.tier}, NULL, NOW())
          RETURNING id`))[0]!.id;
      }
      const verifiedAt = new Date();
      const meta = FACT_TYPES[type];
      const ins = await run<{ id: number }>(sql`
        INSERT INTO facts (entity_id, type, key, value, numeric_value, ttl_days, confidence, verified_at, expires_at,
                           editorial_note, corroboration_count)
        VALUES (${entityId}, ${type}::fact_type, ${c.key}, ${c.value}, ${parseNumeric(type, c.value)}, ${meta.ttlDays},
                ${c.confidence}::confidence, ${verifiedAt}, ${expiryFor(verifiedAt, meta.ttlDays)},
                ${`From pipeline candidate c${c.id}`}, ${c.corroboration_count})
        ON CONFLICT (entity_id, key) DO NOTHING RETURNING id`);
      const factId = ins[0]?.id;
      if (!factId) continue;
      await run(sql`
        INSERT INTO fact_sources (fact_id, source_id, quote, retrieved_at) VALUES (${factId}, ${sourceId}, ${c.quote}, ${c.retrieved_at})
        ON CONFLICT DO NOTHING`);
      await run(sql`INSERT INTO entity_sources (entity_id, source_id) VALUES (${entityId}, ${sourceId}) ON CONFLICT DO NOTHING`);
      await run(sql`UPDATE fact_candidates SET status = 'promoted' WHERE id = ${c.id}`);
      refMap.set(`c${c.id}`, factId);
      promoted.push(factId);
    }
    const factIds = (refs: string[]) => refs.map((r) => refMap.get(r)).filter((n): n is number => n != null);

    await run(sql`DELETE FROM content_blocks WHERE entity_id = ${entityId}`);
    for (const [i, b] of v.blocks.entries()) {
      await run(sql`INSERT INTO content_blocks (entity_id, heading, body_md, cited_fact_ids, sort_weight)
                    VALUES (${entityId}, ${b.heading}, ${b.bodyMd}, ${JSON.stringify(factIds(b.citedFactIds))}::jsonb, ${i})`);
    }
    await run(sql`DELETE FROM faqs WHERE entity_id = ${entityId}`);
    for (const [i, f] of v.faqs.entries()) {
      await run(sql`INSERT INTO faqs (entity_id, question, answer, sort_weight) VALUES (${entityId}, ${f.question}, ${f.answer}, ${i})`);
    }
    await run(sql`UPDATE entities SET answer = ${v.answer}, updated_at = NOW(),
                    last_verified_at = (SELECT MAX(verified_at) FROM facts WHERE entity_id = ${entityId}),
                    next_recheck_at = (SELECT MIN(expires_at) FROM facts WHERE entity_id = ${entityId})
                  WHERE id = ${entityId}`);
    // A new entry (wave 0) goes live with its approval only when its city is live;
    // otherwise it waits as `approved` and publishes with the city (/admin/cities).
    const [place] = await run<{ state: string; city_state: string | null }>(sql`
      SELECT e.state::text AS state, c.state::text AS city_state FROM entities e LEFT JOIN cities c ON c.id = e.city_id
       WHERE e.id = ${entityId}`);
    const nextState = place ? stateAfterApproval(place.state, place.city_state) : null;
    if (nextState) await run(sql`UPDATE entities SET state = ${nextState}::editorial_state WHERE id = ${entityId}`);
    await run(sql`UPDATE page_versions SET status = 'approved', reviewed_by = ${session.userId}, reviewed_at = NOW(),
                    review_note = ${note} WHERE id = ${versionId}`);
    return {
      entityId,
      stateChange: nextState ? { from: place!.state, to: nextState } : null,
      before: { answer: before?.answer ?? null, blocks: beforeBlocks, faqs: beforeFaqs },
      after: { versionId, answer: v.answer, blocks: v.blocks.length, faqs: v.faqs.length, promotedFacts: promoted },
    };
  });

  await audit(session.userId, 'version.approve', { table: 'page_versions', id: versionId }, {
    before: result.before, after: { ...result.after, stateChange: result.stateChange }, note: note ?? undefined,
  });
  revalidatePath('/', 'layout');
}

export async function rejectVersion(versionId: number, formData?: FormData) {
  const session = await requireRole('writer');
  const note = String(formData?.get('note') ?? '').slice(0, 1000) || null;
  const [v] = await rows<{ status: string }>(sql`SELECT status FROM page_versions WHERE id = ${versionId}`);
  if (!v) throw new Error('Version not found');
  if (!['editor_review', 'gate_failed'].includes(v.status)) throw new Error(`This version is ${v.status}`);
  await db.execute(sql`UPDATE page_versions SET status = 'rejected', reviewed_by = ${session.userId}, reviewed_at = NOW(),
                         review_note = ${note} WHERE id = ${versionId}`);
  await audit(session.userId, 'version.reject', { table: 'page_versions', id: versionId }, {
    before: { status: v.status }, after: { status: 'rejected' }, note: note ?? undefined,
  });
  revalidatePath(routes.admin.queue());
  revalidatePath(routes.admin.pipeline());
}

export async function retryJob(jobId: number) {
  // A retry spends model calls on the next night run, so it is an editor decision.
  const session = await requireRole('editor');
  const [j] = await rows<{ status: string; last_error: string | null; attempts: number }>(
    sql`SELECT status, last_error, attempts FROM content_jobs WHERE id = ${jobId}`);
  if (!j) throw new Error('Job not found');
  if (j.status !== 'dead' && j.status !== 'failed') throw new Error(`This job is ${j.status}`);
  await db.execute(sql`UPDATE content_jobs SET status = 'queued', attempts = 0, next_run_at = NOW(), updated_at = NOW()
                       WHERE id = ${jobId}`);
  await audit(session.userId, 'job.retry', { table: 'content_jobs', id: jobId }, {
    before: { status: j.status, attempts: j.attempts, lastError: j.last_error }, after: { status: 'queued' },
  });
  revalidatePath(routes.admin.pipeline());
}

const conflictOutcome = z.enum(['resolved', 'dismissed']);

/** A person settles a disagreement; the facts themselves are fixed in the entity editor. */
export async function closeConflict(conflictId: number, outcome: string, formData?: FormData) {
  const session = await requireRole('editor');
  const status = conflictOutcome.parse(outcome);
  const note = String(formData?.get('note') ?? '').slice(0, 1000) || null;
  const [c] = await rows<{ status: string }>(sql`SELECT status FROM fact_conflicts WHERE id = ${conflictId}`);
  if (!c) throw new Error('Conflict not found');
  await db.execute(sql`UPDATE fact_conflicts SET status = ${status}, resolved_by = ${session.userId}, resolved_at = NOW(),
                       note = ${note} WHERE id = ${conflictId}`);
  await audit(session.userId, `conflict.${status}`, { table: 'fact_conflicts', id: conflictId }, {
    before: { status: c.status }, after: { status }, note: note ?? undefined,
  });
  revalidatePath(routes.admin.pipeline());
}
