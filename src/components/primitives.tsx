import Link from 'next/link';
import type { ReactNode } from 'react';

/* Shared page furniture. Small on purpose — anything that grows past a screen
   of code belongs in its own file. */

/**
 * Section title. `eyebrow` puts a small accent label above it (and drops the
 * accent bar, which would repeat the signal); `size="lg"` is for landing
 * sections such as the home page.
 */
export function SectionHeading({
  title,
  meta,
  action,
  eyebrow,
  size = 'md',
  as: Tag = 'h2',
}: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  eyebrow?: ReactNode;
  size?: 'md' | 'lg';
  as?: 'h2' | 'h3';
}) {
  const titleCls =
    size === 'lg'
      ? 'text-[28px] md:text-[36px] leading-[1.1] tracking-[-0.025em]'
      : 'text-[24px] md:text-[28px] leading-[1.15] tracking-[-0.02em]';
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 md:mb-9">
      <div className="min-w-0 max-w-[68ch]">
        {eyebrow && <p className="wg-kicker mb-2.5">{eyebrow}</p>}
        <Tag className={`${eyebrow ? '' : 'wg-rule '}font-display font-semibold ${titleCls}`}>{title}</Tag>
        {meta && <p className="mt-3 text-[14px] leading-relaxed text-ink-soft md:text-[15px]">{meta}</p>}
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
                  className="py-1 text-[13px] font-medium text-ink-soft underline-offset-4 transition-colors hover:text-accent-700 hover:underline"
                >
                  {item.label}
                </Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className="py-1 text-[13px] font-semibold text-ink">
                  {item.label}
                </span>
              )}
              {!last && (
                <span aria-hidden className="text-[12px] text-ink-faint">
                  ›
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
                  className="py-1 text-[13px] font-medium text-canvas/85 underline-offset-4 transition-colors hover:text-canvas hover:underline"
                >
                  {item.label}
                </Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className="py-1 text-[13px] font-semibold text-canvas">
                  {item.label}
                </span>
              )}
              {!last && (
                <span aria-hidden className="text-[12px] text-canvas/60">
                  ›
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
    <div className="rounded-[var(--radius-inner)] border border-line border-l-[3px] border-l-accent-500 bg-surface p-5 shadow-card md:p-6">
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

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost';

const BTN: Record<ButtonVariant, string> = {
  primary: 'wg-btn wg-btn-primary',
  accent: 'wg-btn wg-btn-accent',
  secondary: 'wg-btn wg-btn-secondary',
  ghost: 'wg-btn wg-btn-ghost',
};

/** Class string for a button look, for a <button> or a client-side link. */
export function buttonClass(variant: ButtonVariant = 'primary', extra = '') {
  return `${BTN[variant]} ${extra}`.trim();
}

/** A link that looks like a button. 44px tall. */
export function ButtonLink({
  href,
  children,
  variant = 'primary',
  arrow = false,
  className = '',
}: {
  href: string;
  children: ReactNode;
  variant?: ButtonVariant;
  arrow?: boolean;
  className?: string;
}) {
  return (
    <Link href={href} className={buttonClass(variant, className)}>
      {children}
      {arrow && <span aria-hidden>→</span>}
    </Link>
  );
}

/** Older name for ButtonLink with an arrow. `solid` = brand fill, `outline` = secondary. */
export function PillLink({
  href,
  children,
  variant = 'solid',
}: {
  href: string;
  children: ReactNode;
  variant?: 'solid' | 'outline' | ButtonVariant;
}) {
  const v: ButtonVariant = variant === 'solid' ? 'accent' : variant === 'outline' ? 'secondary' : variant;
  return (
    <ButtonLink href={href} variant={v} arrow>
      {children}
    </ButtonLink>
  );
}

/** One step of "how we check facts": number, title, one line. */
export function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span
        aria-hidden
        className="grid size-9 flex-none place-items-center rounded-full border border-line-strong bg-surface font-display text-[16px] font-semibold text-accent-700"
      >
        {n}
      </span>
      <div>
        <p className="text-[16px] font-semibold text-ink">{title}</p>
        <p className="mt-1 text-[14px] leading-relaxed text-ink-soft">{children}</p>
      </div>
    </li>
  );
}
