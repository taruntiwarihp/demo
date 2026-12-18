import Link from 'next/link';
import type { AskAnswer } from '@/lib/ask/answer';
import type { Footnote, Sentence } from '@/lib/ask/cite';
import { formatDate } from '@/lib/format';

/* Renders an Ask answer. No 'use client' and no server imports, so the /ask
   page (server) and the contextual panel (client, from /api/ask JSON) share
   it. `idp` prefixes the footnote anchors so two answers on one page never
   share an id. */

export function askHref(q: string, ctx?: string): string {
  const p = new URLSearchParams({ q });
  if (ctx) p.set('ctx', ctx);
  return `/ask?${p.toString()}`;
}

export function SentenceText({ s, idp }: { s: Sentence; idp: string }) {
  return (
    <>
      {s.segs.map((seg, i) =>
        typeof seg === 'string' ? (
          <span key={i}>{seg}</span>
        ) : (
          <sup key={i} className="ml-0.5">
            <a
              href={`#${idp}fn-${seg.ref}`}
              className="rounded px-0.5 text-[11px] font-semibold text-accent-700 underline-offset-2 hover:underline"
              aria-label={`Source ${seg.ref}`}
            >
              {seg.ref}
            </a>
          </sup>
        ),
      )}
    </>
  );
}

function FootnoteItem({ f, idp }: { f: Footnote; idp: string }) {
  return (
    <li id={`${idp}fn-${f.n}`} className="scroll-mt-28 text-[14px] leading-relaxed">
      <span className="wg-mono mr-1.5 text-muted">{f.n}.</span>
      <Link href={f.href} className="font-semibold underline-offset-2 hover:underline">
        {f.subject}
      </Link>
      <span className="text-ink-soft">
        {' '}
        · {f.label}: {f.value}
        {f.verifiedAt ? ` · checked ${formatDate(f.verifiedAt)}` : ''}
      </span>
      {f.sources.length > 0 ? (
        <span className="block text-[13px] text-muted">
          Source{f.sources.length > 1 ? 's' : ''}:{' '}
          {f.sources.map((s, i) => (
            <span key={i}>
              {i > 0 && '; '}
              {s.url ? (
                <a href={s.url} rel="nofollow noopener" target="_blank" className="underline underline-offset-2 hover:text-ink-soft">
                  {s.publisher ?? s.title}
                </a>
              ) : (
                <span>{s.title}</span>
              )}
            </span>
          ))}
        </span>
      ) : (
        f.note && <span className="block text-[13px] text-muted">{f.note}</span>
      )}
    </li>
  );
}

export function AnswerView({ answer, idp = 'a-', ctx, compact = false }: { answer: AskAnswer; idp?: string; ctx?: string; compact?: boolean }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 text-[17px] leading-[1.6]">
        {answer.lead.map((s, i) => (
          <p key={i}>
            <SentenceText s={s} idp={idp} />
          </p>
        ))}
      </div>

      {answer.items.length > 0 && (
        <ul className="flex flex-col divide-y divide-line rounded-[var(--radius-inner)] border border-line bg-surface">
          {answer.items.map((it, i) => (
            <li key={i} className="p-4">
              <Link href={it.href} className="font-semibold underline-offset-2 hover:text-accent-700 hover:underline">
                {it.title}
              </Link>
              {it.sub && <span className="ml-2 text-[13px] text-muted">{it.sub}</span>}
              {it.lines.length > 0 && (
                <p className="mt-1 text-[15px] text-ink-soft">
                  {it.lines.map((s, j) => (
                    <span key={j}>
                      {j > 0 && ' '}
                      <SentenceText s={s} idp={idp} />
                    </span>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {answer.after.length > 0 && (
        <div className="flex flex-col gap-2 text-[16px] leading-[1.6]">
          {answer.after.map((s, i) => (
            <p key={i}>
              <SentenceText s={s} idp={idp} />
            </p>
          ))}
        </div>
      )}

      {answer.links.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Pages to open">
          {answer.links.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-[14px] font-medium transition-colors hover:border-accent-500 hover:text-accent-700"
              >
                {l.label} <span aria-hidden className="ml-1.5">→</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {answer.footnotes.length > 0 && (
        <details className="group rounded-[var(--radius-inner)] border border-line bg-sunk/50 p-4" open={!compact}>
          <summary className="cursor-pointer list-none text-[15px] font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="mr-2 inline-block transition-transform group-open:rotate-90">›</span>
            Sources ({answer.footnotes.length})
          </summary>
          <ol className="mt-3 flex flex-col gap-2.5">
            {answer.footnotes.map((f) => (
              <FootnoteItem key={f.n} f={f} idp={idp} />
            ))}
          </ol>
        </details>
      )}

      {answer.followUps.length > 0 && (
        <div>
          <h3 className="wg-eyebrow text-muted">Ask next</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {answer.followUps.map((q) => (
              <li key={q}>
                <Link
                  href={askHref(q, ctx)}
                  className="inline-flex min-h-10 items-center rounded-full bg-accent-50 px-4 text-[14px] font-medium text-accent-700 transition-colors hover:bg-accent-500/20"
                >
                  {q}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
