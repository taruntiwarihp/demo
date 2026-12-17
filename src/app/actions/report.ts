'use server';

import { createHash } from 'node:crypto';
import { headers } from 'next/headers';
import { and, count, eq, gt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { entities, errorReports } from '@/db/schema';
import { env } from '@/lib/env';
import { clientIp, isSmoke } from '@/lib/client-ip';

export type ReportState = { ok: boolean; message: string } | null;

const schema = z.object({
  path: z.string().startsWith('/').max(512),
  entityId: z.coerce.number().int().positive().optional(),
  message: z.string().trim().min(10, 'Please say a little more (10 characters or more).').max(2000),
  contact: z.string().trim().max(200).optional(),
  website: z.string().max(0).optional(), // honeypot: people never see it, bots fill it
});

const PER_IP_PER_HOUR = 5;
const ALL_PER_HOUR = 200;

/**
 * "Report an error" (2.0 roadmap Phase 1). Creates an editor task; it never
 * changes a page. The address is kept only as a hash salted with the session
 * secret and the date, so it rate-limits without tracking anyone across days.
 */
export async function reportError(_prev: ReportState, form: FormData): Promise<ReportState> {
  const parsed = schema.safeParse({
    path: form.get('path'),
    entityId: form.get('entityId') || undefined,
    message: form.get('message'),
    contact: form.get('contact') || undefined,
    website: form.get('website') || undefined,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // A filled honeypot looks like success to the bot and stores nothing.
    if (issue?.path[0] === 'website') return { ok: true, message: 'Thank you. An editor will check it.' };
    return { ok: false, message: issue?.message ?? 'Please check the form.' };
  }
  const d = parsed.data;

  const ip = clientIp(await headers());
  const day = new Date().toISOString().slice(0, 10);
  const ipHash = createHash('sha256').update(`${env.SESSION_SECRET}|${day}|${ip}`).digest('hex');
  const hourAgo = sql`NOW() - INTERVAL '1 hour'`;

  const [[mine], [all]] = await Promise.all([
    db.select({ n: count() }).from(errorReports).where(and(eq(errorReports.ipHash, ipHash), gt(errorReports.createdAt, hourAgo))),
    db.select({ n: count() }).from(errorReports).where(gt(errorReports.createdAt, hourAgo)),
  ]);
  if ((mine?.n ?? 0) >= PER_IP_PER_HOUR || (all?.n ?? 0) >= ALL_PER_HOUR) {
    return { ok: false, message: 'Too many reports right now. Please try again in an hour.' };
  }

  let entityId: number | null = null;
  if (d.entityId) {
    const [e] = await db
      .select({ id: entities.id })
      .from(entities)
      .where(and(eq(entities.id, d.entityId), eq(entities.state, 'published')))
      .limit(1);
    entityId = e?.id ?? null;
  }

  // Release smoke test on the live site: the whole path ran, nothing is stored.
  if (isSmoke(await headers())) return { ok: true, message: 'Thank you. An editor will check it.' };

  await db.insert(errorReports).values({
    entityId,
    pagePath: d.path,
    message: d.message,
    contact: d.contact || null,
    ipHash,
  });
  return { ok: true, message: 'Thank you. An editor will check it.' };
}
