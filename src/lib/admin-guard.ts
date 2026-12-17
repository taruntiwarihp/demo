import 'server-only';
import { db } from '@/db';
import { auditLog } from '@/db/schema';
import { can, getSession, type Role } from '@/lib/auth';

/**
 * Role check + audit row for CMS mutations outside app/admin/actions.ts.
 * Not a 'use server' module on purpose: neither helper may be callable from
 * the browser as a server action.
 */
export async function requireRole(minimum: Role) {
  const session = await getSession();
  if (!can(session, minimum)) throw new Error('Not authorised');
  return session!;
}

export async function audit(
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
