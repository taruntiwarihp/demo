import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getSession, canPublish } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { FACT_TYPES, isCarFactType } from '@/lib/facts';
import { carModelReview } from '@/lib/cars-admin';
import { carPublishGate } from '@/lib/cars-publish';
import { SPEC_GROUPS } from '@/lib/cars';
import { approveCarSpec, rejectCarSpec, setCarBodyType, setCarModelPublished } from '@/app/admin/cars/actions';
import { Button, Card, PageHeader, StateBadge } from '@/components/admin/ui';

export const metadata = { title: 'Car model review' };
export const dynamic = 'force-dynamic';

const STATUS_TONE: Record<string, string> = {
  held: 'border-fact-amber-bd bg-fact-amber-bg', verified: 'border-[#E3E0DA] bg-white', approved: 'border-fact-green-bd bg-fact-green-bg',
  rejected: 'border-fact-red-bd bg-fact-red-bg/60', dismissed: 'border-[#E3E0DA] bg-[#F6F5F3] opacity-70',
};

/**
 * One model's spec claims, grouped as on the public page (§11.10), each with
 * its verbatim quote, the page it came from and the code checks' verdict.
 * Approve copies a claim into `facts`; Publish puts the model on the site.
 */
export default async function AdminCarModelPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const r = await carModelReview(id);
  if (!r) notFound();
  const { model: m, candidates, facts, docs } = r;
  const editor = canPublish(session);
  const gate = carPublishGate(facts.map((f) => ({ type: f.type, qualifier: f.qualifier, expiresAt: new Date(f.expires_at) })));
  const groupOf = (t: string) => SPEC_GROUPS.find((g) => (g.types as string[]).includes(t))?.group ?? 'Other';
  const groups = [...new Set(SPEC_GROUPS.map((g) => g.group)), 'Other'];

  return (
    <>
      <PageHeader
        title={`${m.brand} ${m.name}`}
        subtitle={`Official page: ${m.official_url}`}
        action={<Link href={routes.admin.cars()} className="text-[14px] underline underline-offset-2">← All car models</Link>}
      />
      <div className="mb-6 flex flex-wrap items-center gap-3 text-[14px]">
        <StateBadge state={m.state} />
        <span>{facts.length} approved spec{facts.length === 1 ? '' : 's'}</span>
        {m.state === 'published' ? (
          editor && (
            <form action={setCarModelPublished.bind(null, m.id, false)}>
              <Button type="submit">Unpublish</Button>
            </form>
          )
        ) : gate.ok ? (
          editor && (
            <form action={setCarModelPublished.bind(null, m.id, true)}>
              <Button type="submit" variant="primary">Publish model</Button>
            </form>
          )
        ) : (
          <span className="text-muted">Not ready to publish: {gate.reasons.join('; ')}.</span>
        )}
        {editor && (
          <form action={setCarBodyType.bind(null, m.id)} className="flex items-center gap-2">
            <label className="text-muted" htmlFor="body">Body type</label>
            <select id="body" name="body" defaultValue={m.body_type ?? ''} className="rounded border border-[#E3E0DA] px-2 py-1">
              <option value="">not set</option>
              {['hatchback', 'sedan', 'suv', 'crossover', 'mpv', 'coupe', 'roadster'].map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <Button type="submit">Save</Button>
          </form>
        )}
      </div>
      {m.last_collect_note && (
        <Card className="mb-6 p-4 text-[13px]">
          <strong>Last read ({m.last_collected_at ? formatDate(m.last_collected_at) : '—'}):</strong> {m.last_collect_note}
        </Card>
      )}

      {candidates.length === 0 && <Card className="p-5 text-[14px] text-muted">No spec claims yet. The night pipeline reads this model when travel work is done (at most 3 models a night).</Card>}

      {groups.map((g) => {
        const list = candidates.filter((c) => groupOf(c.type) === g);
        if (!list.length) return null;
        return (
          <section key={g} className="mb-8">
            <h2 className="mb-3 text-[16px] font-semibold">{g}</h2>
            <ul className="flex flex-col gap-2">
              {list.map((c) => (
                <li key={c.id} className={`rounded-xl border p-4 text-[14px] ${STATUS_TONE[c.status] ?? ''}`}>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-semibold">{isCarFactType(c.type) ? FACT_TYPES[c.type].label : c.type}</span>
                    {c.key !== c.type && <span className="text-muted">{c.key}</span>}
                    <span className="text-[16px]">{c.value}</span>
                    {c.qualifier && <span className="rounded bg-[#ECEAE5] px-1.5 text-[12px]">{c.qualifier}</span>}
                    {c.variant_name && <span className="text-muted">variant: {c.variant_name}</span>}
                    <span className="ml-auto text-[12px] uppercase tracking-wider text-muted">{c.status}</span>
                  </div>
                  <blockquote className="mt-2 border-l-2 border-[#E3E0DA] pl-3 text-ink-soft">“{c.quote}”</blockquote>
                  <p className="mt-1 text-[12px] text-muted">
                    <a href={c.doc_url} target="_blank" rel="noopener nofollow" className="underline underline-offset-2">{c.doc_title ?? c.doc_url}</a>
                    {' · read '}{formatDate(c.retrieved_at)} · {c.extracted_by}
                  </p>
                  {c.reasons.length > 0 && <p className="mt-1 text-[12px] text-fact-red-fg">{c.reasons.join(' · ')}</p>}
                  {c.review_note && <p className="mt-1 text-[12px] text-muted">Note: {c.review_note}</p>}
                  {editor && ['verified', 'held'].includes(c.status) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <form action={approveCarSpec.bind(null, c.id)} className="flex gap-2">
                        <input name="note" placeholder="note (optional)" className="rounded border border-[#E3E0DA] px-2 py-1 text-[13px]" />
                        <Button type="submit" variant="primary">Approve</Button>
                      </form>
                      <form action={rejectCarSpec.bind(null, c.id)}>
                        <Button type="submit" variant="danger">Reject</Button>
                      </form>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {facts.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-[16px] font-semibold">Approved specs (in facts)</h2>
          <ul className="text-[14px]">
            {facts.map((f) => (
              <li key={f.id}>
                {f.type}{f.key !== f.type ? ` / ${f.key}` : ''}{f.variant ? ` (${f.variant})` : ''}: {f.value}{f.qualifier ? ` · ${f.qualifier}` : ''} · expires {formatDate(f.expires_at)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {docs.length > 0 && (
        <section>
          <h2 className="mb-2 text-[16px] font-semibold">Pages read</h2>
          <ul className="text-[13px] text-muted">
            {docs.map((d) => <li key={d.id}>{formatDate(d.retrieved_at)} · {d.url} · {d.chars.toLocaleString('en-IN')} chars</li>)}
          </ul>
        </section>
      )}
    </>
  );
}
