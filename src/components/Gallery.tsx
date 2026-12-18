'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import type { ImageRef } from '@/lib/queries';
import { SmartImage } from '@/components/SmartImage';

/**
 * Mosaic gallery + lightbox.
 *
 * The lightbox is a real modal: focus is trapped while it is open, Escape
 * closes it, and focus returns to the tile that opened it. Every frame carries
 * its rights line, because an image shown full-bleed is the one most likely to
 * be screenshotted and reused.
 */
export function Gallery({
  images,
  entityName,
  variant = 'mosaic',
}: {
  images: ImageRef[];
  entityName: string;
  /** hero = the top of an entry page (roadmap §11.5): 1 large + 4 small on
   *  desktop, a swipe carousel on phones, first frame loaded eagerly. */
  variant?: 'mosaic' | 'hero';
}) {
  const [lightbox, setLightbox] = useState<number | null>(null);
  const triggers = useRef<(HTMLButtonElement | null)[]>([]);

  const close = useCallback(() => {
    const i = lightbox;
    setLightbox(null);
    if (i != null) triggers.current[i]?.focus();
  }, [lightbox]);

  if (variant === 'hero') {
    return (
      <>
        <HeroMosaic images={images} entityName={entityName} onOpen={setLightbox} triggers={triggers} />
        {lightbox !== null && images[lightbox] && (
          <Lightbox images={images} index={lightbox} onIndex={setLightbox} onClose={close} entityName={entityName} />
        )}
      </>
    );
  }

  if (images.length === 0) {
    // A five-slot mosaic with nothing in it still holds its shape, so the page
    // does not reflow when photography lands.
    return (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:grid-rows-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className={`overflow-hidden rounded-[var(--radius-inner)] ${
              i === 0 ? 'col-span-2 row-span-2 aspect-square md:aspect-auto' : 'aspect-[4/3]'
            }`}
          >
            <SmartImage
              image={null}
              sizes="1px"
              placeholderLabel={i === 0 ? `${entityName} — lead photograph` : undefined}
              className="size-full"
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:grid-rows-2">
        {images.slice(0, 5).map((img, i) => (
          <button
            key={img.id}
            ref={(el) => {
              triggers.current[i] = el;
            }}
            type="button"
            onClick={() => setLightbox(i)}
            className={`group relative overflow-hidden rounded-[var(--radius-inner)] ${
              i === 0 ? 'col-span-2 row-span-2 aspect-square md:aspect-auto' : 'aspect-[4/3]'
            }`}
          >
            <span className="sr-only">Open image: {img.caption ?? `${entityName} photo ${i + 1}`}</span>
            <SmartImage
              image={img}
              alt={img.alt ?? img.caption ?? `${entityName}, photo ${i + 1}`}
              sizes={i === 0 ? '(max-width: 768px) 100vw, 50vw' : '(max-width: 768px) 50vw, 25vw'}
              className="size-full motion-safe:transition-transform motion-safe:duration-200 group-hover:scale-[1.03]"
            />
          </button>
        ))}
      </div>

      {lightbox !== null && images[lightbox] && (
        <Lightbox
          images={images}
          index={lightbox}
          onIndex={setLightbox}
          onClose={close}
          entityName={entityName}
        />
      )}
    </>
  );
}

/** Desktop tile spans for 1–5 frames in a 4 × 2 grid, so any count fills it. */
function tileSpan(i: number, n: number): string {
  if (n === 1) return 'md:col-span-4 md:row-span-2';
  if (n === 2) return 'md:col-span-2 md:row-span-2';
  if (i === 0) return 'md:col-span-2 md:row-span-2';
  if (n === 3) return 'md:col-span-2';
  if (n === 4 && i === 1) return 'md:col-span-2';
  return '';
}

function HeroMosaic({
  images,
  entityName,
  onOpen,
  triggers,
}: {
  images: ImageRef[];
  entityName: string;
  onOpen: (i: number) => void;
  triggers: React.RefObject<(HTMLButtonElement | null)[]>;
}) {
  if (images.length === 0) {
    return (
      <div className="aspect-[16/9] overflow-hidden rounded-[var(--radius-plate)] md:aspect-[21/8]">
        <SmartImage image={null} sizes="1px" placeholderLabel={`${entityName}: photographs are being cleared`} className="size-full" />
      </div>
    );
  }
  const desk = Math.min(images.length, 5);
  return (
    <div className="relative">
      <ul
        aria-label={`Photographs of ${entityName}`}
        className="-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:grid md:h-[clamp(320px,36vw,480px)] md:grid-cols-4 md:grid-rows-2 md:gap-2 md:overflow-visible md:px-0"
      >
        {images.map((img, i) => (
          <li
            key={img.id}
            className={`relative aspect-[4/3] w-[86%] flex-none snap-center overflow-hidden rounded-[var(--radius-inner)] md:aspect-auto md:w-auto ${
              i >= 5 ? 'md:hidden' : tileSpan(i, desk)
            } ${i === 0 ? 'md:rounded-l-[var(--radius-plate)]' : ''}`}
          >
            <button
              ref={(el) => {
                triggers.current[i] = el;
              }}
              type="button"
              onClick={() => onOpen(i)}
              className="group block size-full"
            >
              <span className="sr-only">
                Open photo {i + 1} of {images.length}: {img.caption ?? img.alt ?? entityName}
              </span>
              <SmartImage
                image={img}
                alt={img.alt ?? img.caption ?? `${entityName}, photo ${i + 1}`}
                sizes={i === 0 ? '(max-width: 768px) 86vw, 50vw' : '(max-width: 768px) 86vw, 25vw'}
                priority={i === 0}
                duotone={false}
                className="size-full motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-[1.03]"
              />
              {/* Credit on the frame: always on phones, on hover or focus on desktop.
                  Solid backing, no fade, so it reads at every frame. */}
              <span
                aria-hidden
                className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-md bg-ink/80 px-2 py-1 text-left text-[11px] text-canvas md:hidden md:group-hover:block md:group-focus-visible:block"
              >
                {img.attribution}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {images.length > 1 && (
        <button
          type="button"
          onClick={() => onOpen(0)}
          className="absolute bottom-3 right-3 inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[14px] font-semibold text-ink shadow-[var(--shadow-lift)] hover:bg-sunk max-md:hidden"
        >
          <span aria-hidden>▦</span> Show all {images.length} photos
        </button>
      )}
      {images.length > 1 && (
        <p className="mt-2 text-[12px] text-muted md:hidden" aria-hidden>
          Swipe for {images.length} photos · tap one for its credit and licence
        </p>
      )}
    </div>
  );
}

function Lightbox({
  images,
  index,
  onIndex,
  onClose,
  entityName,
}: {
  images: ImageRef[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  entityName: string;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const img = images[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose();
      if (e.key === 'ArrowRight') return onIndex((index + 1) % images.length);
      if (e.key === 'ArrowLeft') return onIndex((index - 1 + images.length) % images.length);
      if (e.key !== 'Tab') return;

      // Focus trap: the modal is the whole tab order while it is open.
      const focusables = dialogRef.current?.querySelectorAll<HTMLElement>('button');
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.querySelector('button')?.focus();

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [index, images.length, onClose, onIndex]);

  if (!img) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${entityName} gallery, image ${index + 1} of ${images.length}`}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center p-4 md:p-10"
      style={{ background: 'rgba(20,16,12,.92)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 grid size-11 place-items-center rounded-full border border-canvas/20 text-canvas transition hover:bg-canvas/10"
      >
        <span className="sr-only">Close</span>
        <span aria-hidden className="text-[18px]">
          ✕
        </span>
      </button>

      <div className="relative flex max-h-[76vh] w-full max-w-5xl items-center justify-center overflow-hidden rounded-[var(--radius-plate)]">
        <Image
          src={img.url}
          alt={img.alt ?? img.caption ?? `${entityName}, image ${index + 1}`}
          width={img.width ?? 2000}
          height={img.height ?? 1400}
          sizes="(max-width: 1024px) 100vw, 1024px"
          className="max-h-[76vh] w-auto object-contain"
          priority
        />
      </div>

      <div className="mt-4 w-full max-w-5xl text-canvas">
        {img.caption && <p className="text-[15px] font-medium">{img.caption}</p>}
        <p className="wg-mono mt-1 text-canvas/60">
          {img.attribution}
          {img.license ? ` · ${img.license}` : ''}
        </p>
      </div>

      {images.length > 1 && (
        <div className="mt-4 flex items-center gap-3">
          <NavButton label="Previous image" onClick={() => onIndex((index - 1 + images.length) % images.length)}>
            ←
          </NavButton>
          <span className="wg-mono text-canvas/60">
            {index + 1} / {images.length}
          </span>
          <NavButton label="Next image" onClick={() => onIndex((index + 1) % images.length)}>
            →
          </NavButton>
        </div>
      )}
    </div>
  );
}

function NavButton({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="grid size-11 place-items-center rounded-full border border-canvas/25 text-canvas transition hover:bg-canvas/10"
    >
      <span className="sr-only">{label}</span>
      <span aria-hidden>{children}</span>
    </button>
  );
}
