import Link from 'next/link';
import type { ReactNode } from 'react';

/* Shared page furniture. Small on purpose — anything that grows past a screen
   of code belongs in its own file. */

export function SectionHeading({
  title,
  meta,
  action,
  as: Tag = 'h2',
}: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  as?: 'h2' | 'h3';
}) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div>
        <Tag className="wg-rule font-display text-[24px] font-semibold tracking-[-0.015em] md:text-[27px]">
          {title}
        </Tag>
        {meta && <p className="mt-3 text-[13px] text-ink-soft">{meta}</p>}
      </div>
      {action}
    </div>
  );
}

export function Breadcrumbs({
  items,
}: {
  items: { label: string; href?: string }[];
}) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${item.label}-${i}`} className="flex items-center gap-1.5">
              {item.href && !last ? (
                <Link
                  href={item.href}
                  className="rounded-full border border-line/70 bg-surface/80 px-2.5 py-1 text-[12px] font-medium text-ink-soft transition-colors hover:border-accent-500 hover:text-accent-700"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={last ? 'page' : undefined}
                  className="rounded-full border border-accent-500/40 bg-accent-50 px-2.5 py-1 text-[12px] font-semibold text-accent-700"
                >
                  {item.label}
                </span>
              )}
              {!last && (
                <span aria-hidden className="text-[11px] text-muted">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Dark breadcrumbs, for use over a hero photograph. */
export function HeroBreadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${item.label}-${i}`} className="flex items-center gap-1.5">
              {item.href && !last ? (
                <Link
                  href={item.href}
                  className="rounded-full border border-canvas/25 bg-canvas/10 px-2.5 py-1 text-[12px] font-medium text-canvas/85 backdrop-blur-sm transition-colors hover:bg-canvas/20"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={last ? 'page' : undefined}
                  className="rounded-full bg-canvas/[0.92] px-2.5 py-1 text-[12px] font-semibold text-accent-700"
                >
                  {item.label}
                </span>
              )}
              {!last && (
                <span aria-hidden className="text-[11px] text-canvas/50">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * The GEO surface. 40–60 words, self-contained, quotable — written so an
 * answer engine can lift it whole and still be correct and attributable.
 */
export function AnswerBox({ children, eyebrow = 'Short answer' }: { children: ReactNode; eyebrow?: string }) {
  return (
    <div className="rounded-[var(--radius-inner)] border border-accent-500/25 bg-accent-50/60 p-5 md:p-6">
      <p className="wg-eyebrow text-accent-700">{eyebrow}</p>
      <div className="mt-2.5 max-w-[64ch] text-[17px] leading-[1.6] text-ink md:text-[19px]">
        {children}
      </div>
    </div>
  );
}

export function VerifiedBadge({ date, sources }: { date: string; sources?: number }) {
  return (
    <span
      className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] font-semibold"
      style={{
        background: 'rgba(77,124,15,.16)',
        borderColor: '#A3E635',
        color: '#E9FBC9',
      }}
    >
      <span aria-hidden style={{ color: '#A3E635' }} className="text-[9px]">
        ●
      </span>
      Verified {date}
      {sources ? <span className="font-normal opacity-80">· {sources} sources</span> : null}
    </span>
  );
}

/** Used wherever a listing is legitimately empty — never a blank column. */
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-[var(--radius-plate)] border border-dashed border-line bg-sunk/60 p-8 text-center md:p-12">
      <h3 className="font-display text-[20px] font-semibold">{title}</h3>
      <p className="mx-auto mt-2 max-w-[46ch] text-[14px] leading-relaxed text-ink-soft">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PillLink({
  href,
  children,
  variant = 'solid',
}: {
  href: string;
  children: ReactNode;
  variant?: 'solid' | 'outline';
}) {
  const cls =
    variant === 'solid'
      ? 'bg-accent-500 text-ink hover:brightness-[0.97]'
      : 'border border-line bg-surface text-ink hover:border-accent-500';
  return (
    <Link
      href={href}
      className={`inline-flex h-11 items-center gap-2 rounded-full px-5 text-[14px] font-semibold transition ${cls}`}
    >
      {children}
      <span aria-hidden>→</span>
    </Link>
  );
}
