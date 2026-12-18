import Link from 'next/link';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { SiteFrame } from '@/components/SiteFrame';
import { EntityCard } from '@/components/cards';
import { Breadcrumbs } from '@/components/primitives';
import { ReportError } from '@/components/ReportError';
import { AnswerView, askHref } from '@/components/ask/AnswerView';
import { MiniMap } from '@/components/map/MiniMap';
import { countVerifiedFacts, getEntityCardsByIds, getPublishedCorpus } from '@/lib/queries';
import { clientIp, isSmoke } from '@/lib/client-ip';
import { ASK_LIMIT, limiter } from '@/lib/rate-limit';
import { parseCtx, runAsk } from '@/lib/ask/server';
import { coverageLines, starterQuestions } from '@/lib/ask/answer';
import { SentenceText } from '@/components/ask/AnswerView';

export const dynamic = 'force-dynamic';

interface Props {
  searchParams: Promise<{ q?: string; ctx?: string }>;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q } = await searchParams;
  return {
    title: q ? `${q.slice(0, 80)} · Ask FactTrail` : 'Ask FactTrail',
    description: 'Ask about places, food, culture and experiences in the cities FactTrail covers. Every answer comes from checked facts, each with its source.',
    alternates: { canonical: '/ask' },
    // An answer page is a view of facts that live on their own pages.
    robots: q ? { index: false, follow: true } : undefined,
  };
}

/**
 * Ask FactTrail (roadmap §11.6). Rules, not a model: the question is parsed
 * with the search gazetteer and keyword maps, answered by SQL over published
 * rows (lib/ask), and written from templates with a footnote per fact.
 */
export default async function AskPage({ searchParams }: Props) {
  const { q: rawQ = '', ctx: rawCtx } = await searchParams;
  const q = rawQ.trim().slice(0, 300);
  const h = await headers();
  const [verifiedCount, corpus] = await Promise.all([countVerifiedFacts(), getPublishedCorpus()]);
  const ctx = parseCtx(rawCtx);
  const limited = q ? !limiter('ask-page', ASK_LIMIT)(clientIp(h)) : false;
  const answer = q && !limited ? await runAsk(q, { ctx, source: 'page', smoke: isSmoke(h) }) : null;
  const cards = answer ? await getEntityCardsByIds(answer.cardIds) : [];
  const cov = coverageLines(corpus);

  return (
    <SiteFrame verifiedCount={verifiedCount}>
      <div className="mx-auto w-full max-w-[760px] px-5 py-10 md:py-14">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Ask FactTrail' }]} />
        <h1 className="mt-5 font-display text-[34px] font-semibold tracking-[-0.02em] md:text-[44px]">Ask FactTrail</h1>
        <p className="mt-2 text-[16px] text-ink-soft">Answers come only from checked facts, each with its source. No guesses.</p>

        <form action="/ask" method="get" className="mt-6 flex gap-2" role="search">
          <label htmlFor="ask-q" className="sr-only">
            Your question
          </label>
          <input
            id="ask-q"
            name="q"
            defaultValue={q}
            maxLength={300}
            required
            placeholder="When is Amer Fort open?"
            className="min-h-12 min-w-0 flex-1 rounded-full border border-line bg-surface px-5 text-[16px] outline-none focus:border-accent-500"
          />
          {rawCtx && <input type="hidden" name="ctx" value={rawCtx} />}
          <button type="submit" className="min-h-12 rounded-full bg-accent-500 px-6 text-[16px] font-semibold text-ink">
            Ask
          </button>
        </form>

        {limited && (
          <p role="status" className="mt-8 rounded-[var(--radius-inner)] border border-line bg-sunk p-5 text-[16px]">
            That is a lot of questions in one minute. Wait a moment, then ask again.
          </p>
        )}

        {answer && (
          <section aria-label="Answer" className="mt-8">
            <h2 className="sr-only">Answer</h2>
            <AnswerView answer={answer} idp="a-" ctx={rawCtx} />
            {answer.pins.length > 0 && (
              <div className="mt-6">
                <MiniMap pins={answer.pins} label="Map of the places in this answer" />
              </div>
            )}
            {cards.length > 0 && (
              <ul className="mt-8 grid gap-4 sm:grid-cols-2">
                {cards.map((c) => (
                  <li key={c.id}>
                    <EntityCard entity={c} />
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-8">
              <ReportError path={askHref(q, rawCtx)} />
            </div>
          </section>
        )}

        {!q && (
          <>
            <section className="mt-10" aria-labelledby="try-heading">
              <h2 id="try-heading" className="font-display text-[22px] font-semibold">
                Try one of these
              </h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {starterQuestions(corpus).map((s) => (
                  <li key={s}>
                    <Link href={askHref(s)} className="wg-card wg-card-hover flex min-h-16 items-center p-4 text-[16px] font-medium">
                      {s}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section className="mt-12" aria-labelledby="cover-heading">
              <h2 id="cover-heading" className="font-display text-[22px] font-semibold">
                What FactTrail can answer
              </h2>
              <div className="mt-3 flex flex-col gap-2 text-[16px] leading-relaxed">
                {cov.lead.map((s, i) => (
                  <p key={i}>
                    <SentenceText s={s} idp="c-" />
                  </p>
                ))}
                <p>It does not cover hotels, bookings, weather or visas.</p>
              </div>
              <ul className="mt-4 flex flex-wrap gap-2">
                {cov.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-[14px] font-medium hover:border-accent-500">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </SiteFrame>
  );
}
