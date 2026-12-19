import type { ReactNode } from 'react';
import { SmartImage } from '@/components/SmartImage';
import { HeroBreadcrumbs } from '@/components/primitives';
import type { ImageRef } from '@/lib/queries';

/**
 * Full-bleed photo hero for a published guide landing page (/india, a state).
 * Same look as the city hero and the country pages abroad. The photo is one
 * of the page's own cleared images, credited bottom-right.
 */
export function GuideHero({
  crumbs,
  kind,
  title,
  lead,
  image,
  imageOf,
  children,
}: {
  crumbs: { label: string; href?: string }[];
  kind: string;
  title: string;
  lead?: ReactNode;
  image: ImageRef | null;
  /** What the photo shows, for its credit: "Amer Fort, Jaipur". */
  imageOf: string;
  children?: ReactNode;
}) {
  const credit = image ? [image.author, image.license].filter(Boolean).join(' · ') : '';
  return (
    <section className="relative isolate overflow-hidden bg-night">
      <div className="absolute inset-0 -z-10">
        <SmartImage
          image={image}
          alt={image?.alt ?? imageOf}
          placeholderLabel={`${title} — hero`}
          sizes="100vw"
          priority
          duotone={false}
          className="size-full"
        />
      </div>
      <div className="wg-scrim -z-10" aria-hidden />
      <div className="wg-shell flex min-h-[400px] flex-col justify-end pb-9 pt-24 md:min-h-[520px] md:pb-12">
        <HeroBreadcrumbs items={crumbs} />
        <p className="mt-5 text-[12px] font-semibold uppercase tracking-[0.08em] text-canvas/80">{kind}</p>
        <h1 className="mt-2 font-display text-[42px] font-semibold leading-[1.03] tracking-[-0.025em] text-canvas md:text-[68px]">
          {title}
        </h1>
        {lead && <p className="mt-4 max-w-[58ch] text-[16px] leading-relaxed text-canvas/90 md:text-[19px]">{lead}</p>}
        {children}
        {image && credit && (
          <p className="mt-6 max-w-full truncate text-[11.5px] text-canvas/70 md:absolute md:bottom-4 md:right-6 md:mt-0 md:max-w-[46ch]">
            Photo: {imageOf} ·{' '}
            {image.licenseUrl ? (
              <a
                href={image.licenseUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="underline underline-offset-2 hover:text-canvas"
              >
                {credit}
              </a>
            ) : (
              credit
            )}
          </p>
        )}
      </div>
    </section>
  );
}

/** A row of big numbers under a hero: "8 cities · 6 states · 128 facts". */
export function StatStrip({ items }: { items: { value: string | number; label: string }[] }) {
  return (
    <div className="border-b border-line bg-surface">
      <dl className="wg-shell grid grid-cols-2 gap-y-5 py-6 sm:flex sm:flex-wrap sm:gap-x-12 md:py-7">
        {items.map((i) => (
          <div key={i.label} className={String(i.value).length > 8 ? 'col-span-2 sm:col-span-1' : ''}>
            <dt className="text-[13px] text-ink-soft">{i.label}</dt>
            <dd
              className={`font-display font-semibold leading-tight tracking-[-0.02em] ${
                String(i.value).length > 8 ? 'text-[18px] md:text-[22px]' : 'text-[26px] md:text-[30px]'
              }`}
            >
              {i.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
