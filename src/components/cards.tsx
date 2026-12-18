import Link from 'next/link';
import { SmartImage } from '@/components/SmartImage';
import { FactChipRow } from '@/components/FactChip';
import { routes, type Category } from '@/lib/routes';
import { formatDate, pluralise } from '@/lib/format';
import type { CityCard as CityCardData, EntityCard as EntityCardData } from '@/lib/queries';

/* One card component per shape, shared by every listing on the site. The
   accent comes from the surrounding data-accent, so a food card on a places
   page still reads as food only because of its badge — which is intentional:
   colour follows the page, the badge follows the thing. */

export function EntityCard({
  entity,
  showFacts = true,
  priority = false,
}: {
  entity: EntityCardData;
  showFacts?: boolean;
  priority?: boolean;
}) {
  const href = routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug, entity.countrySlug);

  return (
    <article className="wg-card wg-card-hover group flex h-full flex-col overflow-hidden">
      <Link href={href} className="flex h-full flex-col focus-visible:outline-offset-[-2px]">
        <div className="relative aspect-[4/3] w-full">
          <SmartImage
            image={entity.image}
            alt={entity.name}
            placeholderLabel={`${entity.name} — ${entity.typeLabel.toLowerCase()}`}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            priority={priority}
            className="size-full"
          />
          <span className="wg-eyebrow absolute left-3 top-3 rounded-full bg-canvas/[0.94] px-2.5 py-1 text-accent-700 backdrop-blur-sm">
            {entity.typeLabel}
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-3 p-5">
          <h3 className="font-display text-[21px] font-semibold leading-tight tracking-[-0.015em] md:text-[22px]">
            {entity.name}
          </h3>

          {entity.blurb && (
            <p className="wg-clamp-2 text-[14px] leading-relaxed text-ink-soft">{entity.blurb}</p>
          )}

          {showFacts && entity.facts.length > 0 && (
            <FactChipRow facts={entity.facts} max={3} className="mt-auto pt-1" />
          )}

          <footer className="mt-auto flex items-center gap-2 border-t border-line pt-3 text-[12px]">
            {entity.lastVerifiedAt ? (
              <span className="flex items-center gap-1.5 font-medium text-verified">
                <span aria-hidden className="text-[9px]">
                  ●
                </span>
                Verified {formatDate(entity.lastVerifiedAt)}
              </span>
            ) : (
              <span className="text-muted">In review</span>
            )}
            {entity.sourceCount > 0 && (
              <span className="text-muted">· {pluralise(entity.sourceCount, 'source')}</span>
            )}
          </footer>
        </div>
      </Link>
    </article>
  );
}

export function CityCard({ city, priority = false }: { city: CityCardData; priority?: boolean }) {
  const href = routes.city(city.stateSlug, city.slug, city.countrySlug);
  const pills = (
    [
      ['places', city.counts.places],
      ['food', city.counts.food],
      ['culture', city.counts.culture],
    ] as const
  ).filter(([, n]) => n > 0);

  return (
    <article className="wg-card wg-card-hover h-full overflow-hidden">
      <Link href={href} className="flex h-full flex-col">
        <div className="relative aspect-[4/3] w-full">
          <SmartImage
            image={city.image}
            alt={city.name}
            placeholderLabel={`${city.name} — city hero`}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            priority={priority}
            className="size-full"
          />
        </div>
        <div className="flex flex-1 flex-col gap-2 p-5">
          <h3 className="font-display text-[21px] font-semibold tracking-[-0.015em]">{city.name}</h3>
          <p className="text-[13px] text-ink-soft">{city.regionLabel}</p>
          {pills.length > 0 && (
            <ul className="mt-auto flex flex-wrap gap-2 pt-2">
              {pills.map(([cat, n]) => (
                <li key={cat}>
                  <CountPill category={cat} n={n} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Link>
    </article>
  );
}

/** Count pills keep their own category colour even off a category page — this
 *  is the one place colour is allowed to disagree with the page accent, because
 *  it is labelling a category, not the page. */
function CountPill({ category, n }: { category: Category; n: number }) {
  const styles: Record<string, string> = {
    places: 'bg-fact-teal-bg text-fact-teal-fg border-fact-teal-bd',
    food: 'bg-fact-red-bg text-fact-red-fg border-fact-red-bd',
    culture: 'bg-fact-violet-bg text-fact-violet-fg border-fact-violet-bd',
    experiences: 'bg-fact-amber-bg text-fact-amber-fg border-fact-amber-bd',
  };
  return (
    <span className={`rounded-full border px-2.5 py-1 text-[12px] font-semibold ${styles[category]}`}>
      {n} {category}
    </span>
  );
}

/** Horizontal rail item — "Also in Rajasthan", "If you liked this". */
export function RailCard({ entity }: { entity: EntityCardData }) {
  const href = routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug, entity.countrySlug);
  return (
    <article className="wg-card wg-card-hover w-[240px] overflow-hidden sm:w-[268px]">
      <Link href={href} className="block">
        <div className="relative aspect-[4/3] w-full">
          <SmartImage
            image={entity.image}
            alt={entity.name}
            placeholderLabel={entity.name}
            sizes="268px"
            className="size-full"
          />
        </div>
        <div className="p-4">
          <h3 className="font-display text-[17px] font-semibold leading-tight">{entity.name}</h3>
          <p className="mt-1 text-[12px] text-ink-soft">
            {entity.typeLabel} · {entity.cityName}
          </p>
        </div>
      </Link>
    </article>
  );
}
