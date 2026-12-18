import Link from 'next/link';
import { formatDate } from '@/lib/format';
import { routes } from '@/lib/routes';

export interface SourceRow {
  id: number;
  title: string;
  url: string | null;
  publisher: string | null;
  license: string | null;
  fetchedAt: Date;
  type: string;
}

/**
 * Legally required, not a nicety: ODbL and CC-BY-SA both oblige us to name the
 * source wherever their material appears. It is also the single most
 * differentiating thing on the page, so it is styled as a feature rather than
 * tucked into a footer.
 */
export function SourceList({ sources }: { sources: SourceRow[] }) {
  if (sources.length === 0) return null;

  return (
    <section id="sources" aria-labelledby="sources-heading" className="wg-card scroll-mt-40 p-5 md:p-6">
      <h2 id="sources-heading" className="wg-eyebrow text-muted">
        Sources ({sources.length})
      </h2>
      <ol className="mt-3 flex flex-col gap-3">
        {sources.map((s, i) => (
          <li key={s.id} id={`source-${i + 1}`} className="flex scroll-mt-40 gap-2.5 rounded-md target:bg-accent-50">
            <span aria-hidden className="wg-mono flex-none pt-0.5 text-muted">
              [{i + 1}]
            </span>
            <div className="min-w-0">
              {s.url ? (
                <a
                  href={s.url}
                  target="_blank"
                  // noopener is a security requirement on any target=_blank;
                  // nofollow keeps our crawl budget on our own pages.
                  rel="noopener noreferrer nofollow"
                  className="text-[14px] font-medium text-link underline underline-offset-2 hover:text-ink"
                >
                  {s.title}
                </a>
              ) : (
                <span className="text-[14px] font-medium">{s.title}</span>
              )}
              <p className="wg-mono mt-0.5 text-muted">
                {[s.license, s.publisher, `retrieved ${formatDate(s.fetchedAt)}`]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </li>
        ))}
      </ol>

      <p className="wg-mono mt-4 border-t border-line pt-3 leading-relaxed text-muted">
        Geodata © OpenStreetMap contributors, ODbL. Some text from Wikivoyage under CC-BY-SA 3.0.
      </p>
      <p className="mt-3 text-[13px] leading-relaxed text-ink-soft">
        Every fact here has a source and a date, and is hidden once it is too old to trust.{' '}
        <Link href={routes.about()} className="font-semibold text-link underline underline-offset-2">
          How we check facts
        </Link>
      </p>
    </section>
  );
}
