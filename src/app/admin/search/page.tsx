import { redirect } from 'next/navigation';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { queryRoutes, searchLog } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { PageHeader, StatTile, Table, Th, Td, EmptyRow } from '@/components/admin/ui';

export const metadata = { title: 'Search log' };
export const dynamic = 'force-dynamic';

/**
 * What people actually typed, and which resolver stage answered.
 *
 * This is the content roadmap in raw form: a query that repeatedly falls to
 * stage 4 is either a phrasing the gazetteer should learn or a city we have
 * not published. Both are actionable, and neither is visible anywhere else.
 */
export default async function SearchLogPage() {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());

  const [byStage, unresolved, recent, promoted] = await Promise.all([
    db
      .select({
        stage: searchLog.stage,
        n: sql<number>`COUNT(*)::int`,
        avgMs: sql<number>`ROUND(AVG(${searchLog.latencyMs}))::int`,
      })
      .from(searchLog)
      .groupBy(searchLog.stage)
      .orderBy(searchLog.stage),

    db
      .select({
        q: searchLog.qNorm,
        n: sql<number>`COUNT(*)::int`,
        last: sql<Date>`MAX(${searchLog.createdAt})`,
      })
      .from(searchLog)
      .where(eq(searchLog.resolved, false))
      .groupBy(searchLog.qNorm)
      .orderBy(sql`COUNT(*) DESC`)
      .limit(25),

    db.select().from(searchLog).orderBy(desc(searchLog.id)).limit(25),

    db.select().from(queryRoutes).orderBy(desc(queryRoutes.hits)).limit(25),
  ]);

  const total = byStage.reduce((n, r) => n + r.n, 0);
  const stage1 = byStage.find((r) => r.stage === 1)?.n ?? 0;
  const stage1Share = total > 0 ? Math.round((stage1 / total) * 100) : 0;

  return (
    <>
      <PageHeader
        title="Search log"
        subtitle="Which stage answered, how fast, and what fell through. Stage 1 should carry roughly 85% of traffic — anything less means the gazetteer needs feeding."
      />

      <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Searches logged" value={total} />
        <StatTile
          label="Answered by gazetteer"
          value={`${stage1Share}%`}
          tone={stage1Share >= 85 ? 'good' : stage1Share >= 60 ? 'warn' : 'bad'}
          hint="Target 85%"
        />
        <StatTile label="Unresolved phrasings" value={unresolved.length} tone={unresolved.length ? 'warn' : 'good'} />
        <StatTile label="Promoted routes" value={promoted.length} hint="Learned from stages 2–4" />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 text-[16px] font-semibold">By stage</h2>
          <Table>
            <thead>
              <tr>
                <Th>Stage</Th>
                <Th>Searches</Th>
                <Th>Avg latency</Th>
              </tr>
            </thead>
            <tbody>
              {byStage.length === 0 ? (
                <EmptyRow colSpan={3}>No searches logged yet.</EmptyRow>
              ) : (
                byStage.map((r) => (
                  <tr key={r.stage ?? 0}>
                    <Td>
                      <span className="font-mono text-[13px]">stage {r.stage}</span>
                      <span className="ml-2 text-[12px] text-ink-soft">
                        {['gazetteer', 'trigram', 'full-text', 'fallback'][(r.stage ?? 1) - 1]}
                      </span>
                    </Td>
                    <Td className="tabular-nums">{r.n}</Td>
                    <Td className="tabular-nums text-ink-soft">{r.avgMs} ms</Td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </section>

        <section>
          <h2 className="mb-3 text-[16px] font-semibold">Unresolved — the content roadmap</h2>
          <Table>
            <thead>
              <tr>
                <Th>Query</Th>
                <Th>Times</Th>
                <Th>Last seen</Th>
              </tr>
            </thead>
            <tbody>
              {unresolved.length === 0 ? (
                <EmptyRow colSpan={3}>Everything resolved.</EmptyRow>
              ) : (
                unresolved.map((r) => (
                  <tr key={r.q}>
                    <Td className="font-mono text-[13px]">{r.q}</Td>
                    <Td className="tabular-nums">{r.n}</Td>
                    <Td className="text-[13px] text-ink-soft">{formatDate(r.last)}</Td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </section>

        <section>
          <h2 className="mb-3 text-[16px] font-semibold">Learned routes</h2>
          <Table>
            <thead>
              <tr>
                <Th>Query</Th>
                <Th>Destination</Th>
                <Th>Hits</Th>
              </tr>
            </thead>
            <tbody>
              {promoted.length === 0 ? (
                <EmptyRow colSpan={3}>Nothing promoted yet.</EmptyRow>
              ) : (
                promoted.map((r) => (
                  <tr key={r.id}>
                    <Td className="font-mono text-[13px]">{r.queryNorm}</Td>
                    <Td className="font-mono text-[12px] text-ink-soft">{r.destination}</Td>
                    <Td className="tabular-nums">{r.hits}</Td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </section>

        <section>
          <h2 className="mb-3 text-[16px] font-semibold">Most recent</h2>
          <Table>
            <thead>
              <tr>
                <Th>Query</Th>
                <Th>Stage</Th>
                <Th>ms</Th>
              </tr>
            </thead>
            <tbody>
              {recent.length === 0 ? (
                <EmptyRow colSpan={3}>Nothing yet.</EmptyRow>
              ) : (
                recent.map((r) => (
                  <tr key={r.id}>
                    <Td className="max-w-[260px] truncate font-mono text-[13px]">{r.q}</Td>
                    <Td>
                      <span className={r.resolved ? 'text-verified' : 'text-warn'}>
                        {r.stage}
                        {r.resolved ? '' : ' ✗'}
                      </span>
                    </Td>
                    <Td className="tabular-nums text-ink-soft">{r.latencyMs}</Td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </section>
      </div>
    </>
  );
}
