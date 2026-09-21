import Image from 'next/image';
import type { ImageRef } from '@/lib/queries';

/**
 * The only way an image reaches a page.
 *
 * Two things it guarantees that a bare <Image> would not:
 *
 *  - A missing asset degrades to a designed placeholder, not a broken box or a
 *    collapsed layout. Launch content outpaces licensed photography, and a
 *    half-illustrated page should still look deliberate.
 *  - The focal point travels with the asset, so the same photograph crops
 *    correctly at 4:3 on a card and 21:9 in a hero without a second upload.
 */
export function SmartImage({
  image,
  alt,
  placeholderLabel,
  sizes,
  priority = false,
  className = '',
  duotone = true,
  fill = true,
}: {
  image: ImageRef | null;
  alt?: string;
  /** What belongs here — shown on the placeholder, e.g. "Amer Fort, ramp". */
  placeholderLabel?: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  duotone?: boolean;
  fill?: boolean;
}) {
  if (!image) {
    return (
      <div className={`relative size-full overflow-hidden bg-sunk ${className}`} aria-hidden={!placeholderLabel}>
        {/* Accent-tinted, not grey: a placeholder that belongs to the page. */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(120% 90% at 20% 15%, rgb(var(--accent-rgb) / 0.22), transparent 60%), radial-gradient(90% 80% at 85% 90%, rgb(var(--accent-rgb) / 0.14), transparent 65%)',
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.5]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(135deg, transparent 0 9px, rgb(26 20 16 / 0.025) 9px 10px)',
          }}
        />
        {placeholderLabel && (
          <div className="absolute inset-0 grid place-items-center p-4">
            <p className="max-w-[80%] text-center text-[12px] font-medium leading-snug text-accent-700/70">
              {placeholderLabel}
            </p>
          </div>
        )}
      </div>
    );
  }

  const objectPosition = `${(image.focalX * 100).toFixed(1)}% ${(image.focalY * 100).toFixed(1)}%`;

  // `size-full` is load-bearing. The wrapper must fill whatever box the caller
  // gives it, and it cannot rely on the caller passing `absolute inset-0`:
  // Tailwind emits `.relative` after `.absolute`, so the `relative` here wins
  // and the wrapper collapses to zero height — the image loads correctly and
  // is then clipped to nothing. That failure is invisible to any check that
  // counts loaded images rather than rendered ones.
  return (
    <div className={`relative size-full overflow-hidden ${className}`}>
      <Image
        src={image.url}
        alt={alt ?? image.alt ?? ''}
        fill={fill}
        sizes={sizes}
        priority={priority}
        // Below the fold by default; the hero opts in with `priority`.
        loading={priority ? undefined : 'lazy'}
        className="object-cover"
        style={{ objectPosition }}
        placeholder={image.blurhash ? 'blur' : 'empty'}
        blurDataURL={image.blurhash ?? undefined}
      />
      {duotone && <div className="wg-duotone" aria-hidden />}
    </div>
  );
}
