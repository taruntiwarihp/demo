'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { auditLog, entities, errorReports, facts, images, sourceRegistry } from '@/db/schema';
import { canPublish, canClearImages, can, destroySession, getSession, login } from '@/lib/auth';
import { FACT_TYPES, expiryFor, parseNumeric, type FactTypeKey } from '@/lib/facts';
import { invalidateGazetteer } from '@/lib/search';
import { routes } from '@/lib/routes';

/* ===========================================================================
   Server actions for the CMS.

   Every mutation does three things in the same order: check the role, write
   the change, write an audit row. The audit row is not optional — "who
   published this and when" is the first question asked when a live page is
   wrong, and reconstructing it afterwards is impossible.
   =========================================================================== */

async function requireRole(minimum: 'researcher' | 'writer' | 'editor' | 'admin') {
  const session = await getSession();
  if (!can(session, minimum)) throw new Error('Not authorised');
  return session!;
}

async function audit(
  userId: number,
  action: string,
  target: { table: string; id: number },
  detail?: { before?: unknown; after?: unknown; note?: string },
) {
  await db.insert(auditLog).values({
    userId,
    action,
    targetTable: target.table,
    targetId: target.id,
    before: detail?.before ?? null,
    after: detail?.after ?? null,
    note: detail?.note ?? null,
  });
}

/* ── auth ────────────────────────────────────────────────────────────────── */

export async function loginAction(_prev: { error?: string } | undefined, formData: FormData) {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!email || !password) return { error: 'Email and password are required.' };

  const session = await login(email, password);
  if (!session) return { error: 'Those credentials did not work.' };

  const { createSession } = await import('@/lib/auth');
  await createSession(session);
  redirect(routes.admin.root());
}

export async function logoutAction() {
  await destroySession();
  redirect(routes.admin.login());
}

/* ── editorial state ─────────────────────────────────────────────────────── */

const stateSchema = z.enum([
  'draft', 'research', 'ai_draft', 'editor_review',
  'approved', 'published', 'needs_recheck', 'archived',
]);

export async function setEntityState(entityId: number, next: string) {
  const parsed = stateSchema.parse(next);

  // Publishing is an editor capability, named explicitly rather than inferred.
  const session = parsed === 'published' ? await requireRole('editor') : await requireRole('writer');
  if (parsed === 'published' && !canPublish(session)) throw new Error('Not authorised to publish');

  const [before] = await db.select().from(entities).where(eq(entities.id, entityId)).limit(1);
  if (!before) throw new Error('Entity not found');

  await db
    .update(entities)
    .set({ state: parsed, updatedAt: new Date() })
    .where(eq(entities.id, entityId));

  await audit(session.userId, `entity.${parsed}`, { table: 'entities', id: entityId }, {
    before: { state: before.state },
    after: { state: parsed },
  });

  // A newly published city changes what the resolver can match.
  invalidateGazetteer();
  revalidatePath('/', 'layout');
  return { ok: true };
}

/* ── facts ───────────────────────────────────────────────────────────────── */

const factSchema = z.object({
  entityId: z.coerce.number().int().positive(),
  type: z.string(),
  key: z.string().min(1).max(64),
  value: z.string().min(1),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
  note: z.string().optional(),
});

export async function upsertFact(formData: FormData) {
  const session = await requireRole('writer');
  const input = factSchema.parse({
    entityId: formData.get('entityId'),
    type: formData.get('type'),
    key: formData.get('key'),
    value: formData.get('value'),
    confidence: formData.get('confidence') ?? 'medium',
    note: formData.get('note') ?? undefined,
  });

  const type = input.type as FactTypeKey;
  const meta = FACT_TYPES[type];
  if (!meta) throw new Error(`Unknown fact type: ${input.type}`);

  // Re-verifying resets the clock. That is the whole mechanism: the TTL is
  // measured from this moment, not from when the row was first created.
  const verifiedAt = new Date();

  await db
    .insert(facts)
    .values({
      entityId: input.entityId,
      type,
      key: input.key,
      value: input.value,
      numericValue: parseNumeric(type, input.value),
      ttlDays: meta.ttlDays,
      confidence: input.confidence,
      verifiedAt,
      expiresAt: expiryFor(verifiedAt, meta.ttlDays),
      editorialNote: input.note ?? null,
    })
    .onConflictDoUpdate({
      target: [facts.entityId, facts.key],
      set: {
        type,
        value: input.value,
        numericValue: parseNumeric(type, input.value),
        ttlDays: meta.ttlDays,
        confidence: input.confidence,
        verifiedAt,
        expiresAt: expiryFor(verifiedAt, meta.ttlDays),
        editorialNote: input.note ?? null,
      },
    });

  await audit(session.userId, 'fact.upsert', { table: 'facts', id: input.entityId }, {
    after: { key: input.key, value: input.value },
  });

  await touchEntity(input.entityId);
  revalidatePath('/', 'layout');
}

