import { adsEnabled, publicEnv } from '@/lib/env.public';
import { HouseAd, type HouseBrand } from '@/components/HouseAd';

type SlotName = 'in-article' | 'listing-inline' | 'sidebar' | 'footer';

/**
 * Ad slots reserve their exact height whether or not an ad loads.
 *
 * This is the whole point. An ad unit that expands after paint is the single
 * largest source of CLS on a content site, and CLS is both a ranking input and
 * the thing that makes a reader mis-tap. The container is sized up front; the
 * ad fills it.
 *
 * Three further rules encoded here:
 *  - Nothing renders above the fold on an entity page. The disclosure line in
 *    the footer promises that, so it has to be structurally true.
 *  - With no client id configured (development, and any preview deploy), the
 *    slot renders as a labelled reservation. You see the real layout without
 *    loading a third-party script.
 *  - The script is loaded once, lazily, by AdScript in the root layout —
 *    never per slot.
 */
const SIZES: Record<SlotName, { mobile: number; desktop: number; label: string }> = {
  'in-article': { mobile: 280, desktop: 280, label: 'In-article' },
  'listing-inline': { mobile: 250, desktop: 250, label: 'Listing inline' },
  sidebar: { mobile: 0, desktop: 600, label: 'Sidebar' },
  footer: { mobile: 100, desktop: 90, label: 'Footer leaderboard' },
};

/** Which house ad fills a slot while AdSense is off; `brand` on the slot overrides. */
const HOUSE: Record<SlotName, HouseBrand> = {
  'in-article': 'evenstocks',
  'listing-inline': 'evenstocks',
  sidebar: 'evenstocks',
  footer: 'evenstocks',
};

export function AdSlot({
  name,
  className = '',
  brand,
}: {
  name: SlotName;
  className?: string;
  brand?: HouseBrand;
}) {
  const size = SIZES[name];

  return (
    <aside
      className={`wg-no-print my-8 ${className}`}
      aria-label="Advertisement"
      // Height is reserved in CSS so the box exists before any script runs.
      style={
        {
          '--ad-h-mobile': `${size.mobile}px`,
          '--ad-h-desktop': `${size.desktop}px`,
        } as React.CSSProperties
      }
    >
      <div
        className={`mx-auto flex w-full items-center justify-center overflow-hidden rounded-[var(--radius-inner)] ${
          adsEnabled ? 'border border-dashed border-line bg-sunk/50' : ''
        }`}
        style={{ minHeight: 'var(--ad-h-mobile)' }}
      >
        {adsEnabled ? (
          <ins
            className="adsbygoogle block w-full"
            style={{ display: 'block', minHeight: size.mobile }}
            data-ad-client={publicEnv.adsenseClient}
            data-ad-slot={name}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        ) : (
          <HouseAd brand={brand ?? HOUSE[name]} />
        )}
      </div>
    </aside>
  );
}

/**
 * Loaded once, after the page is interactive, so the ad script never competes
 * with the hero image for bandwidth during LCP.
 */
export function AdScript() {
  if (!adsEnabled) return null;
  return (
    <script
      async
      src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${publicEnv.adsenseClient}`}
      crossOrigin="anonymous"
    />
  );
}
