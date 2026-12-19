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
        <div className="wg-media relative aspect-[4/3] w-full">
          <SmartImage
            image={entity.image}
            alt={entity.name}
            placeholderLabel={`${entity.name} — ${entity.typeLabel.toLowerCase()}`}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            priority={priority}
            className="size-full"
          />
          <span className="wg-eyebrow absolute left-3 top-3 rounded-[var(--radius-chip)] bg-canvas/[0.95] px-2 py-1 text-accent-700 shadow-sm">
            {entity.typeLabel}
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-2.5 p-5">
          <h3 className="font-display text-[20px] font-semibold leading-[1.2] tracking-[-0.015em] md:text-[21px]">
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
      <Link href={href} className="flex h-full flex-col focus-visible:outline-offset-[-2px]">
        <div className="wg-media relative aspect-[4/3] w-full">
          <SmartImage
            image={city.image}
            alt={city.name}
            placeholderLabel={`${city.name} — city hero`}
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
            priority={priority}
            className="size-full"
          />
        </div>
        <div className="flex flex-1 flex-col gap-1 p-4 md:p-5">
          <h3 className="font-display text-[19px] font-semibold leading-tight tracking-[-0.015em] md:text-[21px]">
            {city.name}
          </h3>
          <p className="text-[13px] text-ink-soft">{city.regionLabel}</p>
          {pills.length > 0 && (
            <ul className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-3 text-[12px] font-medium text-ink-soft">
              {pills.map(([cat, n]) => (
                <li key={cat} className="flex items-center gap-1.5">
                  <CountDot category={cat} />
                  {n} {n === 1 && cat === 'places' ? 'place' : cat}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Link>
    </article>
  );
}

/** Count dots keep their own category colour even off a category page — this
 *  is the one place colour is allowed to disagree with the page accent, because
 *  it is labelling a category, not the page. The text beside it carries the
 *  meaning; the dot is a quiet key. */
function CountDot({ category }: { category: Category }) {
  const styles: Record<string, string> = {
    places: 'bg-fact-teal-fg',
    food: 'bg-fact-red-fg',
    culture: 'bg-fact-violet-fg',
    experiences: 'bg-fact-amber-fg',
  };
  return <span aria-hidden className={`size-1.5 flex-none rounded-full ${styles[category]}`} />;
}

/** Horizontal rail item — "Also in Rajasthan", "If you liked this". */
export function RailCard({ entity }: { entity: EntityCardData }) {
  const href = routes.entity(entity.stateSlug, entity.citySlug, entity.category, entity.slug, entity.countrySlug);
  return (
    <article className="wg-card wg-card-hover w-[240px] overflow-hidden sm:w-[268px]">
      <Link href={href} className="block focus-visible:outline-offset-[-2px]">
        <div className="wg-media relative aspect-[4/3] w-full">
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
