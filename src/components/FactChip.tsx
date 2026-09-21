import { FACT_TYPES, PALETTE_CLASSES, ttlLabel, type FactTypeKey } from '@/lib/facts';
import type { FactRef } from '@/lib/queries';

/**
 * The most distinctive element on the site, and the one that carries the
 * promise: a coloured claim with its own shelf life printed on it.
 *
 * `nowrap` + `flex-none` are load-bearing — a chip row wraps between chips,
 * never inside a label, or "₹450 for two" breaks across two lines and reads
 * as two facts.
 */
export function FactChip({ fact, showTtl = false }: { fact: FactRef; showTtl?: boolean }) {
  const meta = FACT_TYPES[fact.type as FactTypeKey];
  if (!meta) return null;

  return (
    <span
      className={`wg-chip ${PALETTE_CLASSES[meta.palette]}`}
      // Colour never carries meaning alone: the type is in the accessible name.
      title={`${meta.label}: ${fact.value}`}
    >
      {meta.icon && (
        <span aria-hidden className="text-[12px] leading-none">
          {meta.icon}
        </span>
      )}
      <span className="sr-only">{meta.label}: </span>
      {fact.value}
      {showTtl && (
        <span aria-hidden className="ml-0.5 font-mono text-[11px] opacity-[0.62]">
          {ttlLabel(fact.ttlDays)}
        </span>
      )}
    </span>
  );
}

export function FactChipRow({
  facts,
  showTtl = false,
  max,
  className = '',
}: {
  facts: FactRef[];
  showTtl?: boolean;
  max?: number;
  className?: string;
}) {
  const shown = max ? facts.slice(0, max) : facts;
  if (shown.length === 0) return null;

  return (
    <ul className={`flex flex-wrap gap-2 ${className}`}>
      {shown.map((f) => (
        <li key={f.id}>
          <FactChip fact={f} showTtl={showTtl} />
        </li>
      ))}
    </ul>
  );
}
