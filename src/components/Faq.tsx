'use client';

import Link from 'next/link';
import { useState } from 'react';

export interface FaqItem {
  id: number;
  question: string;
  answer: string;
  /** On a city page the questions come from its entries: which one, and its page. */
  about?: { label: string; href: string };
}

/**
 * One open at a time. Built on <details>-style semantics with buttons and
 * `aria-expanded` rather than a native <details>, because the open/close needs
 * to be controlled to enforce the single-open rule and native details cannot
 * be animated consistently across browsers.
 *
 * The same pairs are emitted as FAQPage structured data by the page — see
 * lib/structured-data.ts. Keep them identical: marking up an answer that is
 * not on the page is a structured-data violation.
 */
export function Faq({ items }: { items: FaqItem[] }) {
  const [open, setOpen] = useState<number | null>(items[0]?.id ?? null);
  if (items.length === 0) return null;

  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => {
        const isOpen = open === item.id;
        return (
          <li key={item.id} className="overflow-hidden rounded-[var(--radius-inner)] border border-line bg-surface">
            <h3>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : item.id)}
                aria-expanded={isOpen}
                aria-controls={`faq-panel-${item.id}`}
                className="flex min-h-14 w-full items-center gap-4 p-4 text-left hover:bg-sunk/60 md:p-5"
              >
                <span className="flex-1">
                  {item.about && <span className="wg-eyebrow mb-1 block text-accent-700">{item.about.label}</span>}
                  <span className="block text-[16px] font-semibold md:text-[17px]">{item.question}</span>
                </span>
                <span
                  aria-hidden
                  className="grid size-7 flex-none place-items-center rounded-full bg-accent-50 text-[15px] font-semibold text-accent-700"
                >
                  {isOpen ? '−' : '+'}
                </span>
              </button>
            </h3>
            <div
              id={`faq-panel-${item.id}`}
              hidden={!isOpen}
              className="px-4 pb-5 text-[15px] leading-relaxed text-ink-soft md:px-5"
            >
              <p className="max-w-[64ch]">{item.answer}</p>
              {item.about && (
                <Link href={item.about.href} className="mt-3 inline-flex min-h-11 items-center text-[14px] font-semibold text-link underline underline-offset-2">
                  More about {item.about.label}
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
