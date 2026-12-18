import Link from 'next/link';
import { redirect } from 'next/navigation';
import { and, desc, eq, like, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { cities, countries, entities, entityImages, facts, images, states } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { routes, type Category } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { PageHeader, Table, Th, Td, StateBadge, EmptyRow } from '@/components/admin/ui';

export const metadata = { title: 'Entries' };
export const dynamic = 'force-dynamic';

interface Props {
  searchParams: Promise<{ q?: string; state?: string; city?: string }>;
}

export default async function EntitiesPage({ searchParams }: Props) {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());

  const { q = '', state = '', city = '' } = await searchParams;

  const filters = [];
  if (q) filters.push(like(sql`LOWER(${entities.name})`, `%${q.toLowerCase()}%`));
  if (state) filters.push(eq(entities.state, state as never));
  if (city) filters.push(eq(cities.slug, city));

  const [rows, cityOptions] = await Promise.all([
    db
      .select({
        id: entities.id,
        name: entities.name,
        slug: entities.slug,
        category: entities.category,
        typeLabel: entities.typeLabel,
        state: entities.state,
        lastVerifiedAt: entities.lastVerifiedAt,
        nextRecheckAt: entities.nextRecheckAt,
        cityName: cities.name,
        citySlug: cities.slug,
        stateSlug: states.slug,
        countrySlug: countries.slug,
        factCount: sql<number>`(SELECT COUNT(*)::int FROM ${facts} WHERE ${facts.entityId} = ${entities.id})`,
        expiredCount: sql<number>`(
          SELECT COUNT(*)::int FROM ${facts}
          WHERE ${facts.entityId} = ${entities.id} AND ${facts.expiresAt} <= NOW()
        )`,
        hasHero: sql<boolean>`EXISTS (
          SELECT 1 FROM ${entityImages} ei JOIN ${images} i ON i.id = ei.image_id
          WHERE ei.entity_id = ${entities.id} AND ei.role = 'hero' AND i.cleared_at IS NOT NULL
        )`,
      })
      .from(entities)
      .leftJoin(cities, eq(cities.id, entities.cityId))
      .leftJoin(states, eq(states.id, cities.stateId))
      .leftJoin(countries, eq(countries.id, states.countryId))
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(desc(entities.updatedAt))
      .limit(200),

    db
      .select({ slug: cities.slug, name: cities.name })
      .from(cities)
      // Cities with content only: the world gazetteer holds 34,000 more.
      // Literal qualifiers: this single-table select would render the outer
      // column as a bare "id" inside the subquery (CLAUDE.md hard rule 4).
      .where(sql`cities.state = 'published' OR EXISTS (SELECT 1 FROM entities e WHERE e.city_id = cities.id)`)
      .orderBy(cities.name),
  ]);

  return (
    <>
      <PageHeader
        title="Entries"
        subtitle={`${rows.length} shown. An entry reaches the public site only in the published state, and only its unexpired facts render.`}
      />

      <form className="mb-5 flex flex-wrap gap-2" action={routes.admin.entities()}>
        <input
          name="q"
          defaultValue={q}
          placeholder="Search by name"
          className="h-9 min-w-[220px] flex-1 rounded-lg border border-[#E3E0DA] bg-white px-3 text-[14px] outline-none focus:border-brand"
        />
        <select
          name="city"
          defaultValue={city}
          className="h-9 rounded-lg border border-[#E3E0DA] bg-white px-2 text-[14px]"
        >
          <option value="">All cities</option>
          {cityOptions.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          name="state"
          defaultValue={state}
          className="h-9 rounded-lg border border-[#E3E0DA] bg-white px-2 text-[14px]"
        >
          <option value="">Any status</option>
          {['draft', 'research', 'ai_draft', 'editor_review', 'approved', 'published', 'needs_recheck', 'archived'].map(
            (s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')}
              </option>
            ),
          )}
        </select>
        <button
          type="submit"
          className="h-9 rounded-lg border border-transparent bg-ink px-4 text-[13px] font-medium text-canvas"
        >
          Filter
        </button>
      </form>

      <Table>
        <thead>
          <tr>
            <Th>Entry</Th>
            <Th>Where</Th>
            <Th>Facts</Th>
            <Th>Photo</Th>
            <Th>Verified</Th>
            <Th>Status</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <EmptyRow colSpan={7}>No entries match that filter.</EmptyRow>
          ) : (
            rows.map((r) => (
              <tr key={r.id}>
                <Td>
                  <Link href={routes.admin.entity(r.id)} className="font-medium hover:underline">
                    {r.name}
                  </Link>
                  <span className="ml-2 text-[12px] text-muted">{r.typeLabel}</span>
                </Td>
                <Td className="text-[13px] text-ink-soft">{r.cityName ?? '—'}</Td>
                <Td>
                  <span className="tabular-nums">{r.factCount}</span>
                  {r.expiredCount > 0 && (
                    <span className="ml-2 rounded-full bg-fact-red-bg px-2 py-0.5 text-[11px] font-semibold text-fact-red-fg">
                      {r.expiredCount} expired
                    </span>
                  )}
                </Td>
                <Td>
                  {r.hasHero ? (
                    <span className="text-[13px] text-verified">✓</span>
                  ) : (
                    <span className="text-[12px] text-warn">missing</span>
                  )}
                </Td>
                <Td className="whitespace-nowrap text-[13px] text-ink-soft">
                  {r.lastVerifiedAt ? formatDate(r.lastVerifiedAt) : '—'}
                </Td>
                <Td>
                  <StateBadge state={r.state} />
                </Td>
                <Td>
                  {r.state === 'published' && r.stateSlug && r.citySlug && (
                    <Link
                      href={routes.entity(r.stateSlug, r.citySlug, r.category as Category, r.slug, r.countrySlug ?? 'india')}
                      target="_blank"
                      className="whitespace-nowrap text-[12px] text-link underline underline-offset-2"
                    >
                      View ↗
                    </Link>
                  )}
                </Td>
              </tr>
            ))
          )}
        </tbody>
      </Table>
    </>
  );
}
