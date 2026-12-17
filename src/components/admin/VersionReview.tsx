import Link from 'next/link';
import { approveVersion, rejectVersion } from '@/app/admin/pipeline/actions';
import { GATE_LABELS, type ReviewVersion } from '@/lib/pipeline-admin';
import { routes } from '@/lib/routes';
import { formatDate } from '@/lib/format';
import { wordDiff } from '@/pipeline/text';
import { Button, StateBadge } from '@/components/admin/ui';

/**
 * One generated version, as an editor reviews it: every gate with its reasons,
 * the judge's notes, and a word diff against what the page says now.
 * Approve publishes this copy (editor only); reject keeps the current copy.
 */
export function VersionReview({ v }: { v: ReviewVersion }) {
  const criticalFailed = v.scores.some((s) => s.critical && !s.passed);
  const blocksText = (bs: { heading: string; bodyMd: string }[]) => bs.map((b) => `${b.heading}\n${b.bodyMd}`).join('\n\n');
  const faqsText = (fs: { question: string; answer: string }[]) => fs.map((f) => `${f.question}\n${f.answer}`).join('\n\n');

  return (
    <article className="rounded-xl border border-[#E3E0DA] bg-white p-5" aria-labelledby={`v${v.id}-title`}>
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 id={`v${v.id}-title`} className="text-[16px] font-semibold">
          <Link href={routes.admin.entity(v.entityId)} className="hover:underline">{v.entityName}</Link>
          {v.cityName && <span className="ml-2 text-[13px] font-normal text-ink-soft">{v.cityName}</span>}
        </h3>
        <StateBadge state={v.status} />
        <span className="text-[12px] text-ink-soft">
          version {v.id} · {v.model} · {v.promptVersion} · rewrite {v.rewriteNo} · {formatDate(v.createdAt)}
          {v.entityState !== 'published' ? ` · page is ${v.entityState.replace(/_/g, ' ')} (not public)` : ''}
        </span>
      </header>

      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Gate results">
        {v.scores.map((s) => (
          <li
            key={s.gate}
            title={s.reasons.join('\n') || 'passed'}
            className={`rounded-full border px-2 py-0.5 text-[12px] font-semibold ${
              s.passed ? 'border-[#BFE3C9] bg-[#EEF8F1] text-[#1E6B37]'
                : s.critical ? 'border-fact-red-bd bg-fact-red-bg text-fact-red-fg' : 'border-[#F1D9A6] bg-[#FDF6E7] text-[#7A5200]'
            }`}
          >
            {s.passed ? '✓' : '✗'} {s.gate} {GATE_LABELS[s.gate]}{s.score != null && s.gate >= 'G8' ? ` ${s.score}/5` : ''}
          </li>
        ))}
      </ul>

      {v.scores.some((s) => s.reasons.length) && (
        <details className="mt-3 text-[13px]" open={criticalFailed}>
          <summary className="cursor-pointer font-medium">Gate reasons</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-soft">
            {v.scores.flatMap((s) => s.reasons.map((r, i) => (
              <li key={`${s.gate}-${i}`}><strong className="text-ink">{s.gate}</strong> {r}</li>
            )))}
          </ul>
        </details>
      )}

      {v.judge && (
        <p className="mt-2 text-[13px] text-ink-soft">
          Judge: usefulness {v.judge.usefulness}/5, editorial {v.judge.editorial}/5
          {v.judge.notes?.length ? ` — ${v.judge.notes.join(' · ')}` : ''}
        </p>
      )}
      {v.wikidataSuggestion && (
        <p className="mt-1 text-[13px] text-ink-soft">
          Research used Wikidata item{' '}
          <a className="text-link underline" href={`https://www.wikidata.org/wiki/${v.wikidataSuggestion}`} target="_blank" rel="noreferrer">
            {v.wikidataSuggestion}
          </a>{' '}
          (found by name and position, within 3 km, and written to the entry; its stored id was empty or pointed elsewhere).
        </p>
      )}

      <details className="mt-4">
        <summary className="cursor-pointer text-[14px] font-medium">Changes against the live copy</summary>
        <div className="mt-3 space-y-4">
          <Diff label="Answer" before={v.current.answer} after={v.answer} />
          <Diff label="Blocks" before={blocksText(v.current.blocks)} after={blocksText(v.blocks)} />
          <Diff label="FAQs" before={faqsText(v.current.faqs)} after={faqsText(v.faqs)} />
        </div>
      </details>

      <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-[#EFEDE8] pt-4">
        <form action={approveVersion.bind(null, v.id)} className="flex items-end gap-2">
          <label className="text-[12px] text-ink-soft">
            Note
            <input name="note" className="ml-2 h-9 w-56 rounded-lg border border-[#E3E0DA] px-2 text-[13px]" />
          </label>
          <Button variant="primary" type="submit" disabled={criticalFailed || v.status !== 'editor_review'}>
            {v.entityState === 'published' ? 'Approve and publish' : 'Approve'}
          </Button>
        </form>
        <form action={rejectVersion.bind(null, v.id)}>
          <Button variant="danger" type="submit">Reject (keep current copy)</Button>
        </form>
        {criticalFailed && (
          <span className="text-[12px] text-fact-red-fg">A critical gate failed: this version cannot be published.</span>
        )}
      </div>
    </article>
  );
}

function Diff({ label, before, after }: { label: string; before: string; after: string }) {
  const parts = wordDiff(before, after);
  const kept = parts.filter((p) => p.op === 'same').reduce((n, p) => n + p.text.length, 0);
  // A full rewrite reads better side by side than as a word-by-word strike-through.
  if (kept < 0.4 * Math.max(before.length, after.length)) {
    return (
      <section>
        <h4 className="text-[12px] font-semibold uppercase tracking-wider text-muted">{label} (rewritten)</h4>
        <div className="mt-1 grid gap-3 md:grid-cols-2">
          <div className="rounded-lg bg-[#FDF2F2] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7F1D1D]">Live now</p>
            <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed">{before || '—'}</p>
          </div>
          <div className="rounded-lg bg-[#EFF8F2] p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#14532D]">This draft</p>
            <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed">{after || '—'}</p>
          </div>
        </div>
      </section>
    );
  }
  return (
    <section>
      <h4 className="text-[12px] font-semibold uppercase tracking-wider text-muted">{label}</h4>
      <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed">
        {parts.map((p, i) =>
          p.op === 'same' ? <span key={i}>{p.text}</span>
            : p.op === 'add' ? <ins key={i} className="bg-[#E3F5E8] text-[#14532D] no-underline">{p.text}</ins>
            : <del key={i} className="bg-[#FDE8E8] text-[#7F1D1D]">{p.text}</del>,
        )}
      </p>
    </section>
  );
}
