import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { GATE_LABELS, STAGE_ORDER, pipelineOverview } from '@/lib/pipeline-admin';
import { closeConflict, retryJob } from '@/app/admin/pipeline/actions';
import { Card, EmptyRow, PageHeader, StatTile, Table, Td, Th } from '@/components/admin/ui';

export const metadata = { title: 'Content pipeline' };
export const dynamic = 'force-dynamic';

/**
 * The night pipeline at a glance (roadmap §11.11): where jobs are, how the
 * last runs ended, how many Claude CLI calls this month (raw CLI calls show
 * up in no usage report, so this count is the only one there is), why pages
 * fail gates, and the two things that need a person: dead jobs and conflicts.
 */
export default async function PipelinePage() {
  const session = await getSession();
  if (!session) redirect(routes.admin.login());

  const o = await pipelineOverview();
  const byStage = new Map<string, Record<string, number>>();
  for (const r of o.funnel) byStage.set(r.stage, { ...(byStage.get(r.stage) ?? {}), [r.status]: r.n });
  const maxFail = Math.max(1, ...o.gateFails.map((g) => g.n));
  const run = o.lastRun[0];
  const versionCount = (s: string) => o.versions.find((v) => v.status === s)?.n ?? 0;

  return (
    <>
      <PageHeader
        title="Content pipeline"
        subtitle="Night runs collect sources, extract and verify claims, draft copy from verified facts only and gate it. Nothing here publishes itself: every draft waits in the queue for an editor."
        action={<Link href={routes.admin.queue()} className="text-[14px] text-link underline underline-offset-2">Review drafts in the queue →</Link>}
      />

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="CLI calls this month" value={o.calls?.n ?? 0}
          hint={o.calls?.n ? `${o.calls.failed} failed · avg ${Math.round((o.calls.ms ?? 0) / 1000)} s · ${(o.calls.tokens_in ?? 0).toLocaleString('en-IN')} tokens in` : 'none yet'} />
        <StatTile label="Last run" value={run ? run.status.replace(/_/g, ' ') : '—'}
          tone={run?.status === 'done' ? 'good' : run?.status === 'failed' ? 'bad' : run ? 'warn' : 'neutral'}
          hint={run ? `#${run.id} · ${formatDate(run.started_at)} · ${run.calls}/${run.max_calls} calls` : 'never run'} />
        <StatTile label="Drafts in review" value={versionCount('editor_review')} href={routes.admin.queue()} />
        <StatTile label="Drafts that failed a gate" value={versionCount('gate_failed')} tone={versionCount('gate_failed') ? 'warn' : 'neutral'} href={routes.admin.queue()} />
      </div>

      <section className="mb-8" aria-labelledby="funnel">
        <h2 id="funnel" className="mb-3 text-[16px] font-semibold">Jobs by stage</h2>
        <Table>
          <thead>
            <tr><Th>Stage</Th><Th>Queued</Th><Th>Waiting on CLI</Th><Th>Done</Th><Th>Failed (will retry)</Th><Th>Dead</Th></tr>
          </thead>
          <tbody>
            {STAGE_ORDER.map((s) => {
              const r = byStage.get(s) ?? {};
              return (
                <tr key={s}>
                  <Td className="font-medium">{s}</Td>
                  <Td>{(r.queued ?? 0) + (r.running ?? 0)}</Td>
                  <Td>{r.waiting_llm ?? 0}</Td>
                  <Td>{r.done ?? 0}</Td>
                  <Td>{r.failed ?? 0}</Td>
                  <Td className={r.dead ? 'font-semibold text-fact-red-fg' : ''}>{r.dead ?? 0}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </section>

      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="gatefails">
          <h2 id="gatefails" className="mb-3 text-[16px] font-semibold">Gate failures (all versions)</h2>
          <Card className="p-4">
            {o.gateFails.length === 0 ? (
              <p className="text-[14px] text-ink-soft">No gate has failed yet.</p>
            ) : (
              <ul className="space-y-2">
                {o.gateFails.map((g) => (
                  <li key={g.gate} className="grid grid-cols-[11rem_1fr_2.5rem] items-center gap-3 text-[13px]">
                    <span>{g.gate} {GATE_LABELS[g.gate]}</span>
                    <span className="h-3 rounded bg-[#ECEAE5]" aria-hidden>
                      <span className="block h-3 rounded bg-[#C2410C]" style={{ width: `${(g.n / maxFail) * 100}%` }} />
                    </span>
                    <span className="text-right tabular-nums">{g.n}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>

        <section aria-labelledby="runs">
          <h2 id="runs" className="mb-3 text-[16px] font-semibold">Recent runs</h2>
          <Table>
            <thead><tr><Th>Run</Th><Th>Started</Th><Th>Ended as</Th><Th>Calls</Th><Th>Note</Th></tr></thead>
            <tbody>
              {o.lastRun.length === 0 ? <EmptyRow colSpan={5}>No runs yet.</EmptyRow> : o.lastRun.map((r) => (
                <tr key={r.id}>
                  <Td>#{r.id}</Td>
                  <Td className="text-[13px]">{formatDate(r.started_at)}</Td>
                  <Td className="text-[13px]">{r.status.replace(/_/g, ' ')}</Td>
                  <Td className="tabular-nums">{r.calls}/{r.max_calls}</Td>
                  <Td className="text-[13px] text-ink-soft">{r.note ?? '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      </div>

      <section className="mb-8" aria-labelledby="dead">
        <h2 id="dead" className="mb-3 text-[16px] font-semibold">
          Failed and dead jobs <span className="ml-2 text-[13px] font-normal text-ink-soft">dead = 3 failed attempts</span>
        </h2>
        <Table>
          <thead><tr><Th>Job</Th><Th>Entry</Th><Th>Stage</Th><Th>Status</Th><Th>Last error</Th><Th /></tr></thead>
          <tbody>
            {o.dead.length === 0 ? <EmptyRow colSpan={6}>No failed jobs.</EmptyRow> : o.dead.map((j) => (
              <tr key={j.id}>
                <Td>#{j.id}</Td>
                <Td><Link href={routes.admin.entity(j.target_id)} className="hover:underline">{j.name ?? `#${j.target_id}`}</Link></Td>
                <Td>{j.stage}</Td>
                <Td className={j.status === 'dead' ? 'font-semibold text-fact-red-fg' : ''}>{j.status} ({j.attempts})</Td>
                <Td className="max-w-[48ch] truncate text-[12px] text-ink-soft"><span title={j.last_error ?? ''}>{j.last_error ?? '—'}</span></Td>
                <Td>
                  <form action={retryJob.bind(null, j.id)}>
                    <button className="text-[12px] text-link underline underline-offset-2">Retry next run</button>
                  </form>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </section>

      <section className="mb-8" aria-labelledby="conflicts">
        <h2 id="conflicts" className="mb-3 text-[16px] font-semibold">
          Open conflicts <span className="ml-2 text-[13px] font-normal text-ink-soft">sources disagree; a person decides, never a model</span>
        </h2>
        <Table>
          <thead><tr><Th>Entry</Th><Th>Claim</Th><Th>What each source says</Th><Th /></tr></thead>
          <tbody>
            {o.conflicts.length === 0 ? <EmptyRow colSpan={4}>No open conflicts.</EmptyRow> : o.conflicts.map((c) => (
              <tr key={c.id}>
                <Td><Link href={routes.admin.entity(c.entity_id)} className="font-medium hover:underline">{c.name}</Link></Td>
                <Td className="text-[13px]">{c.key}</Td>
                <Td className="text-[13px]">
                  <ul className="space-y-1">
                    {c.claims.map((cl, i) => (
                      <li key={i}><strong>{cl.value}</strong> <span className="text-ink-soft">— {cl.source}{cl.quote ? `: “${cl.quote.slice(0, 140)}”` : ''}</span></li>
                    ))}
                  </ul>
                </Td>
                <Td>
                  <div className="flex flex-col gap-1">
                    <form action={closeConflict.bind(null, c.id, 'resolved')}>
                      <button className="text-[12px] text-link underline underline-offset-2">Resolved (fact fixed)</button>
                    </form>
                    <form action={closeConflict.bind(null, c.id, 'dismissed')}>
                      <button className="text-[12px] text-ink-soft underline underline-offset-2">Dismiss (live fact stands)</button>
                    </form>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </section>

      <section aria-labelledby="stopped">
        <h2 id="stopped" className="mb-3 text-[16px] font-semibold">
          Stopped before writing <span className="ml-2 text-[13px] font-normal text-ink-soft">too few checked facts to pass the completeness gate</span>
        </h2>
        <Table>
          <thead><tr><Th>Entry</Th><Th>Why</Th><Th>Wikidata found</Th><Th>When</Th></tr></thead>
          <tbody>
            {o.stopped.length === 0 ? <EmptyRow colSpan={4}>None.</EmptyRow> : o.stopped.map((s) => (
              <tr key={s.target_id}>
                <Td><Link href={routes.admin.entity(s.target_id)} className="hover:underline">{s.name ?? `#${s.target_id}`}</Link></Td>
                <Td className="text-[13px]">{s.stopped}</Td>
                <Td className="text-[13px]">{s.suggestion ?? '—'}</Td>
                <Td className="text-[13px] text-ink-soft">{formatDate(s.updated_at)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </section>
    </>
  );
}
