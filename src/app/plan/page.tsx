import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs } from '@/components/primitives';
import { SentenceText } from '@/components/ask/AnswerView';
import { MiniMap } from '@/components/map/MiniMap';
import { PlanActions, SavedPlans } from '@/components/plan/PlanActions';
import { countVerifiedFacts, getPublishedCorpus } from '@/lib/queries';
import { buildPlan, MAX_DAYS, moveStop, orderString, PACES, parsePlanParams, planQuery, type PlanResult } from '@/lib/planner';
import { CATEGORIES, CATEGORY_META } from '@/lib/routes';
import { formatDate, formatDistance } from '@/lib/format';
import { WEEKDAYS, WEEKDAY_NAMES } from '@/lib/ask/time';

export const dynamic = 'force-dynamic';

type SP = Record<string, string | string[] | undefined>;
interface Props {
  searchParams: Promise<SP>;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const has = Object.keys(sp).length > 0;
  return {
    title: 'Plan a trip',
    description: 'Build a 1–5 day outline from the places FactTrail has checked, grouped by distance, with opening days respected. Share it by link.',
    alternates: { canonical: '/plan' },
    robots: has ? { index: false, follow: true } : undefined,
  };
}

/**
 * Trip planner (roadmap §11.8, light). Everything is in the URL, so the page
 * is a plain GET form and a plan is shared by its link. Distances are straight
 * lines ("~2.4 km from the previous stop"), never travel times.
 */
