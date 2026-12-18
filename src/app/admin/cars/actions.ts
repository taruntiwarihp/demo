'use server';

import { revalidatePath } from 'next/cache';
import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { audit, requireRole } from '@/lib/admin-guard';
import { FACT_TYPES, expiryFor, isCarFactType } from '@/lib/facts';
import { carPublishGate } from '@/lib/cars-publish';
import { invalidateCarsCache } from '@/lib/queries';
import { routes } from '@/lib/routes';
import { carSlug, rupeesIn } from '@/pipeline/cars-verify';

/* ===========================================================================
   /admin/cars review actions (Phase 6). Role check, change, audit row, like
   every CMS action. Approving a spec is the ONLY way a car spec reaches
   `facts`, and publishing a model is the only way it reaches the site; both
   need an editor. The pipeline never calls these.
   =========================================================================== */

type Row = Record<string, unknown>;

interface CandRow extends Row {
  id: number; model_id: number; variant_name: string; type: string; key: string; value: string;
  numeric_value: number | null; unit: string | null; qualifier: string | null; quote: string; status: string;
  doc_url: string; doc_title: string | null; doc_publisher: string | null; doc_tier: number; retrieved_at: Date;
  market_country_id: number | null; brand_name: string;
}

function done(modelId: number) {
  invalidateCarsCache();
  revalidatePath(routes.admin.car(modelId));
  revalidatePath(routes.admin.cars());
  revalidatePath(routes.cars(), 'layout');
}

