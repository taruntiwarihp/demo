import { redirect } from 'next/navigation';
import { desc, eq, isNull, isNotNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import { cities, entities, entityImages, images } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { PageHeader, StatTile } from '@/components/admin/ui';
import { MediaGrid } from '@/app/admin/media/MediaGrid';

export const metadata = { title: 'Media library' };
export const dynamic = 'force-dynamic';

interface Props {
  searchParams: Promise<{ filter?: string }>;
}

/**
 * The media library.
 *
 * Its reason to exist is the clearing gate: an asset without `cleared_at`
 * does not render anywhere on the public site, at any size. So this screen is
 * where imagery actually goes live, and the licence is shown at full strength
 * next to the decision rather than hidden behind a detail view.
 */
export default async function MediaPage({ searchParams }: Props) {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());

  const { filter = 'pending' } = await searchParams;

  const where =
    filter === 'pending' ? isNull(images.clearedAt)
    : filter === 'cleared' ? isNotNull(images.clearedAt)
    : undefined;

  // Note: no correlated subqueries here, deliberately. When the outer select
  // takes a whole table object Drizzle emits unqualified column names, so a
  // `${images.id}` inside a subquery renders as bare "id" and silently binds
  // to the subquery's own table. Two plain queries stitched in JS are both
  // correct and easier to read.
  const [rows, stats, attachmentRows] = await Promise.all([
    db.select().from(images).where(where).orderBy(desc(images.acquiredAt)).limit(120),

    db
      .select({
        total: sql<number>`COUNT(*)::int`,
        pending: sql<number>`COUNT(*) FILTER (WHERE ${images.clearedAt} IS NULL)::int`,
        cleared: sql<number>`COUNT(*) FILTER (WHERE ${images.clearedAt} IS NOT NULL)::int`,
      })
      .from(images),

    db
      .select({
        imageId: entityImages.imageId,
        entityName: entities.name,
        cityName: cities.name,
      })
      .from(entityImages)
      .leftJoin(entities, eq(entities.id, entityImages.entityId))
      .leftJoin(cities, eq(cities.id, entityImages.cityId)),
  ]);

  // imageId -> what it is attached to.
  const attachments = new Map<number, string[]>();
  for (const a of attachmentRows) {
    const name = a.entityName ?? a.cityName;
    const list = attachments.get(a.imageId) ?? [];
    if (name && !list.includes(name)) list.push(name);
    attachments.set(a.imageId, list);
  }

  const attachedIds = new Set(attachmentRows.map((a) => a.imageId));
  const orphan = rows.filter((r) => !attachedIds.has(r.id)).length;
  const s = { ...(stats[0] ?? { total: 0, pending: 0, cleared: 0 }), orphan };
  const canClear = session.role === 'editor' || session.role === 'admin';

  return (
    <>
      <PageHeader
        title="Media library"
        subtitle="An asset renders on the public site only once it is cleared. Check the licence and the creator against the source page before clearing — that record is what makes the image safe to publish."
      />

      <section className="mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Awaiting clearance" value={s.pending} tone={s.pending ? 'warn' : 'good'} />
        <StatTile label="Cleared" value={s.cleared} tone="good" />
        <StatTile label="Total assets" value={s.total} />
        <StatTile label="Unattached" value={s.orphan} tone={s.orphan ? 'warn' : 'neutral'} hint="Not used on any page" />
      </section>

      <nav className="mb-5 flex gap-2" aria-label="Filter">
        {[
          ['pending', 'Awaiting clearance'],
          ['cleared', 'Cleared'],
          ['all', 'All'],
        ].map(([key, label]) => (
          <a
            key={key}
            href={`${routes.admin.media()}?filter=${key}`}
            aria-current={filter === key ? 'page' : undefined}
            className={`rounded-lg border px-3 py-1.5 text-[13px] transition ${
              filter === key
                ? 'border-transparent bg-ink text-canvas'
                : 'border-[#E3E0DA] bg-white hover:border-ink-soft'
            }`}
          >
            {label}
          </a>
        ))}
      </nav>

      {!canClear && (
        <p className="mb-5 rounded-lg border border-fact-amber-bd bg-fact-amber-bg px-4 py-3 text-[13px] text-fact-amber-fg">
          Your role can view the library but not clear assets. Clearing is an editor action.
        </p>
      )}

      <MediaGrid
        items={rows.map((r) => {
          const used = attachments.get(r.id) ?? [];
          return {
            id: r.id,
            url: r.localPath ?? r.originalUrl,
            provider: r.provider,
            author: r.author,
            license: r.license,
            licenseUrl: r.licenseUrl,
            attribution: r.attributionText,
            width: r.width,
            height: r.height,
            cleared: r.clearedAt != null,
            notes: r.notes,
            usedBy: used.length > 0 ? used.join(', ') : null,
            attachments: used.length,
          };
        })}
        canClear={canClear}
      />
    </>
  );
}
