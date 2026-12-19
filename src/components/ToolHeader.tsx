import type { ReactNode } from 'react';
import { Breadcrumbs } from '@/components/primitives';

/**
 * Header band for the tool pages (Ask, Compare, Plan): breadcrumbs, a small
 * label, the title, one line on what the tool does, then the tool's form in
 * a raised card. `width` matches the column the page body uses.
 */
export function ToolHeader({
  crumb,
  kicker,
  title,
  lead,
  children,
  width = 'max-w-[760px]',
}: {
  crumb: string;
  kicker: string;
  title: ReactNode;
  lead: ReactNode;
  children?: ReactNode;
  width?: string;
}) {
  return (
    <section className="border-b border-line bg-accent-50/40">
      <div className={`mx-auto w-full ${width} px-5 pb-8 pt-8 md:pb-12 md:pt-12`}>
        <div className="wg-no-print">
          <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: crumb }]} />
        </div>
        <p className="wg-kicker mt-6">{kicker}</p>
        <h1 className="mt-2 font-display text-[36px] font-semibold leading-[1.06] tracking-[-0.025em] md:text-[52px]">
          {title}
        </h1>
        <p className="mt-3 max-w-[60ch] text-[16px] leading-relaxed text-ink-soft md:text-[18px]">{lead}</p>
        {children && (
          <div className="wg-no-print mt-7 rounded-[var(--radius-card)] border border-line bg-surface p-4 shadow-card md:p-5">
            {children}
          </div>
        )}
      </div>
    </section>
  );
}
