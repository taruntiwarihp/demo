import { redirect } from 'next/navigation';
import { asc, sql } from 'drizzle-orm';
import { db } from '@/db';
import { sourceRegistry, sources } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { PageHeader, Table, Th, Td, Card, EmptyRow } from '@/components/admin/ui';
import { SourceToggle } from '@/app/admin/sources/SourceToggle';

export const metadata = { title: 'Source registry' };
export const dynamic = 'force-dynamic';

/**
 * The source registry — the list the ingestion layer is allowed to read from,
 * and nothing else.
 *
 * The `scrapeAllowed` column is the important one and it is `false` almost
 * everywhere on purpose: having an API is not permission to scrape the HTML,
 * and robots.txt is a signal rather than a licence. A row disabled here (Google
 * Places, for instance) is disabled deliberately and the note says why, so it
 * does not get re-added later as an apparent oversight.
 */
export default async function SourcesPage() {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());

  const [registry, usage] = await Promise.all([
    db.select().from(sourceRegistry).orderBy(asc(sourceRegistry.priority), asc(sourceRegistry.name)),
    db
      .select({ type: sources.type, n: sql<number>`COUNT(*)::int` })
      .from(sources)
      .groupBy(sources.type),
  ]);

  const isAdmin = session.role === 'admin';

  return (
    <>
      <PageHeader
        title="Source registry"
        subtitle="The ingestion pipeline may read from enabled rows and nowhere else. Priority A sources carry factual claims; C sources are visual only."
      />

      <Card className="mb-6 p-4">
        <h2 className="text-[13px] font-semibold">Citations in use</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {usage.map((u) => (
            <li key={u.type} className="rounded-full border border-[#E3E0DA] px-2.5 py-1 text-[12px]">
              {u.type.replace(/_/g, ' ')} <span className="font-semibold tabular-nums">{u.n}</span>
            </li>
          ))}
          {usage.length === 0 && <li className="text-[13px] text-ink-soft">No citations recorded yet.</li>}
        </ul>
      </Card>

      <Table>
        <thead>
          <tr>
            <Th>Source</Th>
            <Th>Priority</Th>
            <Th>API</Th>
            <Th>Scraping</Th>
            <Th>Licence</Th>
            <Th>Status</Th>
          </tr>
        </thead>
        <tbody>
          {registry.length === 0 ? (
            <EmptyRow colSpan={6}>No sources registered.</EmptyRow>
          ) : (
            registry.map((s) => (
              <tr key={s.id} className={s.enabled ? '' : 'opacity-60'}>
                <Td>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-link underline underline-offset-2"
                  >
                    {s.name}
                  </a>
                  {s.notes && <p className="mt-1 max-w-[62ch] text-[12px] leading-snug text-ink-soft">{s.notes}</p>}
                  {s.rateLimitNote && <p className="mt-1 font-mono text-[11px] text-muted">{s.rateLimitNote}</p>}
                </Td>
                <Td>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      s.priority === 'A'
                        ? 'bg-fact-green-bg text-fact-green-fg'
                        : s.priority === 'B'
                          ? 'bg-fact-teal-bg text-fact-teal-fg'
                          : 'bg-fact-amber-bg text-fact-amber-fg'
                    }`}
                  >
                    {s.priority}
                  </span>
                </Td>
                <Td className="text-[13px]">{s.hasApi ? 'Yes' : '—'}</Td>
                <Td className="text-[13px]">
                  {s.scrapeAllowed ? (
                    <span className="text-verified">Permitted</span>
                  ) : (
                    <span className="text-ink-soft">Not permitted</span>
                  )}
                </Td>
                <Td className="text-[13px] text-ink-soft">{s.license ?? '—'}</Td>
                <Td>
                  <SourceToggle id={s.id} enabled={s.enabled} canToggle={isAdmin} />
                  {s.lastFetchAt && (
                    <p className="mt-1 text-[11px] text-muted">last fetch {formatDate(s.lastFetchAt)}</p>
                  )}
                </Td>
              </tr>
            ))
          )}
        </tbody>
      </Table>

      {!isAdmin && (
        <p className="mt-4 text-[13px] text-ink-soft">
          Enabling or disabling a source is an admin action.
        </p>
      )}
    </>
  );
}
