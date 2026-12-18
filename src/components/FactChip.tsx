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

/** Where one fact comes from, as the read layer returned it. `n` is its
 *  number in the page's numbered source list, when it is on that list. */
export interface FactSourceRef {
  n: number | null;
  title: string;
  url: string | null;
}

function SourceLine({ source }: { source: FactSourceRef | undefined }) {
  if (!source) {
    return (
      <a href="#sources" className="font-medium text-link underline underline-offset-2">
        Sources for this page
      </a>
    );
  }
  const label = `${source.n ? `[${source.n}] ` : ''}${source.title}`;
  return source.n ? (
    <a href={`#source-${source.n}`} className="font-medium text-link underline underline-offset-2">
      {label}
    </a>
  ) : source.url ? (
    <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-link underline underline-offset-2">
      {label}
    </a>
  ) : (
    <span className="font-medium">{label}</span>
  );
}

/** The report link next to a fact. ReportError (same page) picks up
 *  `data-report-fact` and starts the message with the fact it is about. */
function ReportLink({ fact, label }: { fact: FactRef; label: string }) {
  return (
    <a
      href="#report-error"
      data-report-fact={`${label}: ${fact.value}`}
      className="font-medium text-ink-soft underline underline-offset-2 hover:text-ink"
    >
      Report an error
    </a>
  );
}

/**
 * The "Verified facts" card (roadmap §11.5). Desktop: a list in the right
 * rail, each fact with its source, the date it was checked and a report link.
 * Phones (`grid`): a 2-column grid of tiles under the title; a tap opens the
 * same detail in a popover (native popover API, no script, Esc closes).
 */
export function VerifiedFacts({
  facts,
  sources,
  variant,
}: {
  facts: FactRef[];
  sources: Record<number, FactSourceRef | undefined>;
  variant: 'card' | 'grid';
}) {
  const shown = facts.filter((f) => FACT_TYPES[f.type as FactTypeKey]);
  if (shown.length === 0) return null;

  if (variant === 'grid') {
    return (
      <section aria-labelledby="facts-grid-heading">
        <h2 id="facts-grid-heading" className="wg-eyebrow text-muted">
          Verified facts
        </h2>
        <ul className="mt-3 grid grid-cols-2 gap-2">
          {shown.map((f) => (
            <li key={f.id} className="min-w-0">
              <FactTile fact={f} source={sources[f.id]} />
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[13px] text-ink-soft">Tap a fact for its source and the date we checked it.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="facts-card-heading" className="wg-card p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="facts-card-heading" className="wg-eyebrow text-muted">
          Verified facts
        </h2>
        <span className="text-[12px] text-muted">{shown.length}</span>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {shown.map((f) => {
          const meta = FACT_TYPES[f.type as FactTypeKey];
          return (
            <li key={f.id} className="py-3.5">
              <p className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-soft">
                {meta.icon && <span aria-hidden className="text-[13px] normal-case">{meta.icon}</span>}
                {meta.label}
              </p>
              <p className="mt-1 text-[17px] font-semibold leading-snug text-ink">{f.value}</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
                Checked {formatDate(f.verifiedAt)} · <SourceLine source={sources[f.id]} />
              </p>
              <p className="mt-1 text-[13px]">
                <ReportLink fact={f} label={meta.label} />
              </p>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 border-t border-line pt-3 text-[13px] leading-relaxed text-ink-soft">
        A fact is hidden once it is past its re-check date.
      </p>
    </section>
  );
}

function FactTile({ fact, source }: { fact: FactRef; source: FactSourceRef | undefined }) {
  const meta = FACT_TYPES[fact.type as FactTypeKey];
  const pid = `fact-tile-${fact.id}`;
  return (
    <>
      <button
        type="button"
        popoverTarget={pid}
        className={`flex min-h-[64px] w-full flex-col items-start justify-center rounded-[var(--radius-inner)] border px-3 py-2.5 text-left ${PALETTE_CLASSES[meta.palette]}`}
      >
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em]">
          {meta.icon && <span aria-hidden className="normal-case">{meta.icon}</span>}
          {meta.label}
        </span>
        <span className="mt-0.5 w-full text-[15px] font-semibold leading-snug [overflow-wrap:anywhere]">{fact.value}</span>
        <span className="sr-only">, show source and check date</span>
      </button>
      <div
        id={pid}
        popover="auto"
        role="dialog"
        aria-label={`${meta.label}: ${fact.value}`}
        className="m-auto w-[min(360px,calc(100vw-2rem))] rounded-[var(--radius-inner)] border border-line bg-surface p-5 text-ink shadow-[var(--shadow-lift)] backdrop:bg-ink/30"
      >
        <p className="wg-eyebrow text-muted">{meta.label}</p>
        <p className="mt-1 text-[20px] font-semibold leading-snug">{fact.value}</p>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[14px]">
          <dt className="text-muted">Source</dt>
          <dd><SourceLine source={source} /></dd>
          <dt className="text-muted">Checked</dt>
          <dd>{formatDate(fact.verifiedAt)}</dd>
          <dt className="text-muted">Shown until</dt>
          <dd>{formatDate(fact.expiresAt)}</dd>
        </dl>
        <div className="mt-5 flex items-center justify-between gap-3 text-[14px]">
          <ReportLink fact={fact} label={meta.label} />
          <button
            type="button"
            popoverTarget={pid}
            popoverTargetAction="hide"
            className="inline-flex h-11 items-center rounded-full border border-line px-4 text-[14px] font-medium hover:bg-sunk"
          >
            Close
          </button>
        </div>
      </div>
    </>
  );
}
