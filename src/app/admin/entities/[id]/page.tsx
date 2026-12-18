import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import {
  cities, contentBlocks, countries, entities, entityImages, entitySources, facts, faqs, images, sources, states,
} from '@/db/schema';
import { getSession } from '@/lib/auth';
import { routes, type Category } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { FACT_TYPES, freshness, ttlLabel, type FactTypeKey } from '@/lib/facts';
import { PageHeader, Card, StateBadge } from '@/components/admin/ui';
import { StateControls } from '@/app/admin/entities/[id]/StateControls';
import { FactEditor } from '@/app/admin/entities/[id]/FactEditor';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const [row] = await db.select({ name: entities.name }).from(entities).where(eq(entities.id, Number(id))).limit(1);
  return { title: row?.name ?? 'Entry' };
}

/**
 * The entity editor, arranged as the plan specifies: the entry, then its
 * evidence, then its prose.
 *
 * The evidence panel is the centre of gravity — each claim shows its source,
 * its age and how long it has left, because that is the judgement an editor is
 * actually being asked to make.
 */
export default async function EntityEditorPage({ params }: Props) {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());

  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();

  const [row] = await db
    .select({
      e: entities,
      cityName: cities.name,
      citySlug: cities.slug,
      stateSlug: states.slug,
      countrySlug: countries.slug,
    })
    .from(entities)
    .leftJoin(cities, eq(cities.id, entities.cityId))
    .leftJoin(states, eq(states.id, cities.stateId))
    .leftJoin(countries, eq(countries.id, states.countryId))
    .where(eq(entities.id, id))
    .limit(1);

  if (!row) notFound();
  const e = row.e;

  const [factRows, blocks, faqRows, sourceRows, imageRows] = await Promise.all([
    db.select().from(facts).where(eq(facts.entityId, id)).orderBy(asc(facts.sortWeight)),
    db.select().from(contentBlocks).where(eq(contentBlocks.entityId, id)).orderBy(asc(contentBlocks.sortWeight)),
    db.select().from(faqs).where(eq(faqs.entityId, id)).orderBy(asc(faqs.sortWeight)),
    db
      .select({ s: sources })
      .from(entitySources)
      .innerJoin(sources, eq(sources.id, entitySources.sourceId))
      .where(eq(entitySources.entityId, id)),
    db
      .select({ img: images, role: entityImages.role, caption: entityImages.caption })
      .from(entityImages)
      .innerJoin(images, eq(images.id, entityImages.imageId))
      .where(eq(entityImages.entityId, id))
      .orderBy(asc(entityImages.sortWeight)),
  ]);

  const liveUrl =
    row.stateSlug && row.citySlug
      ? routes.entity(row.stateSlug, row.citySlug, e.category as Category, e.slug, row.countrySlug ?? 'india')
      : null;

  return (
    <>
      <div className="mb-5">
        <Link href={routes.admin.entities()} className="text-[13px] text-ink-soft hover:underline">
          ← All entries
        </Link>
      </div>

      <PageHeader
        title={e.name}
        subtitle={[e.typeLabel, row.cityName, e.address].filter(Boolean).join(' · ')}
        action={
          <div className="flex items-center gap-3">
            <StateBadge state={e.state} />
            {liveUrl && e.state === 'published' && (
              <Link
                href={liveUrl}
                target="_blank"
                className="text-[13px] text-link underline underline-offset-2"
              >
                View live ↗
              </Link>
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="flex flex-col gap-6">
          {/* ── evidence ────────────────────────────────────────────────── */}
          <section>
            <h2 className="mb-3 text-[16px] font-semibold">
              Evidence
              <span className="ml-2 text-[13px] font-normal text-ink-soft">
                {factRows.length} claims · expired claims stop rendering on their own
              </span>
            </h2>

            <Card className="divide-y divide-[#EFEDE8]">
              {factRows.length === 0 && (
                <p className="p-5 text-[14px] text-ink-soft">No facts recorded yet.</p>
              )}
              {factRows.map((f) => {
                const meta = FACT_TYPES[f.type as FactTypeKey];
                const state = freshness(f.expiresAt);
                return (
                  <div key={f.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <span aria-hidden className="w-5 text-center">
                      {meta?.icon}
                    </span>
                    <div className="min-w-[180px] flex-1">
                      <p className="text-[14px] font-medium">{f.value}</p>
                      <p className="font-mono text-[11px] text-muted">
                        {f.key} · {meta?.label} · ttl {ttlLabel(f.ttlDays)} · {f.confidence}
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className={`text-[12px] font-semibold ${
                          state === 'expired'
                            ? 'text-fact-red-fg'
                            : state === 'expiring'
                              ? 'text-warn'
                              : 'text-verified'
                        }`}
                      >
                        {state === 'expired' ? 'Expired' : state === 'expiring' ? 'Expiring' : 'Live'}
                      </p>
                      <p className="text-[11px] text-muted">
                        checked {formatDate(f.verifiedAt)} · ends {formatDate(f.expiresAt)}
                      </p>
                    </div>
                    <FactEditor fact={{ id: f.id, entityId: id, key: f.key, value: f.value, type: f.type }} />
                  </div>
                );
              })}
            </Card>

            <details className="mt-3">
              <summary className="cursor-pointer text-[13px] text-ink-soft hover:underline">
                Add or update a claim
              </summary>
              <Card className="mt-2 p-4">
                <FactEditor entityId={id} mode="create" />
              </Card>
            </details>
          </section>

          {/* ── prose ───────────────────────────────────────────────────── */}
          <section>
            <h2 className="mb-3 text-[16px] font-semibold">Copy</h2>
            <Card className="divide-y divide-[#EFEDE8]">
              <div className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Short answer</p>
                <p className="mt-1.5 text-[14px] leading-relaxed">{e.answer ?? '—'}</p>
                <p className="mt-2 font-mono text-[11px] text-muted">
                  {e.answer ? `${e.answer.split(/\s+/).length} words` : 'not written'} · target 40–60
                </p>
              </div>
              {blocks.map((b) => (
                <div key={b.id} className="p-4">
                  <p className="text-[14px] font-semibold">{b.heading}</p>
                  <p className="mt-1.5 whitespace-pre-line text-[14px] leading-relaxed text-ink-soft">{b.bodyMd}</p>
                  {b.citedFactIds.length > 0 && (
                    <p className="mt-2 font-mono text-[11px] text-muted">
                      cited_fact_ids: [{b.citedFactIds.join(', ')}]
                    </p>
                  )}
                </div>
              ))}
            </Card>
          </section>

          {faqRows.length > 0 && (
            <section>
              <h2 className="mb-3 text-[16px] font-semibold">FAQ</h2>
              <Card className="divide-y divide-[#EFEDE8]">
                {faqRows.map((f) => (
                  <div key={f.id} className="p-4">
                    <p className="text-[14px] font-medium">{f.question}</p>
                    <p className="mt-1 text-[14px] text-ink-soft">{f.answer}</p>
                  </div>
                ))}
              </Card>
            </section>
          )}
        </div>

        {/* ── sidebar ───────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-6">
          <section>
            <h2 className="mb-3 text-[16px] font-semibold">Editorial state</h2>
            <Card className="p-4">
              <StateControls
                entityId={id}
                current={e.state}
                canPublish={session.role === 'editor' || session.role === 'admin'}
              />
              <dl className="mt-4 flex flex-col gap-1.5 border-t border-[#EFEDE8] pt-3 text-[12px]">
                <Row label="Last verified" value={e.lastVerifiedAt ? formatDate(e.lastVerifiedAt) : '—'} />
                <Row label="Next re-check" value={e.nextRecheckAt ? formatDate(e.nextRecheckAt) : '—'} />
                <Row label="Updated" value={formatDate(e.updatedAt)} />
                <Row label="Slug" value={e.slug} mono />
                {e.wikidataId && <Row label="Wikidata" value={e.wikidataId} mono />}
              </dl>
            </Card>
          </section>

          <section>
            <h2 className="mb-3 text-[16px] font-semibold">Sources ({sourceRows.length})</h2>
            <Card className="divide-y divide-[#EFEDE8]">
              {sourceRows.length === 0 && <p className="p-4 text-[13px] text-ink-soft">None attached.</p>}
              {sourceRows.map(({ s }, i) => (
                <div key={s.id} className="px-4 py-3">
                  <p className="text-[13px]">
                    <span className="font-mono text-muted">[{i + 1}]</span>{' '}
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-link underline underline-offset-2">
                        {s.title}
                      </a>
                    ) : (
                      s.title
                    )}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-muted">
                    {[s.license, s.type, `fetched ${formatDate(s.fetchedAt)}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
              ))}
            </Card>
          </section>

          <section>
            <h2 className="mb-3 text-[16px] font-semibold">Media ({imageRows.length})</h2>
            <Card className="p-4">
              {imageRows.length === 0 ? (
                <p className="text-[13px] text-ink-soft">
                  No imagery. The page renders a designed placeholder rather than an empty box.
                </p>
              ) : (
                <ul className="grid grid-cols-3 gap-2">
                  {imageRows.map(({ img, role }) => (
                    <li key={img.id} className="relative overflow-hidden rounded-lg border border-[#E3E0DA]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={img.localPath ?? img.originalUrl} alt="" className="aspect-[4/3] w-full object-cover" />
                      <span className="absolute left-1 top-1 rounded bg-white/90 px-1 text-[10px] font-semibold">
                        {role}
                      </span>
                      {!img.clearedAt && (
                        <span className="absolute inset-x-0 bottom-0 bg-fact-amber-bg/95 px-1 py-0.5 text-center text-[10px] font-semibold text-fact-amber-fg">
                          not cleared
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <Link href={routes.admin.media()} className="mt-3 inline-block text-[12px] text-link underline underline-offset-2">
                Open media library
              </Link>
            </Card>
          </section>
        </div>
      </div>
    </>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className={mono ? 'font-mono' : ''}>{value}</dd>
    </div>
  );
}
