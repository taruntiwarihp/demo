import { FACT_TYPES, PALETTE_CLASSES, ttlLabel, type FactTypeKey } from '@/lib/facts';
import type { FactRef } from '@/lib/queries';
import { formatDate } from '@/lib/format';

/**
 * The most distinctive element on the site, and the one that carries the
 * promise: a coloured claim with its own shelf life printed on it.
 *
 * `nowrap` + `flex-none` are load-bearing — a chip row wraps between chips,
 * never inside a label, or "₹450 for two" breaks across two lines and reads
 * as two facts.
 *
 * With `detail`, the chip is a button that opens a small panel: when the fact
 * was checked, how long it stays valid, and a link to the page's sources. It
 * uses the native popover API — no JavaScript, Esc and outside-tap close it.
 * Facts are not yet linked to individual sources (fact_sources is empty until
 * the Phase 3 pipeline), so the panel points at the page's source list rather
 * than naming a source it cannot prove.
 */
export function FactChip({
  fact,
  showTtl = false,
  detail = false,
}: {
  fact: FactRef;
  showTtl?: boolean;
  detail?: boolean;
}) {
  const meta = FACT_TYPES[fact.type as FactTypeKey];
  if (!meta) return null;

  const inner = (
    <>
      {meta.icon && (
        <span aria-hidden className="text-[12px] leading-none">
          {meta.icon}
        </span>
      )}
      <span className="sr-only">{meta.label}: </span>
      {fact.value}
      {showTtl && (
        <span aria-hidden className="ml-0.5 font-mono text-[11px]">
          {ttlLabel(fact.ttlDays)}
        </span>
      )}
    </>
  );

  if (!detail) {
    return (
      <span
        className={`wg-chip ${PALETTE_CLASSES[meta.palette]}`}
        // Colour never carries meaning alone: the type is in the accessible name.
        title={`${meta.label}: ${fact.value}`}
      >
        {inner}
      </span>
    );
  }

  const pid = `fact-${fact.id}`;
  return (
    <>
      <button
        type="button"
        popoverTarget={pid}
        className={`wg-chip cursor-pointer transition-[filter] hover:brightness-95 ${PALETTE_CLASSES[meta.palette]}`}
      >
        {inner}
        <span className="sr-only">, show when this was checked</span>
      </button>
      <div
        id={pid}
        popover="auto"
        role="dialog"
        aria-label={`${meta.label}: ${fact.value}`}
        className="m-auto w-[min(340px,calc(100vw-2rem))] rounded-[var(--radius-inner)] border border-line bg-surface p-5 text-ink shadow-[var(--shadow-lift)] backdrop:bg-ink/30"
      >
        <p className="wg-eyebrow text-muted">{meta.label}</p>
        <p className="mt-1 text-[20px] font-semibold leading-snug">{fact.value}</p>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
          <dt className="text-muted">Checked</dt>
          <dd>{formatDate(fact.verifiedAt)}</dd>
          <dt className="text-muted">Valid for</dt>
          <dd>{fact.ttlDays} days</dd>
          <dt className="text-muted">Shown until</dt>
          <dd>{formatDate(fact.expiresAt)}</dd>
        </dl>
        <p className="mt-4 text-[13px] leading-relaxed text-ink-soft">
          After that date this fact is hidden until someone checks it again.
        </p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <a href="#sources" className="text-[14px] font-semibold text-link underline underline-offset-2">
            Sources for this page
          </a>
          <button
            type="button"
            popoverTarget={pid}
            popoverTargetAction="hide"
            className="rounded-full border border-line px-3 py-1.5 text-[13px] font-medium hover:bg-sunk"
          >
            Close
          </button>
        </div>
      </div>
    </>
  );
}

export function FactChipRow({
  facts,
  showTtl = false,
  detail = false,
  max,
  className = '',
}: {
  facts: FactRef[];
  showTtl?: boolean;
  detail?: boolean;
  max?: number;
  className?: string;
}) {
  const shown = max ? facts.slice(0, max) : facts;
  if (shown.length === 0) return null;

  return (
    <ul className={`flex flex-wrap gap-2 ${className}`}>
      {shown.map((f) => (
        <li key={f.id}>
          <FactChip fact={f} showTtl={showTtl} detail={detail} />
        </li>
      ))}
    </ul>
  );
}
