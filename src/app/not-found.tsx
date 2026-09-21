import { SiteFrame } from '@/components/SiteFrame';
import { PillLink } from '@/components/primitives';
import { routes } from '@/lib/routes';

/**
 * Never a dead end — the same rule as the search fallback. A 404 here offers
 * the two real ways back in rather than an apology.
 */
export default function NotFound() {
  return (
    <SiteFrame>
      <div className="wg-shell flex min-h-[54vh] flex-col justify-center py-20">
        <p className="wg-eyebrow text-muted">404</p>
        <h1 className="mt-3 max-w-[18ch] font-display text-[34px] font-semibold tracking-[-0.02em] md:text-[48px]">
          That page is not here.
        </h1>
        <p className="mt-4 max-w-[54ch] text-[16px] leading-relaxed text-ink-soft md:text-[18px]">
          It may not be published yet — we put an entry live only once its facts carry a source and
          a date — or the address may have changed.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <PillLink href={routes.india()}>Browse India</PillLink>
          <PillLink href={routes.themes()} variant="outline">
            Explore by theme
          </PillLink>
        </div>
      </div>
    </SiteFrame>
  );
}
