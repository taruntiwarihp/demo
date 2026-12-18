'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import type { AskAnswer } from '@/lib/ask/answer';
import { AnswerView, askHref } from './AnswerView';

/**
 * "Ask about this place": a right-hand drawer on desktop, a sheet on phones,
 * opened from city and entity pages (roadmap §11.6). The page's place is the
 * context, so "When is it open?" needs no name. Answers come from /api/ask,
 * which is the same rule-based, database-only path as /ask.
 */
export function AskPanel({ ctx, subject, suggestions }: { ctx: string; subject: string; suggestions: string[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [state, setState] = useState<{ status: 'idle' | 'loading' | 'done' | 'error'; answer?: AskAnswer; message?: string }>({ status: 'idle' });
  const input = useRef<HTMLInputElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text) return;
    setQ(text);
    setState({ status: 'loading' });
    try {
      const res = await fetch(`/api/ask?${new URLSearchParams({ q: text, ctx })}`, { headers: { accept: 'application/json' } });
      if (res.status === 429) return setState({ status: 'error', message: 'Too many questions in a minute. Try again shortly.' });
      if (!res.ok) return setState({ status: 'error', message: 'That did not work. Try again.' });
      const body = (await res.json()) as { answer: AskAnswer };
      setState({ status: 'done', answer: body.answer });
    } catch {
      setState({ status: 'error', message: 'That did not work. Check your connection.' });
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="wg-no-print inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface px-5 text-[15px] font-semibold transition-colors hover:border-accent-500 hover:text-accent-700"
        aria-haspopup="dialog"
      >
        <span aria-hidden>?</span> Ask about {subject}
      </button>

      {open && (
        <div className="wg-no-print fixed inset-0 z-[60]">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} tabIndex={-1} />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="absolute inset-x-0 bottom-0 flex h-[88vh] flex-col rounded-t-[20px] bg-canvas shadow-xl md:inset-y-0 md:left-auto md:right-0 md:h-full md:w-[440px] md:rounded-none"
          >
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 id={titleId} className="font-display text-[19px] font-semibold">
                Ask about {subject}
              </h2>
              <button type="button" onClick={() => setOpen(false)} className="grid size-10 place-items-center rounded-full hover:bg-sunk" aria-label="Close the panel">
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void ask(q);
                }}
                className="flex gap-2"
              >
                <label className="sr-only" htmlFor={`${titleId}-q`}>
                  Your question
                </label>
                <input
                  id={`${titleId}-q`}
                  ref={input}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  maxLength={300}
                  placeholder="When is it open?"
                  className="min-h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-[15px] outline-none focus:border-accent-500"
                />
                <button type="submit" className="min-h-11 rounded-full bg-accent-500 px-5 text-[15px] font-semibold text-ink">
                  Ask
                </button>
              </form>

              {state.status === 'idle' && (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        onClick={() => void ask(s)}
                        className="min-h-10 rounded-full bg-accent-50 px-4 text-left text-[14px] font-medium text-accent-700 hover:bg-accent-500/20"
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {state.status === 'loading' && (
                <div className="mt-6 flex flex-col gap-3" aria-busy="true" aria-label="Finding the answer">
                  <div className="wg-skeleton h-5 w-11/12 rounded" />
                  <div className="wg-skeleton h-5 w-9/12 rounded" />
                  <div className="wg-skeleton h-20 w-full rounded" />
                </div>
              )}
              {state.status === 'error' && (
                <p role="status" className="mt-6 text-[15px] text-ink-soft">
                  {state.message}
                </p>
              )}
              {state.status === 'done' && state.answer && (
                <div className="mt-6" aria-live="polite">
                  <AnswerView answer={state.answer} idp="panel-" ctx={ctx} compact />
                  <p className="mt-5 text-[13px] text-muted">
                    <Link href={askHref(state.answer.question, ctx)} className="underline underline-offset-2">
                      Open this answer on its own page
                    </Link>
                  </p>
                </div>
              )}
              <p className="mt-6 text-[12px] text-muted">Answers come only from FactTrail&apos;s checked facts, with a source for each.</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