export async function approveCarSpec(candidateId: number, formData?: FormData) {
  const session = await requireRole('editor');
  const note = String(formData?.get('note') ?? '').slice(0, 1000) || null;
  const result = await db.transaction(async (tx) => {
    const run = async <T extends Row>(q: ReturnType<typeof sql>) => (await tx.execute(q)).rows as T[];
    const [c] = await run<CandRow>(sql`
      SELECT c.*, d.url AS doc_url, d.title AS doc_title, d.publisher AS doc_publisher, d.tier AS doc_tier, d.retrieved_at,
             m.market_country_id, b.name AS brand_name
        FROM car_spec_candidates c
        JOIN car_documents d ON d.id = c.document_id
        JOIN car_models m ON m.id = c.model_id
        JOIN car_brands b ON b.id = m.brand_id
       WHERE c.id = ${candidateId} FOR UPDATE OF c`);
    if (!c) throw new Error('Spec not found');
    // A claim that failed a code check (quote, unit, range, test cycle) cannot be approved.
    if (!['verified', 'held'].includes(c.status)) throw new Error(`Only a checked spec can be approved (this one is ${c.status})`);
    if (!isCarFactType(c.type)) throw new Error(`Unknown car spec type ${c.type}`);
    const ttl = FACT_TYPES[c.type].ttlDays;
    const verifiedAt = new Date(c.retrieved_at);

    let variantId: number | null = null;
    if (c.variant_name) {
      const [v] = await run<{ id: number }>(sql`
        INSERT INTO car_variants (model_id, slug, name, state) VALUES (${c.model_id}, ${carSlug(c.variant_name) || 'variant'}, ${c.variant_name}, 'approved')
        ON CONFLICT (model_id, slug) DO UPDATE SET name = car_variants.name RETURNING id`);
      variantId = v!.id;
    }
    let [src] = await run<{ id: number }>(sql`SELECT id FROM sources WHERE url = ${c.doc_url} ORDER BY id LIMIT 1`);
    if (!src) {
      [src] = await run<{ id: number }>(sql`
        INSERT INTO sources (title, url, publisher, type, license, tier, last_verified_at, last_checked_at)
        VALUES (${(c.doc_title ?? c.doc_url).slice(0, 256)}, ${c.doc_url}, ${c.doc_publisher ?? c.brand_name}, 'official_site',
                'Manufacturer page (facts only, no text reused)', ${c.doc_tier}, ${verifiedAt}, ${verifiedAt})
        RETURNING id`);
    }
    const [before] = await run<Row>(sql`
      SELECT id, value, qualifier, verified_at FROM facts
       WHERE car_model_id = ${c.model_id} AND COALESCE(car_variant_id, 0) = ${variantId ?? 0} AND key = ${c.key}`);
    const [fact] = await run<{ id: number }>(sql`
      INSERT INTO facts (car_model_id, car_variant_id, type, key, value, numeric_value, unit, qualifier, ttl_days, confidence,
                         verified_at, expires_at, corroboration_count, editorial_note)
      VALUES (${c.model_id}, ${variantId}, ${c.type}::fact_type, ${c.key}, ${c.value}, ${c.numeric_value}, ${c.unit}, ${c.qualifier},
              ${ttl}, 'high', ${verifiedAt}, ${expiryFor(verifiedAt, ttl)}, 1, ${note})
      ON CONFLICT (car_model_id, COALESCE(car_variant_id, 0), key) WHERE car_model_id IS NOT NULL
      DO UPDATE SET type = EXCLUDED.type, value = EXCLUDED.value, numeric_value = EXCLUDED.numeric_value, unit = EXCLUDED.unit,
                    qualifier = EXCLUDED.qualifier, ttl_days = EXCLUDED.ttl_days, confidence = 'high',
                    verified_at = EXCLUDED.verified_at, expires_at = EXCLUDED.expires_at, editorial_note = EXCLUDED.editorial_note
      RETURNING id`);
    await run(sql`DELETE FROM fact_sources WHERE fact_id = ${fact!.id}`);
    await run(sql`INSERT INTO fact_sources (fact_id, source_id, claim_scope, quote, retrieved_at)
                  VALUES (${fact!.id}, ${src!.id}, ${c.variant_name || 'all versions'}, ${c.quote}, ${verifiedAt})`);
    if (c.type === 'price_range') {
      const amounts = rupeesIn(c.value);
      const [india] = await run<{ id: number }>(sql`SELECT id FROM countries WHERE slug = 'india'`);
      await run(sql`DELETE FROM car_market_availability WHERE fact_id = ${fact!.id}`);
      await run(sql`INSERT INTO car_market_availability (model_id, variant_id, country_id, price_min, price_max, currency, fact_id)
                    VALUES (${c.model_id}, ${variantId}, ${c.market_country_id ?? india!.id},
                            ${amounts.length ? Math.min(...amounts) : null}, ${amounts.length ? Math.max(...amounts) : null}, 'INR', ${fact!.id})`);
    }
    await run(sql`UPDATE car_spec_candidates SET status = 'approved', fact_id = ${fact!.id}, reviewed_by = ${session.userId},
                    reviewed_at = NOW(), review_note = ${note} WHERE id = ${c.id}`);
    // The other claims for the same spec are settled by this choice.
    await run(sql`UPDATE car_spec_candidates SET status = 'dismissed', reviewed_by = ${session.userId}, reviewed_at = NOW(),
                    review_note = ${`another value approved (#${c.id})`}
                  WHERE model_id = ${c.model_id} AND variant_name = ${c.variant_name} AND key = ${c.key}
                    AND id <> ${c.id} AND status IN ('verified', 'held')`);
    return { modelId: c.model_id, factId: fact!.id, before: before ?? null, after: { value: c.value, qualifier: c.qualifier, variant: c.variant_name } };
  });
  await audit(session.userId, 'car_spec.approve', { table: 'car_spec_candidates', id: candidateId }, {
    before: result.before, after: { ...result.after, factId: result.factId }, note: note ?? undefined,
  });
  done(result.modelId);
}

export async function rejectCarSpec(candidateId: number, formData?: FormData) {
  const session = await requireRole('editor');
  const note = String(formData?.get('note') ?? '').slice(0, 1000) || null;
  const [c] = (await db.execute(sql`SELECT id, model_id, status FROM car_spec_candidates WHERE id = ${candidateId}`)).rows as { id: number; model_id: number; status: string }[];
  if (!c) throw new Error('Spec not found');
  if (c.status === 'approved') throw new Error('An approved spec is changed by approving another value');
  await db.execute(sql`UPDATE car_spec_candidates SET status = 'dismissed', reviewed_by = ${session.userId}, reviewed_at = NOW(),
                         review_note = ${note ?? 'rejected by editor'} WHERE id = ${candidateId}`);
  await audit(session.userId, 'car_spec.reject', { table: 'car_spec_candidates', id: candidateId }, { before: { status: c.status }, note: note ?? undefined });
  done(c.model_id);
}

export async function setCarModelPublished(modelId: number, publish: boolean) {
  const session = await requireRole('editor');
  const [m] = (await db.execute(sql`SELECT id, brand_id, state::text AS state FROM car_models WHERE id = ${modelId}`)).rows as { id: number; brand_id: number; state: string }[];
  if (!m) throw new Error('Model not found');
  if (publish) {
    const fs = (await db.execute(sql`SELECT type::text AS type, qualifier, expires_at FROM facts WHERE car_model_id = ${modelId} AND confidence <> 'low'`)).rows as { type: string; qualifier: string | null; expires_at: Date }[];
    const gate = carPublishGate(fs.map((f) => ({ type: f.type, qualifier: f.qualifier, expiresAt: new Date(f.expires_at) })));
    if (!gate.ok) throw new Error(`Not ready: ${gate.reasons.join('; ')}`);
    await db.execute(sql`UPDATE car_models SET state = 'published', published_at = COALESCE(published_at, NOW()), updated_at = NOW() WHERE id = ${modelId}`);
    await db.execute(sql`UPDATE car_brands SET state = 'published', updated_at = NOW() WHERE id = ${m.brand_id} AND state <> 'published'`);
  } else {
    await db.execute(sql`UPDATE car_models SET state = 'editor_review', updated_at = NOW() WHERE id = ${modelId}`);
  }
  await audit(session.userId, publish ? 'car_model.publish' : 'car_model.unpublish', { table: 'car_models', id: modelId }, {
    before: { state: m.state }, after: { state: publish ? 'published' : 'editor_review' },
  });
  done(modelId);
}

export async function setCarBodyType(modelId: number, formData: FormData) {
  const session = await requireRole('editor');
  const body = String(formData.get('body') ?? '').trim().toLowerCase();
  if (body && !['hatchback', 'sedan', 'suv', 'mpv', 'coupe', 'roadster', 'crossover'].includes(body)) throw new Error('Unknown body type');
  await db.execute(sql`UPDATE car_models SET body_type = ${body || null}, updated_at = NOW() WHERE id = ${modelId}`);
  await audit(session.userId, 'car_model.body_type', { table: 'car_models', id: modelId }, { after: { bodyType: body || null } });
  done(modelId);
}
