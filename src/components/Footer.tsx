import Link from 'next/link';
import { routes } from '@/lib/routes';

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-24 border-t border-line bg-sunk">
      <div className="wg-shell py-12 md:py-16">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden
                className="block size-[22px] rounded-md"
                style={{ background: 'linear-gradient(140deg,#FF8A1F,#FF5A36 55%,#0FB5A0)' }}
              />
              <span className="font-display text-[19px] font-bold">FactTrail</span>
            </div>
            <p className="mt-3 max-w-[44ch] text-[14px] leading-relaxed text-ink-soft">
              Every claim sourced and dated. Affiliate links disclosed, never above the fold.
            </p>
          </div>

          <FooterCol title="Discover">
            <FooterLink href={routes.india()}>India</FooterLink>
            <FooterLink href={routes.world()}>World</FooterLink>
            <FooterLink href={routes.themes()}>Themes</FooterLink>
            <FooterLink href="/search">Search</FooterLink>
            <FooterLink href="/ask">Ask FactTrail</FooterLink>
            <FooterLink href="/plan">Plan a trip</FooterLink>
            <FooterLink href="/compare">Compare</FooterLink>
          </FooterCol>

          <FooterCol title="Trust">
            <FooterLink href={routes.about()}>How we verify</FooterLink>
            <FooterLink href={routes.attributions()}>Attributions</FooterLink>
          </FooterCol>
          {/* Privacy / Terms / Contact / Disclosure linked to pages that did not
              exist (404 on every page view). They return when the pages are
              written with the owner's contact details — 2.0 roadmap Phase 1. */}
        </div>

        {/* Not decorative and not optional: OSM's ODbL and Wikivoyage's
            CC-BY-SA both require attribution wherever their data appears, and
            it appears on most pages. */}
        <div className="mt-10 border-t border-line pt-6">
          <p className="wg-mono text-muted">
            Geodata © OpenStreetMap contributors, ODbL. Place names, populations and time zones from
            GeoNames, CC BY 4.0. Some text from Wikivoyage under CC-BY-SA 3.0.
            Photography licensed per asset — see{' '}
            <Link href={routes.attributions()} className="underline underline-offset-2 hover:text-ink-soft">
              attributions
            </Link>
            .
          </p>
          <p className="wg-mono mt-2 text-muted">© {year} FactTrail</p>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="wg-eyebrow font-sans text-muted">{title}</h2>
      <ul className="mt-3 flex flex-col gap-2">{children}</ul>
    </div>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="text-[14px] text-ink-soft transition-colors hover:text-ink">
        {children}
      </Link>
    </li>
  );
}
