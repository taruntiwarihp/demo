/**
 * House ads — our own products, shown in ad slots while AdSense is off.
 *
 * Client-safe on purpose (FilterChips renders an AdSlot from a 'use client'
 * tree): no env, no data fetching, just markup. Brand colours are fixed here
 * rather than read from `--accent-*`, because an ad carries the advertiser's
 * look, not the category's.
 *
 * The card fills the height the slot reserved, so swapping a house ad for a
 * real unit later moves nothing on the page.
 */

export type HouseBrand = 'evenstocks' | 'astrograva';

const UTM = 'utm_source=wandergrid&utm_medium=house_ad';

const BRANDS: Record<
  HouseBrand,
  {
    href: string;
    name: string;
    headline: string;
    body: string;
    cta: string;
    note?: string;
    bg: string;
    fg: string;
    soft: string;
    ctaBg: string;
    ctaFg: string;
  }
> = {
  evenstocks: {
    href: `https://evenstocks.com/?${UTM}`,
    name: 'Evenstocks',
    headline: 'Research any Indian stock in seconds',
    body: '5,000+ NSE and BSE stocks, explained by an AI research committee. Free to start.',
    cta: 'Try Evenstocks',
    note: 'A research tool, not investment advice.',
    bg: 'linear-gradient(135deg, #0b1f3a 0%, #0f3b4a 60%, #11604f 100%)',
    fg: '#ffffff',
    soft: 'rgba(255,255,255,0.78)',
    ctaBg: '#22c55e',
    ctaFg: '#06240f',
  },
  astrograva: {
    href: `https://astrograva.com/?${UTM}`,
    name: 'Astrograva',
    headline: 'Talk to the stars',
    body: 'Chat with AI astrologers, ask AI Guru Ji and read your daily horoscope — in English or हिंदी.',
    cta: 'Visit Astrograva',
    bg: 'radial-gradient(120% 140% at 85% 10%, #3b1d6e 0%, #1c0f3d 55%, #0e0824 100%)',
    fg: '#fbe7ae',
    soft: 'rgba(251,231,174,0.8)',
    ctaBg: 'linear-gradient(135deg, #fbe7ae, #c8932e)',
    ctaFg: '#1c0f3d',
  },
};

/** The "Celestial Crescent" mark, copied from astrograva's Logo.jsx. */
function AstrogravaMark() {
  return (
    <svg viewBox="0 0 64 64" width={40} height={40} aria-hidden>
      <defs>
        <linearGradient id="wg-astro-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FBE7AE" />
          <stop offset="1" stopColor="#C8932E" />
        </linearGradient>
      </defs>
      <path d="M15 34 A 17 17 0 0 0 49 34" fill="none" stroke="url(#wg-astro-g)" strokeWidth={5} strokeLinecap="round" />
      <path
        d="M32 9 C33.2 17.5 34.5 18.8 43 20 C34.5 21.2 33.2 22.5 32 31 C30.8 22.5 29.5 21.2 21 20 C29.5 18.8 30.8 17.5 32 9 Z"
        fill="url(#wg-astro-g)"
      />
    </svg>
  );
}

function Mark({ brand }: { brand: HouseBrand }) {
  if (brand === 'astrograva') return <AstrogravaMark />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 32 KB local logo, no optimiser round-trip needed
    <img src="/house-ads/evenstocks.png" alt="" width={40} height={40} className="rounded-lg bg-white p-1" />
  );
}

export function HouseAd({ brand, className = '' }: { brand: HouseBrand; className?: string }) {
  const b = BRANDS[brand];
  return (
    <a
      href={b.href}
      target="_blank"
      rel="sponsored noopener"
      className={`group relative flex w-full flex-col justify-center gap-3 self-stretch overflow-hidden rounded-[var(--radius-inner)] p-5 md:p-6 ${className}`}
      style={{ background: b.bg, color: b.fg }}
    >
      <span
        className="absolute right-3 top-3 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
        style={{ background: 'rgba(0,0,0,0.3)', color: b.soft }}
      >
        Ad
      </span>
      <span className="flex items-center gap-3">
        <Mark brand={brand} />
        <span className="text-[15px] font-semibold tracking-[0.01em]">{b.name}</span>
      </span>
      <span className="block font-display text-[22px] font-semibold leading-tight tracking-[-0.01em] md:text-[26px]">
        {b.headline}
      </span>
      <span className="block max-w-[52ch] text-[14px] leading-relaxed" style={{ color: b.soft }}>
        {b.body}
      </span>
      <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[14px] font-semibold transition-transform group-hover:translate-x-0.5"
          style={{ background: b.ctaBg, color: b.ctaFg }}
        >
          {b.cta} <span aria-hidden>→</span>
        </span>
        {b.note && (
          <span className="text-[11px]" style={{ color: b.soft }}>
            {b.note}
          </span>
        )}
      </span>
    </a>
  );
}
