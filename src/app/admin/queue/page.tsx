import Link from 'next/link';
import { redirect } from 'next/navigation';
import { and, asc, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { cities, entities, entityImages, errorReports, facts, images } from '@/db/schema';
import { setReportStatus } from '@/app/admin/actions';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { PageHeader, Table, Th, Td, StateBadge, EmptyRow } from '@/components/admin/ui';
import { VersionReview } from '@/components/admin/VersionReview';
import { reviewCities, reviewCountries, reviewProgress, versionsForReview } from '@/lib/pipeline-admin';

export const metadata = { title: 'Approval queue' };
export const dynamic = 'force-dynamic';

/**
 * Everything waiting on a person, in one list, ordered by what a reader is
 * most likely to hit first.
 *
 * Three queues in one table rather than three screens: drafts awaiting review,
 * live pages whose facts have lapsed, and live pages with no cleared imagery.
 * They are different problems but the same decision — "does this go out, or
 * does it come down".
 */
export default async function QueuePage({ searchParams }: { searchParams: Promise<{ city?: string; show?: string; country?: string }> }) {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());
  const sp = await searchParams;
  const citySlug = typeof sp.city === 'string' && /^[a-z0-9-]{1,64}$/.test(sp.city) ? sp.city : undefined;
  const countrySlug = typeof sp.country === 'string' && /^[a-z0-9-]{1,64}$/.test(sp.country) ? sp.country : undefined;
  const show = sp.show === 'failed' ? 'gate_failed' : sp.show === 'all' ? undefined : 'editor_review';
  const queueHref = (o: { city?: string; show?: string; country?: string }) => {
    const p = new URLSearchParams();
    if (o.country) p.set('country', o.country);
    if (o.city) p.set('city', o.city);
    if (o.show && o.show !== 'review') p.set('show', o.show);
    const s = p.toString();
    return `${routes.admin.queue()}${s ? `?${s}` : ''}`;
  };
  const showKey = sp.show === 'failed' ? 'failed' : sp.show === 'all' ? 'all' : 'review';

  const [awaitingReview, lapsed, unillustrated, reports, drafts, progress, draftCities, draftCountries] = await Promise.all([
    db
      .select({
        id: entities.id,
        name: entities.name,
        state: entities.state,
        updatedAt: entities.updatedAt,
        cityName: cities.name,
      })
      .from(entities)
      .leftJoin(cities, eq(cities.id, entities.cityId))
      .where(inArray(entities.state, ['ai_draft', 'editor_review', 'approved', 'needs_recheck']))
      .orderBy(asc(entities.updatedAt))
      .limit(50),

    db
      .select({
        id: entities.id,
        name: entities.name,
        cityName: cities.name,
        expired: sql<number>`COUNT(*)::int`,
        oldest: sql<Date>`MIN(${facts.expiresAt})`,
      })
      .from(facts)
      .innerJoin(entities, eq(entities.id, facts.entityId))
      .leftJoin(cities, eq(cities.id, entities.cityId))
      .where(and(eq(entities.state, 'published'), lt(facts.expiresAt, sql`NOW()`)))
      .groupBy(entities.id, entities.name, cities.name)
      .orderBy(sql`MIN(${facts.expiresAt})`)
      .limit(50),

    db
      .select({ id: entities.id, name: entities.name, cityName: cities.name })
      .from(entities)
      .leftJoin(cities, eq(cities.id, entities.cityId))
      .where(
        and(
          eq(entities.state, 'published'),
          sql`NOT EXISTS (
            SELECT 1 FROM ${entityImages} ei JOIN ${images} i ON i.id = ei.image_id
            WHERE ei.entity_id = ${entities.id} AND ei.role = 'hero' AND i.cleared_at IS NOT NULL
          )`,
        ),
      )
      .limit(50),

    db
      .select({
        id: errorReports.id,
        pagePath: errorReports.pagePath,
        message: errorReports.message,
        contact: errorReports.contact,
        createdAt: errorReports.createdAt,
        entityId: errorReports.entityId,
        entityName: entities.name,
      })
      .from(errorReports)
      .leftJoin(entities, eq(entities.id, errorReports.entityId))
      .where(eq(errorReports.status, 'new'))
      .orderBy(desc(errorReports.createdAt))
      .limit(50),

    // Pipeline drafts (roadmap Phase 3): nothing generated is live until approved here.
    versionsForReview(20, { citySlug, countrySlug, status: show }),
    reviewProgress(),
    reviewCities(countrySlug),
    reviewCountries(),
  ]);

  return (
    <>
      <PageHeader
        title="Approval queue"
        subtitle="Work waiting on a person, most urgent first. A lapsed claim is already hidden from the live page — the entry is thinner than it looks until someone re-checks it."
      />

      <section className="mb-8" aria-labelledby="drafts">
        <h2 id="drafts" className="mb-1 text-[16px] font-semibold">
          Generated drafts
          <span className="ml-2 text-[13px] font-normal text-ink-soft">
            oldest first · approve publishes the draft (a new place waits for its city), reject keeps the live copy
          </span>
        </h2>
        <p className="mb-3 text-[13px] text-ink-soft">
          <strong className="text-ink">Reviewed {Math.min(progress.reviewed, progress.of)} of the first {progress.of}</strong>
          {' '}({progress.approved} approved, {progress.rejected} rejected) · {progress.waiting} ready for review · {progress.failed} failed a gate
        </p>
        <nav aria-label="Filter drafts" className="mb-3 flex flex-wrap gap-1.5 text-[13px]">
          {(['review', 'failed', 'all'] as const).map((k) => (
            <Link key={k} href={queueHref({ city: citySlug, show: k, country: countrySlug })}
              className={`rounded-full border px-2.5 py-0.5 ${showKey === k ? 'border-ink bg-ink text-white' : 'border-[#E3E0DA] bg-white'}`}>
              {k === 'review' ? 'Ready for review' : k === 'failed' ? 'Failed a gate' : 'Both'}
            </Link>
          ))}
          <span className="mx-1 self-center text-ink-soft">·</span>
          <Link href={queueHref({ show: showKey })}
            className={`rounded-full border px-2.5 py-0.5 ${!countrySlug ? 'border-ink bg-ink text-white' : 'border-[#E3E0DA] bg-white'}`}>
            All countries
          </Link>
          {draftCountries.map((c) => (
            <Link key={c.slug} href={queueHref({ country: c.slug, show: showKey })}
              className={`rounded-full border px-2.5 py-0.5 ${countrySlug === c.slug ? 'border-ink bg-ink text-white' : 'border-[#E3E0DA] bg-white'}`}>
              {c.name} {c.n}
            </Link>
          ))}
          <span className="mx-1 self-center text-ink-soft">·</span>
          <Link href={queueHref({ show: showKey, country: countrySlug })}
            className={`rounded-full border px-2.5 py-0.5 ${!citySlug ? 'border-ink bg-ink text-white' : 'border-[#E3E0DA] bg-white'}`}>
            All cities
          </Link>
          {draftCities.map((c) => (
            <Link key={c.slug} href={queueHref({ city: c.slug, show: showKey, country: countrySlug })}
              className={`rounded-full border px-2.5 py-0.5 ${citySlug === c.slug ? 'border-ink bg-ink text-white' : 'border-[#E3E0DA] bg-white'}`}>
              {c.name} {c.n}
            </Link>
          ))}
        </nav>
        {drafts.length === 0 ? (
          <p className="rounded-xl border border-[#E3E0DA] bg-white px-4 py-8 text-center text-[14px] text-ink-soft">
            No generated drafts are waiting.
          </p>
        ) : (
          <div className="space-y-4">
            {drafts.map((v) => <VersionReview key={v.id} v={v} />)}
          </div>
        )}
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-[16px] font-semibold">
          Reader reports
          <span className="ml-2 text-[13px] font-normal text-ink-soft">{reports.length} open</span>
        </h2>
        <Table>
          <thead>
            <tr>
              <Th>Page</Th>
              <Th>What the reader says</Th>
              <Th>Reply to</Th>
              <Th>Sent</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {reports.length === 0 ? (
              <EmptyRow colSpan={5}>No open reports from readers.</EmptyRow>
            ) : (
              reports.map((r) => (
                <tr key={r.id}>
                  <Td>
                    {r.entityId ? (
                      <Link href={routes.admin.entity(r.entityId)} className="font-medium hover:underline">
                        {r.entityName}
                      </Link>
                    ) : (
                      <a href={r.pagePath} className="font-medium hover:underline">
                        {r.pagePath}
                      </a>
                    )}
                  </Td>
                  <Td className="max-w-[48ch] whitespace-pre-wrap text-[13px]">{r.message}</Td>
                  <Td className="text-[13px] text-ink-soft">{r.contact ?? '—'}</Td>
                  <Td className="text-[13px] text-ink-soft">{formatDate(r.createdAt)}</Td>
                  <Td>
                    <div className="flex gap-2">
                      <form action={setReportStatus.bind(null, r.id, 'fixed')}>
                        <button className="text-[12px] text-link underline underline-offset-2">Fixed</button>
                      </form>
                      <form action={setReportStatus.bind(null, r.id, 'rejected')}>
                        <button className="text-[12px] text-ink-soft underline underline-offset-2">Reject</button>
                      </form>
                    </div>
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-[16px] font-semibold">
          Lapsed claims on live pages
          <span className="ml-2 text-[13px] font-normal text-ink-soft">{lapsed.length} entries</span>
        </h2>
        <Table>
          <thead>
            <tr>
              <Th>Entry</Th>
              <Th>City</Th>
              <Th>Expired claims</Th>
              <Th>Oldest lapse</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {lapsed.length === 0 ? (
              <EmptyRow colSpan={5}>Nothing has lapsed. Every live claim is inside its window.</EmptyRow>
            ) : (
              lapsed.map((r) => (
                <tr key={r.id}>
                  <Td>
                    <Link href={routes.admin.entity(r.id)} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                  </Td>
                  <Td className="text-[13px] text-ink-soft">{r.cityName ?? '—'}</Td>
                  <Td>
                    <span className="rounded-full bg-fact-red-bg px-2 py-0.5 text-[12px] font-semibold text-fact-red-fg">
                      {r.expired}
                    </span>
                  </Td>
                  <Td className="text-[13px] text-warn">{formatDate(r.oldest)}</Td>
                  <Td>
                    <Link href={routes.admin.entity(r.id)} className="text-[12px] text-link underline underline-offset-2">
                      Re-check
                    </Link>
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-[16px] font-semibold">
          Awaiting review
          <span className="ml-2 text-[13px] font-normal text-ink-soft">{awaitingReview.length} entries</span>
        </h2>
        <Table>
          <thead>
            <tr>
              <Th>Entry</Th>
              <Th>City</Th>
              <Th>State</Th>
              <Th>Waiting since</Th>
            </tr>
          </thead>
          <tbody>
            {awaitingReview.length === 0 ? (
              <EmptyRow colSpan={4}>Nothing in review.</EmptyRow>
            ) : (
              awaitingReview.map((r) => (
                <tr key={r.id}>
                  <Td>
                    <Link href={routes.admin.entity(r.id)} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                  </Td>
                  <Td className="text-[13px] text-ink-soft">{r.cityName ?? '—'}</Td>
                  <Td>
                    <StateBadge state={r.state} />
                  </Td>
                  <Td className="text-[13px] text-ink-soft">{formatDate(r.updatedAt)}</Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </section>

      <section>
        <h2 className="mb-3 text-[16px] font-semibold">
          Live but unillustrated
          <span className="ml-2 text-[13px] font-normal text-ink-soft">{unillustrated.length} entries</span>
        </h2>
        <Table>
          <thead>
            <tr>
              <Th>Entry</Th>
              <Th>City</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {unillustrated.length === 0 ? (
              <EmptyRow colSpan={3}>Every live entry has a cleared photograph.</EmptyRow>
            ) : (
              unillustrated.map((r) => (
                <tr key={r.id}>
                  <Td>
                    <Link href={routes.admin.entity(r.id)} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                  </Td>
                  <Td className="text-[13px] text-ink-soft">{r.cityName ?? '—'}</Td>
                  <Td>
                    <Link href={routes.admin.media()} className="text-[12px] text-link underline underline-offset-2">
                      Media library
                    </Link>
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </section>
    </>
  );
}
