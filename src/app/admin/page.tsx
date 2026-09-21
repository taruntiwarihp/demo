import Link from 'next/link';
import { redirect } from 'next/navigation';
import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { db } from '@/db';
import { auditLog, cities, entities, entityImages, facts, images, users } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { PageHeader, StatTile, Card, Table, Th, Td, StateBadge, EmptyRow } from '@/components/admin/ui';

export const metadata = { title: 'Dashboard' };
export const dynamic = 'force-dynamic';

/**
 * The operational picture, in the order the plan specifies: pages by status,
 * stale facts, missing images, and the publishing queue.
 *
 * Everything here is a count of work to be done, not a vanity metric. If a
 * number is zero the queue is empty and that is the point.
 */
export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());

  const [byState, factStats, mediaStats, missingImages, staleFacts, recentAudit] = await Promise.all([
    db
      .select({ state: entities.state, n: sql<number>`COUNT(*)::int` })
      .from(entities)
      .groupBy(entities.state),

    db
      .select({
        total: sql<number>`COUNT(*)::int`,
        expired: sql<number>`COUNT(*) FILTER (WHERE ${facts.expiresAt} <= NOW())::int`,
        expiring: sql<number>`COUNT(*) FILTER (WHERE ${facts.expiresAt} > NOW() AND ${facts.expiresAt} <= NOW() + INTERVAL '14 days')::int`,
      })
      .from(facts),

    db
      .select({
        total: sql<number>`COUNT(*)::int`,
        pending: sql<number>`COUNT(*) FILTER (WHERE ${images.clearedAt} IS NULL)::int`,
      })
      .from(images),

    // Published entities with no cleared hero — the pages that look unfinished
    // to a reader right now.
    db
      .select({ n: sql<number>`COUNT(*)::int` })
      .from(entities)
      .where(
        and(
          eq(entities.state, 'published'),
          sql`NOT EXISTS (
            SELECT 1 FROM ${entityImages} ei
            JOIN ${images} i ON i.id = ei.image_id
            WHERE ei.entity_id = ${entities.id} AND ei.role = 'hero' AND i.cleared_at IS NOT NULL
          )`,
        ),
      ),

    db
      .select({
        factId: facts.id,
        key: facts.key,
        value: facts.value,
        expiresAt: facts.expiresAt,
        entityId: entities.id,
        entityName: entities.name,
        entityState: entities.state,
        cityName: cities.name,
      })
      .from(facts)
      .innerJoin(entities, eq(entities.id, facts.entityId))
      .leftJoin(cities, eq(cities.id, entities.cityId))
      .where(lt(facts.expiresAt, sql`NOW() + INTERVAL '30 days'`))
      .orderBy(facts.expiresAt)
      .limit(12),

    db
      .select({
        id: auditLog.id,
        action: auditLog.action,
        createdAt: auditLog.createdAt,
        note: auditLog.note,
        userName: users.name,
      })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.userId))
      .orderBy(desc(auditLog.id))
      .limit(8),
  ]);

  const stateCount = (s: string) => byState.find((r) => r.state === s)?.n ?? 0;
  const facts0 = factStats[0] ?? { total: 0, expired: 0, expiring: 0 };
  const media0 = mediaStats[0] ?? { total: 0, pending: 0 };
  const missing = missingImages[0]?.n ?? 0;

  return (
    <>
      <PageHeader
        title={`Good to see you, ${session.name}`}
        subtitle="Everything below is work waiting on a person. Empty is the target state."
      />

      <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Published" value={stateCount('published')} tone="good" href={routes.admin.entities()} />
        <StatTile
          label="In review"
          value={stateCount('editor_review') + stateCount('ai_draft')}
          tone={stateCount('editor_review') > 0 ? 'warn' : 'neutral'}
          href={routes.admin.queue()}
          hint="Drafts waiting on an editor"
        />
        <StatTile
          label="Images to clear"
          value={media0.pending}
          tone={media0.pending > 0 ? 'warn' : 'good'}
          href={routes.admin.media()}
          hint="Cannot render until cleared"
        />
        <StatTile
          label="Expired facts"
          value={facts0.expired}
          tone={facts0.expired > 0 ? 'bad' : 'good'}
          hint="Already hidden from live pages"
        />
      </section>

      <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Live facts" value={facts0.total - facts0.expired} />
        <StatTile label="Expiring in 14 days" value={facts0.expiring} tone={facts0.expiring > 0 ? 'warn' : 'neutral'} />
        <StatTile label="Assets" value={media0.total} href={routes.admin.media()} />
        <StatTile
          label="Published, no photo"
          value={missing}
          tone={missing > 0 ? 'warn' : 'good'}
          hint="Renders a placeholder"
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section>
          <h2 className="mb-3 text-[16px] font-semibold">Re-check queue</h2>
          <Table>
            <thead>
              <tr>
                <Th>Entry</Th>
                <Th>Claim</Th>
                <Th>Expires</Th>
                <Th>State</Th>
              </tr>
            </thead>
            <tbody>
              {staleFacts.length === 0 ? (
                <EmptyRow colSpan={4}>Nothing expires in the next 30 days.</EmptyRow>
              ) : (
                staleFacts.map((f) => {
                  const expired = f.expiresAt <= new Date();
                  return (
                    <tr key={f.factId}>
                      <Td>
                        <Link href={routes.admin.entity(f.entityId)} className="font-medium hover:underline">
                          {f.entityName}
                        </Link>
                        {f.cityName && <span className="ml-1.5 text-[12px] text-muted">{f.cityName}</span>}
                      </Td>
                      <Td>
                        <span className="text-[13px]">{f.key}</span>
                        <span className="ml-2 text-[13px] text-ink-soft">{f.value}</span>
                      </Td>
                      <Td className={expired ? 'font-semibold text-fact-red-fg' : 'text-warn'}>
                        {formatDate(f.expiresAt)}
                      </Td>
                      <Td>
                        <StateBadge state={f.entityState} />
                      </Td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </Table>
        </section>

        <section>
          <h2 className="mb-3 text-[16px] font-semibold">Recent activity</h2>
          <Card className="divide-y divide-[#EFEDE8]">
            {recentAudit.length === 0 ? (
              <p className="p-5 text-[14px] text-ink-soft">Nothing yet.</p>
            ) : (
              recentAudit.map((a) => (
                <div key={a.id} className="flex items-baseline gap-3 px-4 py-3">
                  <span className="font-mono text-[12px] text-muted">{a.action}</span>
                  <span className="flex-1 truncate text-[13px] text-ink-soft">
                    {a.userName ?? 'system'}
                    {a.note ? ` — ${a.note}` : ''}
                  </span>
                  <span className="whitespace-nowrap text-[12px] text-muted">{formatDate(a.createdAt)}</span>
                </div>
              ))
            )}
          </Card>
        </section>
      </div>
    </>
  );
}
