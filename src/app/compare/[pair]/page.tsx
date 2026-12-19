import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { SiteFrame } from '@/components/SiteFrame';
import { Breadcrumbs } from '@/components/primitives';
import { SmartImage } from '@/components/SmartImage';
import { SentenceText, askHref } from '@/components/ask/AnswerView';
import { countVerifiedFacts, getCityHeroes, getEntityCardsByIds, getPublishedCorpus, type ImageRef } from '@/lib/queries';
import { buildCompare, type CompareCell, type CompareResult } from '@/lib/compare';
import { formatDate } from '@/lib/format';

export const revalidate = 3600;

interface Props {
  params: Promise<{ pair: string }>;
}

async function load(pair: string): Promise<CompareResult | null> {
  const r = buildCompare(await getPublishedCorpus(), pair);
  return 'error' in r ? null : r;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pair } = await params;
  const r = await load(pair);
  if (!r) return {};
  const title = `${r.a.name} vs ${r.b.name}`;
  return {
    title,
    description: `${r.a.name} and ${r.b.name} side by side: ${r.factRows} rows of checked facts on both, each with its source. No winner is picked.`,
    alternates: { canonical: `/compare/${r.slug}` },
    // Indexed only with 10+ rows of facts on both sides (roadmap §8.3).
    robots: r.indexable ? undefined : { index: false, follow: true },
  };
}

function Cell({ c, idp }: { c: CompareCell; idp: string }) {
  if (c.empty) return <span className="text-muted">Not verified yet</span>;
  return <SentenceText s={{ segs: c.segs }} idp={idp} />;
}

/**
 * Compare (roadmap §11.7): a grouped table of the facts both sides can have,
 * a neutral summary from a template, and links on. Never declares a winner.
 */
