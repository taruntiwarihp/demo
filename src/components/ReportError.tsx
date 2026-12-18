'use client';

import { useActionState, useEffect, useRef } from 'react';
import { reportError, type ReportState } from '@/app/actions/report';

/**
 * "Spotted a mistake?" — a small form under the sources. Works without
 * JavaScript too (a server action is a plain form POST).
 *
 * It has the id `report-error`, so any "Report an error" link on the page can
 * point here. A link carrying `data-report-fact` (the Verified facts card)
 * also opens the form and starts the message with that fact. A link clicked
 * inside an open popover closes the popover, so the form is not hidden under it.
 */
export function ReportError({ path, entityId }: { path: string; entityId?: number }) {
  const [state, action, pending] = useActionState<ReportState, FormData>(reportError, null);
  const box = useRef<HTMLDetailsElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href^="#"]');
      if (!a) return;
      const pop = a.closest('[popover]') as HTMLElement | null;
      if (pop && typeof pop.hidePopover === 'function') {
        try { pop.hidePopover(); } catch { /* already closed */ }
      }
      if (a.getAttribute('href') !== '#report-error' || !box.current) return;
      box.current.open = true;
      const about = a.getAttribute('data-report-fact');
      if (about && text.current && !text.current.value.trim()) text.current.value = `About "${about}": `;
      requestAnimationFrame(() => text.current?.focus({ preventScroll: true }));
    };
    document.addEventListener('click', onClick);
    if (window.location.hash === '#report-error' && box.current) box.current.open = true;
    return () => document.removeEventListener('click', onClick);
  }, []);

  return (
    <details ref={box} id="report-error" className="wg-card group scroll-mt-40 p-5">
      <summary className="flex min-h-11 cursor-pointer list-none items-center text-[15px] font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="mr-2 inline-block transition-transform group-open:rotate-90">›</span>
        Spotted a mistake?
      </summary>

      {state?.ok ? (
        <p role="status" className="mt-4 text-[15px] text-verified">
          {state.message}
        </p>
      ) : (
        <form action={action} className="mt-4 flex flex-col gap-3">
          <input type="hidden" name="path" value={path} />
          {entityId && <input type="hidden" name="entityId" value={entityId} />}
          {/* Honeypot: hidden from people and screen readers. */}
          <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label>
              Website <input type="text" name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>

          <label className="flex flex-col gap-1.5 text-[14px] font-medium">
            What is wrong?
            <textarea
              ref={text}
              name="message"
              required
              minLength={10}
              maxLength={2000}
              rows={4}
              className="rounded-xl border border-line bg-canvas p-3 text-[15px] font-normal"
              placeholder="For example: the opening hours changed in November."
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[14px] font-medium">
            Your email <span className="font-normal text-muted">(optional, only if you want a reply)</span>
            <input
              type="email"
              name="contact"
              maxLength={200}
              autoComplete="email"
              className="h-11 rounded-xl border border-line bg-canvas px-3 text-[15px] font-normal"
            />
          </label>
          {state && !state.ok && (
            <p role="alert" className="text-[14px] text-warn">
              {state.message}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-[15px] font-semibold text-canvas disabled:opacity-60"
            >
              {pending ? 'Sending…' : 'Send report'}
            </button>
            <p className="text-[13px] text-muted">Only our editors see this.</p>
          </div>
        </form>
      )}
    </details>
  );
}