export default async function PlanPage({ searchParams }: Props) {
  const sp = await searchParams;
  const [verifiedCount, corpus] = await Promise.all([countVerifiedFacts(), getPublishedCorpus()]);
  const input = parsePlanParams({ days: '2', ...sp });
  const result = input ? buildPlan(corpus, input) : null;
  const plan = result && !('error' in result) ? (result as PlanResult) : null;
  const sel = input ?? { city: '', days: 2, interests: ['places', 'food'], pace: 'standard', start: null, order: null };
  const url = plan ? `/plan?${planQuery(plan.input)}` : '';
  const title = plan ? `${plan.days.length}-day plan for ${plan.city.name}` : 'Plan a trip';

  return (
    <SiteFrame verifiedCount={verifiedCount}>
      <div className="mx-auto w-full max-w-[960px] px-5 py-10 md:py-14">
        <div className="wg-no-print">
          <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Plan a trip' }]} />
        </div>
        <h1 className="mt-5 font-display text-[34px] font-semibold tracking-[-0.02em] md:text-[44px]">{plan ? title : 'Plan a trip'}</h1>
        <p className="mt-2 text-[16px] text-ink-soft">
          Days built from checked places, grouped by distance. No prices, no account. Distances are straight lines, not travel times.
        </p>

        <form action="/plan" method="get" className="wg-no-print mt-6 grid gap-4 rounded-[var(--radius-inner)] border border-line bg-surface p-5 md:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-[14px] font-medium">
            Destination
            <select name="d" defaultValue={sel.city} required className="min-h-11 rounded-full border border-line bg-canvas px-4 text-[16px]">
              <option value="" disabled>
                Choose a city…
              </option>
              {corpus.cities.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[14px] font-medium">
            Days
            <select name="days" defaultValue={String(sel.days)} className="min-h-11 rounded-full border border-line bg-canvas px-4 text-[16px]">
              {Array.from({ length: MAX_DAYS }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'day' : 'days'}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-[14px] font-medium">Interests</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <label key={c} className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-[14px] has-[:checked]:border-accent-500 has-[:checked]:bg-accent-50">
                  <input type="checkbox" name="i" value={c} defaultChecked={sel.interests.includes(c)} />
                  {CATEGORY_META[c].label}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-[14px] font-medium">Pace</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {PACES.map((p) => (
                <label key={p} className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-[14px] capitalize has-[:checked]:border-accent-500 has-[:checked]:bg-accent-50">
                  <input type="radio" name="pace" value={p} defaultChecked={sel.pace === p} />
                  {p}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1.5 text-[14px] font-medium">
            First day (optional, checks closed days)
            <select name="start" defaultValue={sel.start ?? ''} className="min-h-11 rounded-full border border-line bg-canvas px-4 text-[16px]">
              <option value="">Any day</option>
              {WEEKDAYS.map((d) => (
                <option key={d} value={d}>
                  {WEEKDAY_NAMES[d]}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button type="submit" className="min-h-11 w-full rounded-full bg-accent-500 px-6 text-[16px] font-semibold text-ink">
              Build the plan
            </button>
          </div>
        </form>

        {input && result && 'error' in result && (
          <p role="status" className="mt-8 rounded-[var(--radius-inner)] border border-line bg-sunk p-5 text-[16px]">
            {result.error === 'not_found'
              ? 'FactTrail has no guide for that destination yet. Choose a city from the list.'
              : `FactTrail has no mapped entries for these interests in ${result.city?.name ?? 'that city'} yet. Try other interests.`}
          </p>
        )}

        {plan && (
          <div className="mt-8">
            <PlanActions url={url} title={title} />
            {plan.notes.length > 0 && (
              <ul className="mt-5 flex flex-col gap-1 text-[15px] text-ink-soft">
                {plan.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
            <nav aria-label="Jump to a day" className="wg-no-print mt-6 flex flex-wrap gap-2">
              {plan.days.map((d) => (
                <a key={d.n} href={`#day-${d.n}`} className="inline-flex min-h-10 items-center rounded-full bg-accent-50 px-4 text-[14px] font-semibold text-accent-700">
                  Day {d.n}
                  {d.weekday ? ` · ${WEEKDAY_NAMES[d.weekday].slice(0, 3)}` : ''}
                </a>
              ))}
            </nav>

            {plan.days.map((d, di) => (
              <section key={d.n} id={`day-${d.n}`} className="mt-10 scroll-mt-28 break-inside-avoid">
                <h2 className="font-display text-[24px] font-semibold">
                  Day {d.n}
                  {d.weekday ? `, ${WEEKDAY_NAMES[d.weekday]}` : ''}
                  <span className="ml-3 text-[14px] font-normal text-muted">
                    {d.stops.length} stops{d.hopsM > 0 ? ` · ~${formatDistance(d.hopsM)} between stops in all` : ''}
                  </span>
                </h2>
                <div className="mt-4 grid gap-5 md:grid-cols-[minmax(0,1fr)_340px]">
                  <ol className="flex flex-col gap-3">
                    {d.stops.map((s, si) => {
                      const move = (dir: 'up' | 'down' | 'next' | 'prev') => {
                        const o = moveStop(plan.days, di, si, dir);
                        return o && o !== orderString(plan.days) ? `/plan?${planQuery(plan.input, o)}` : null;
                      };
                      const moves = [
                        { dir: 'up' as const, label: 'Earlier' },
                        { dir: 'down' as const, label: 'Later' },
                        { dir: 'prev' as const, label: 'To previous day' },
                        { dir: 'next' as const, label: 'To next day' },
                      ].map((m) => ({ ...m, href: move(m.dir) })).filter((m) => m.href);
                      return (
                        <li key={s.entityId} className="rounded-[var(--radius-inner)] border border-line bg-surface p-4">
                          <div className="flex items-baseline gap-3">
                            <span className="grid size-7 flex-none place-items-center rounded-full bg-accent-700 text-[13px] font-bold text-white">{si + 1}</span>
                            <div className="min-w-0">
                              <Link href={s.path} className="font-semibold underline-offset-2 hover:underline">
                                {s.name}
                              </Link>
                              <span className="ml-2 text-[13px] text-muted">{s.typeLabel}</span>
                              {s.fromPrevM !== null && <p className="text-[13px] text-muted">~{formatDistance(s.fromPrevM)} from the previous stop</p>}
                              {(s.hours || s.duration) && (
                                <p className="mt-1 text-[15px] text-ink-soft">
                                  {s.hours && <SentenceText s={s.hours} idp="p-" />} {s.duration && <SentenceText s={s.duration} idp="p-" />}
                                </p>
                              )}
                              {s.closedNote && <p className="mt-1 text-[14px] font-medium text-red-700">{s.closedNote}</p>}
                            </div>
                          </div>
                          {moves.length > 0 && (
                            <p className="wg-no-print mt-2 flex flex-wrap gap-x-3 gap-y-1 pl-10 text-[13px]">
                              {moves.map((m) => (
                                <Link key={m.dir} href={m.href!} className="text-ink-soft underline underline-offset-2 hover:text-accent-700" aria-label={`Move ${s.name}: ${m.label.toLowerCase()}`}>
                                  {m.label}
                                </Link>
                              ))}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  <MiniMap pins={d.stops.map((s) => ({ name: s.name, href: s.path, lat: s.lat, lon: s.lon, category: s.category }))} label={`Map of day ${d.n}`} line height={300} />
                </div>
              </section>
            ))}

            {plan.footnotes.length > 0 && (
              <section className="mt-12" aria-labelledby="plan-sources">
                <h2 id="plan-sources" className="font-display text-[20px] font-semibold">
                  Sources
                </h2>
                <ol className="mt-3 flex flex-col gap-1.5 text-[14px]">
                  {plan.footnotes.map((f) => (
                    <li key={f.n} id={`p-fn-${f.n}`}>
                      <span className="wg-mono mr-1.5 text-muted">{f.n}.</span>
                      {f.subject} · {f.label}: {f.value}
                      {f.verifiedAt ? ` · checked ${formatDate(f.verifiedAt)}` : ''}
                      {f.sources[0] ? ` · ${f.sources[0].publisher ?? f.sources[0].title}` : ''}
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        )}

        {!plan && <SavedPlans />}
      </div>
    </SiteFrame>
  );
}
