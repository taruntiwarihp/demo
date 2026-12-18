import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { carModelsOverview } from '@/lib/cars-admin';
import { CARS_INDEX_MIN_MODELS } from '@/lib/cars';
import { EmptyRow, PageHeader, StateBadge, StatTile, Table, Td, Th } from '@/components/admin/ui';

export const metadata = { title: 'Cars' };
export const dynamic = 'force-dynamic';

/**
 * Car models (Phase 6) and the spec claims waiting for an editor. The night
 * pipeline reads each manufacturer's own page and code-checks every claim;
 * nothing reaches the site until an editor approves the spec here and then
 * publishes the model.
 */
export default async function AdminCarsPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());
  const { state } = await searchParams;
  const all = await carModelsOverview();
  const list = state ? all.filter((m) => m.state === state) : all;
  const published = all.filter((m) => m.state === 'published').length;
  const toReview = all.reduce((n, m) => n + m.verified + m.held, 0);
  const blocked = all.filter((m) => m.last_collect_note && m.verified + m.held + m.approved + m.rejected === 0).length;

  return (
    <>
      <PageHeader
        title="Cars"
        subtitle={`Electric cars sold in India. Specs come only from the manufacturer's own pages; each one needs an editor's approval, and a model needs Publish. The section stays noindex and out of the sitemap until ${CARS_INDEX_MIN_MODELS} models are published.`}
      />
      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Models" value={all.length} />
        <StatTile label="Published" value={published} tone={published >= CARS_INDEX_MIN_MODELS ? 'good' : 'neutral'} hint={`${CARS_INDEX_MIN_MODELS} needed to index the section`} />
        <StatTile label="Specs to review" value={toReview} tone={toReview ? 'warn' : 'neutral'} />
        <StatTile label="Sites that gave nothing" value={blocked} tone={blocked ? 'warn' : 'neutral'} hint="blocked, robots.txt or JavaScript-only" />
      </div>
      <p className="mb-3 flex flex-wrap gap-2 text-[13px]">
        {['', 'draft', 'editor_review', 'published'].map((s) => (
          <Link key={s || 'all'} href={s ? `${routes.admin.cars()}?state=${s}` : routes.admin.cars()}
            className={`rounded-full border px-3 py-1 ${state === s || (!state && !s) ? 'border-ink bg-white font-semibold' : 'border-[#E3E0DA]'}`}>
            {s ? s.replace('_', ' ') : 'all'}
          </Link>
        ))}
      </p>
      <Table>
        <thead>
          <tr>
            <Th>Model</Th>
            <Th>State</Th>
            <Th>To review</Th>
            <Th>Approved</Th>
            <Th>Failed checks</Th>
            <Th>Last read</Th>
          </tr>
        </thead>
        <tbody>
          {list.length === 0 && <EmptyRow colSpan={6}>No models.</EmptyRow>}
          {list.map((m) => (
            <tr key={m.id}>
              <Td>
                <Link href={routes.admin.car(m.id)} className="font-semibold underline-offset-2 hover:underline">
                  {m.brand} {m.name}
                </Link>
              </Td>
              <Td><StateBadge state={m.state} /></Td>
              <Td>{m.verified + m.held > 0 ? <strong>{m.verified + m.held}{m.held ? ` (${m.held} held)` : ''}</strong> : '—'}</Td>
              <Td>{m.approved || '—'}</Td>
              <Td>{m.rejected || '—'}</Td>
              <Td>
                {m.last_collected_at ? formatDate(m.last_collected_at) : 'never'}
                {m.last_collect_note ? <span className="block max-w-[46ch] truncate text-[12px] text-muted" title={m.last_collect_note}>{m.last_collect_note}</span> : null}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
