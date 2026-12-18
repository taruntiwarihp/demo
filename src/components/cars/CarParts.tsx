import Link from 'next/link';
import { formatDate } from '@/lib/format';
import { cardChips, lakh, type CarModelC, type CarSourceC } from '@/lib/cars';

/* Server components for the cars section (Phase 6). No accent colour is
   hardcoded: everything reads var(--accent-*) from the SiteFrame wrapper. */

export function CarCard({ m, now }: { m: CarModelC; now: Date }) {
  const chips = cardChips(m, now);
  return (
    <Link href={m.path} className="wg-card wg-card-hover flex flex-col gap-3 p-4">
      <div>
        <p className="wg-eyebrow text-muted">{m.brandName}</p>
        <p className="font-display text-[20px] font-semibold">{m.name}</p>
      </div>
      {chips.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <li key={c.type} className="rounded-full border border-line bg-canvas px-2.5 py-1 text-[12.5px]">
              <span className="text-muted">{c.label}:</span> {c.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted">No checked specs yet.</p>
      )}
    </Link>
  );
}

export function SourceLine({ sources, verifiedAt }: { sources: CarSourceC[]; verifiedAt: Date }) {
  return (
    <span className="text-[12.5px] text-muted">
      {sources.length ? (
        sources.slice(0, 2).map((s, i) => (
          <span key={i}>
            {i > 0 && '; '}
            {s.url ? (
              <a href={s.url} rel="nofollow noopener" target="_blank" className="underline underline-offset-2 hover:text-ink-soft">
                {s.publisher ?? s.title}
              </a>
            ) : (
              (s.publisher ?? s.title)
            )}
          </span>
        ))
      ) : (
        'Source on file'
      )}
      {' · checked '}
      {formatDate(verifiedAt.toISOString())}
    </span>
  );
}

export function PriceChip({ a }: { a: CarModelC['availability'][number] }) {
  const range = a.priceMin != null ? (a.priceMax != null && a.priceMax !== a.priceMin ? `${lakh(a.priceMin)} – ${lakh(a.priceMax)}` : `from ${lakh(a.priceMin)}`) : '';
  return (
    <span className="rounded-full border border-line px-3 py-1 text-[13px]">
      {a.countryName}
      {range ? <span className="text-ink-soft"> · {range} ex-showroom</span> : null}
    </span>
  );
}

export function ComingSoon() {
  return (
    <section className="mt-8 max-w-[64ch] rounded-[var(--radius-inner)] border border-line bg-accent-50/50 p-5 text-[16px] leading-relaxed">
      <p className="font-semibold">Electric cars are coming soon.</p>
      <p className="mt-1.5 text-ink-soft">
        FactTrail is building a list of electric cars sold in India. Every spec will come from the manufacturer&apos;s own
        specification page, with its source and the date it was checked. Nothing is shown until an editor has checked it.
      </p>
    </section>
  );
}
