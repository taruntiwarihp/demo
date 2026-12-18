import 'server-only';
import { sql } from 'drizzle-orm';
import { db } from '@/db';

/* Reads for /admin/cars (Phase 6). Admin only: drafts and rejected claims live here. */

type Row = Record<string, unknown>;
const rows = async <T extends Row>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

export interface CarModelAdminRow extends Row {
  id: number; brand: string; name: string; brand_slug: string; slug: string; state: string; official_url: string;
  body_type: string | null; last_collected_at: Date | null; last_collect_note: string | null;
  verified: number; held: number; rejected: number; approved: number; dismissed: number; live_facts: number;
}

export async function carModelsOverview(): Promise<CarModelAdminRow[]> {
  return rows<CarModelAdminRow>(sql`
    SELECT m.id, b.name AS brand, m.name, b.slug AS brand_slug, m.slug, m.state::text AS state, m.official_url, m.body_type,
           m.last_collected_at, m.last_collect_note,
           COUNT(c.id) FILTER (WHERE c.status = 'verified')::int AS verified,
           COUNT(c.id) FILTER (WHERE c.status = 'held')::int AS held,
           COUNT(c.id) FILTER (WHERE c.status = 'rejected')::int AS rejected,
           COUNT(c.id) FILTER (WHERE c.status = 'approved')::int AS approved,
           COUNT(c.id) FILTER (WHERE c.status = 'dismissed')::int AS dismissed,
           (SELECT COUNT(*)::int FROM facts f WHERE f.car_model_id = m.id AND f.expires_at > NOW()) AS live_facts
      FROM car_models m JOIN car_brands b ON b.id = m.brand_id
      LEFT JOIN car_spec_candidates c ON c.model_id = m.id
     GROUP BY m.id, b.name, b.slug
     ORDER BY (COUNT(c.id) FILTER (WHERE c.status IN ('verified', 'held')) > 0) DESC, b.name, m.name`);
}

export interface CarCandidateAdminRow extends Row {
  id: number; variant_name: string; type: string; key: string; value: string; qualifier: string | null; unit: string | null;
  quote: string; status: string; reasons: string[]; review_note: string | null; doc_url: string; doc_title: string | null;
  retrieved_at: Date; extracted_by: string; fact_id: number | null;
}

export async function carModelReview(id: number) {
  const [model] = await rows<CarModelAdminRow>(sql`
    SELECT m.id, b.name AS brand, m.name, b.slug AS brand_slug, m.slug, m.state::text AS state, m.official_url, m.body_type,
           m.last_collected_at, m.last_collect_note, m.wikidata_id
      FROM car_models m JOIN car_brands b ON b.id = m.brand_id WHERE m.id = ${id}`);
  if (!model) return null;
  const candidates = await rows<CarCandidateAdminRow>(sql`
    SELECT c.id, c.variant_name, c.type, c.key, c.value, c.qualifier, c.unit, c.quote, c.status, c.reasons, c.review_note,
           c.extracted_by, c.fact_id, d.url AS doc_url, d.title AS doc_title, d.retrieved_at
      FROM car_spec_candidates c JOIN car_documents d ON d.id = c.document_id
     WHERE c.model_id = ${id}
     ORDER BY CASE c.status WHEN 'held' THEN 0 WHEN 'verified' THEN 1 WHEN 'approved' THEN 2 WHEN 'rejected' THEN 3 ELSE 4 END, c.type, c.key, c.variant_name, c.id`);
  const facts = await rows<{ id: number; type: string; key: string; value: string; qualifier: string | null; variant: string | null; verified_at: Date; expires_at: Date }>(sql`
    SELECT f.id, f.type::text AS type, f.key, f.value, f.qualifier, v.name AS variant, f.verified_at, f.expires_at
      FROM facts f LEFT JOIN car_variants v ON v.id = f.car_variant_id
     WHERE f.car_model_id = ${id} ORDER BY f.type, f.key`);
  const docs = await rows<{ id: number; url: string; title: string | null; retrieved_at: Date; chars: number }>(sql`
    SELECT id, url, title, retrieved_at, LENGTH(text)::int AS chars FROM car_documents WHERE model_id = ${id} ORDER BY retrieved_at DESC LIMIT 10`);
  return { model, candidates, facts, docs };
}