export async function deleteFact(factId: number, entityId: number) {
  const session = await requireRole('editor');
  const [before] = await db.select().from(facts).where(eq(facts.id, factId)).limit(1);
  await db.delete(facts).where(eq(facts.id, factId));
  await audit(session.userId, 'fact.delete', { table: 'facts', id: factId }, { before });
  await touchEntity(entityId);
  revalidatePath('/', 'layout');
}

/** Re-verify without changing the value: the common case at re-check time. */
export async function reverifyFact(factId: number) {
  const session = await requireRole('writer');
  const [fact] = await db.select().from(facts).where(eq(facts.id, factId)).limit(1);
  if (!fact) throw new Error('Fact not found');

  const verifiedAt = new Date();
  await db
    .update(facts)
    .set({ verifiedAt, expiresAt: expiryFor(verifiedAt, fact.ttlDays) })
    .where(eq(facts.id, factId));

  await audit(session.userId, 'fact.reverify', { table: 'facts', id: factId }, {
    after: { verifiedAt: verifiedAt.toISOString() },
  });

  if (fact.entityId != null) await touchEntity(fact.entityId);
  revalidatePath('/', 'layout');
}

/** Keep the entity's own dates in step with its facts. */
async function touchEntity(entityId: number) {
  await db.execute(sql`
    UPDATE entities SET
      last_verified_at = (SELECT MAX(verified_at) FROM facts WHERE entity_id = ${entityId}),
      next_recheck_at  = (SELECT MIN(expires_at)  FROM facts WHERE entity_id = ${entityId}),
      updated_at = NOW()
    WHERE id = ${entityId}
  `);
}

/* ── media ───────────────────────────────────────────────────────────────── */

export async function clearImages(imageIds: number[]) {
  const session = await requireRole('editor');
  if (!canClearImages(session)) throw new Error('Not authorised');
  if (imageIds.length === 0) return;

  await db
    .update(images)
    .set({ clearedAt: new Date(), clearedBy: session.userId })
    .where(inArray(images.id, imageIds));

  for (const id of imageIds) {
    await audit(session.userId, 'image.clear', { table: 'images', id });
  }
  revalidatePath('/', 'layout');
}

/** Un-clearing pulls an image off every live page immediately. */
export async function unclearImage(imageId: number) {
  const session = await requireRole('editor');
  await db.update(images).set({ clearedAt: null, clearedBy: null }).where(eq(images.id, imageId));
  await audit(session.userId, 'image.unclear', { table: 'images', id: imageId });
  revalidatePath('/', 'layout');
}

export async function setFocalPoint(imageId: number, x: number, y: number) {
  const session = await requireRole('writer');
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  await db
    .update(images)
    .set({ focalX: clamp(x), focalY: clamp(y) })
    .where(eq(images.id, imageId));
  await audit(session.userId, 'image.focal', { table: 'images', id: imageId }, { after: { x, y } });
  revalidatePath('/', 'layout');
}

/* ── source registry ─────────────────────────────────────────────────────── */

export async function toggleSource(sourceId: number, enabled: boolean) {
  const session = await requireRole('admin');
  await db.update(sourceRegistry).set({ enabled }).where(eq(sourceRegistry.id, sourceId));
  await audit(session.userId, enabled ? 'source.enable' : 'source.disable', {
    table: 'source_registry',
    id: sourceId,
  });
  revalidatePath(routes.admin.sources());
}

/** Close a reader's "Report an error" item. The page itself is fixed in the entity editor. */
export async function setReportStatus(reportId: number, status: 'fixed' | 'rejected') {
  const session = await requireRole('writer');
  await db
    .update(errorReports)
    .set({ status, resolvedAt: new Date() })
    .where(eq(errorReports.id, reportId));
  await audit(session.userId, `report.${status}`, { table: 'error_reports', id: reportId }, {});
  revalidatePath(routes.admin.queue());
}
