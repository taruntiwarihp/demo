import Link from 'next/link';
import type { ReactNode } from 'react';

/* CMS primitives. Utilitarian on purpose — see the note in admin/layout.tsx. */

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[24px] font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 max-w-[70ch] text-[14px] text-ink-soft">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-[#E3E0DA] bg-white ${className}`}>{children}</div>
  );
}

export function StatTile({
  label,
  value,
  tone = 'neutral',
  href,
  hint,
}: {
  label: string;
  value: number | string;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
  href?: string;
  hint?: string;
}) {
  const tones = {
    neutral: 'text-ink',
    good: 'text-verified',
    warn: 'text-warn',
    bad: 'text-fact-red-fg',
  };

  const body = (
    <>
      <p className="text-[12px] font-semibold uppercase tracking-wider text-muted">{label}</p>
      <p className={`mt-1.5 text-[30px] font-semibold tabular-nums leading-none ${tones[tone]}`}>{value}</p>
      {hint && <p className="mt-2 text-[12px] text-ink-soft">{hint}</p>}
    </>
  );

  return href ? (
    <Link href={href} className="block rounded-xl border border-[#E3E0DA] bg-white p-5 transition hover:border-ink-soft">
      {body}
    </Link>
  ) : (
    <div className="rounded-xl border border-[#E3E0DA] bg-white p-5">{body}</div>
  );
}

const STATE_STYLES: Record<string, string> = {
  published: 'bg-fact-green-bg text-fact-green-fg border-fact-green-bd',
  approved: 'bg-fact-teal-bg text-fact-teal-fg border-fact-teal-bd',
  editor_review: 'bg-fact-amber-bg text-fact-amber-fg border-fact-amber-bd',
  ai_draft: 'bg-fact-violet-bg text-fact-violet-fg border-fact-violet-bd',
  research: 'bg-fact-indigo-bg text-fact-indigo-fg border-fact-indigo-bd',
  draft: 'bg-[#EFEDE8] text-ink-soft border-[#E3E0DA]',
  needs_recheck: 'bg-fact-red-bg text-fact-red-fg border-fact-red-bd',
  archived: 'bg-[#EFEDE8] text-muted border-[#E3E0DA]',
};

export function StateBadge({ state }: { state: string }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
        STATE_STYLES[state] ?? STATE_STYLES.draft
      }`}
    >
      {state.replace(/_/g, ' ')}
    </span>
  );
}

export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[#E3E0DA] bg-white">
      <table className="w-full min-w-[720px] border-collapse text-left text-[14px]">{children}</table>
    </div>
  );
}

/** `children` is optional: an action column has a deliberately empty header. */
export function Th({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return (
    <th className={`border-b border-[#E3E0DA] px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-muted ${className}`}>
      {children}
    </th>
  );
}

export function Td({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <td className={`border-b border-[#EFEDE8] px-4 py-3 align-middle ${className}`}>{children}</td>;
}

export function Button({
  children,
  variant = 'default',
  ...rest
}: { variant?: 'default' | 'primary' | 'danger' } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const styles = {
    default: 'border-[#E3E0DA] bg-white hover:border-ink-soft',
    primary: 'border-transparent bg-brand text-[#2B1400] font-semibold hover:brightness-[0.97]',
    danger: 'border-fact-red-bd bg-fact-red-bg text-fact-red-fg hover:brightness-[0.98]',
  };
  return (
    <button
      {...rest}
      className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] transition disabled:opacity-50 ${styles[variant]} ${rest.className ?? ''}`}
    >
      {children}
    </button>
  );
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-10 text-center text-[14px] text-ink-soft">
        {children}
      </td>
    </tr>
  );
}