export default async function ComparePage({ params }: Props) {
  const { pair } = await params;
  const r = await load(pair);
  if (!r) notFound();
  if (pair !== r.slug) permanentRedirect(`/compare/${r.slug}`);

  const [verifiedCount, images] = await Promise.all([
    countVerifiedFacts(),
    r.kind === 'city'
      ? getCityHeroes([r.a.id, r.b.id]).then((m) => [m.get(r.a.id) ?? null, m.get(r.b.id) ?? null])
      : getEntityCardsByIds([r.a.id, r.b.id]).then((cs) => [cs.find((c) => c.id === r.a.id)?.image ?? null, cs.find((c) => c.id === r.b.id)?.image ?? null]),
  ]);
  const groups = [...new Set(r.rows.map((x) => x.group))];
  const idp = 'c-';

  return (
    <SiteFrame verifiedCount={verifiedCount}>
      <div className="wg-shell py-10 md:py-14">
        <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Compare', href: '/compare' }, { label: `${r.a.name} vs ${r.b.name}` }]} />
        <p className="wg-kicker mt-6">{r.kind === 'city' ? 'Compare cities' : 'Compare places'}</p>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-[1.06] tracking-[-0.025em] md:text-[52px]">
          {r.a.name} vs {r.b.name}
        </h1>

        <div className="relative mt-7 grid grid-cols-2 gap-3 md:gap-5">
          {[r.a, r.b].map((s, i) => (
            <Link key={s.path} href={s.path} className="wg-card wg-card-hover group relative overflow-hidden">
              <div className="wg-media relative aspect-[4/3] w-full md:aspect-[16/9]">
                <SmartImage image={(images[i] as ImageRef | null) ?? null} alt={s.name} placeholderLabel={s.name} sizes="(max-width: 768px) 50vw, 600px" className="size-full" />
                <div className="wg-scrim" aria-hidden />
                <div className="absolute inset-x-0 bottom-0 p-3 md:p-5">
                  <p className="font-display text-[19px] font-semibold leading-tight text-canvas md:text-[28px]">{s.name}</p>
                  <p className="mt-0.5 text-[12.5px] text-canvas/85 md:text-[14px]">{s.sub}</p>
                </div>
              </div>
            </Link>
          ))}
          <span
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-canvas bg-ink font-display text-[14px] font-semibold italic text-canvas md:size-14 md:text-[17px]"
          >
            vs
          </span>
        </div>

        <section aria-label="Summary" className="mt-8 max-w-[72ch] rounded-[var(--radius-inner)] border border-line border-l-[3px] border-l-accent-500 bg-surface p-5 text-[17px] leading-[1.6] shadow-card md:p-6">
          {r.summary.map((s, i) => (
            <p key={i} className={i ? 'mt-1.5' : ''}>
              <SentenceText s={s} idp={idp} />
            </p>
          ))}
        </section>

        <div className="wg-card mt-8 overflow-x-auto px-4 pb-2 md:px-6" role="region" aria-label="Comparison table" tabIndex={0}>
          <table className="w-full min-w-[560px] border-collapse text-left text-[15px]">
            <thead className="sticky top-0 z-10 bg-surface">
              <tr className="border-b border-line">
                <th scope="col" className="wg-eyebrow w-[26%] py-3 pr-3 text-muted">
                  Detail
                </th>
                <th scope="col" className="w-[37%] py-3 pr-3 font-display text-[17px]">
                  {r.a.name}
                </th>
                <th scope="col" className="w-[37%] py-3 font-display text-[17px]">
                  {r.b.name}
                </th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g}>
                <tr>
                  <th colSpan={3} scope="colgroup" className="wg-eyebrow pb-2 pt-6 text-accent-700">
                    {g}
                  </th>
                </tr>
                {r.rows
                  .filter((x) => x.group === g)
                  .map((row) => (
                    <tr key={row.label} className={`border-b border-line/60 align-top ${row.differs && !row.a.empty && !row.b.empty ? 'bg-accent-50/40' : ''}`}>
                      <th scope="row" className="py-3 pr-3 font-medium text-ink-soft">
                        {row.label}
                      </th>
                      <td className="py-3 pr-3">
                        <Cell c={row.a} idp={idp} />
                      </td>
                      <td className="py-3">
                        <Cell c={row.b} idp={idp} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            ))}
          </table>
        </div>

        {r.footnotes.length > 0 && (
          <section className="mt-10 max-w-[80ch]" aria-labelledby="sources-heading">
            <h2 id="sources-heading" className="font-display text-[22px] font-semibold">
              Sources ({r.footnotes.length})
            </h2>
            <ol className="mt-3 flex flex-col gap-2 text-[14px]">
              {r.footnotes.map((f) => (
                <li key={f.n} id={`${idp}fn-${f.n}`} className="scroll-mt-28">
                  <span className="wg-mono mr-1.5 text-muted">{f.n}.</span>
                  <Link href={f.href} className="font-semibold underline-offset-2 hover:underline">
                    {f.subject}
                  </Link>{' '}
                  <span className="text-ink-soft">
                    · {f.label}: {f.value}
                    {f.verifiedAt ? ` · checked ${formatDate(f.verifiedAt)}` : ''}
                  </span>
                  {f.sources.length > 0 ? (
                    <span className="block text-muted">
                      {f.sources.map((s, i) => (
                        <span key={i}>
                          {i > 0 && '; '}
                          {s.url ? (
                            <a href={s.url} rel="nofollow noopener" target="_blank" className="underline underline-offset-2">
                              {s.publisher ?? s.title}
                            </a>
                          ) : (
                            s.title
                          )}
                        </span>
                      ))}
                    </span>
                  ) : (
                    f.note && <span className="block text-muted">{f.note}</span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        <div className="mt-10 flex flex-wrap gap-2">
          {r.kind === 'city'
            ? [r.a, r.b].map((s) => (
                <Link key={s.slug} href={`/plan?d=${s.slug}`} className="wg-btn wg-btn-secondary">
                  Plan a trip to {s.name} <span aria-hidden>→</span>
                </Link>
              ))
            : [r.a, r.b].map((s) => (
                <Link key={s.slug} href={askHref(`What is near ${s.name}?`)} className="wg-btn wg-btn-secondary">
                  What is near {s.name}? <span aria-hidden>→</span>
                </Link>
              ))}
        </div>
      </div>
    </SiteFrame>
  );
}
