import Link from 'next/link';
import { routes } from '@/lib/routes';
import { Logo } from '@/components/Logo';

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-24 border-t border-line bg-sunk">
      <div className="wg-shell py-12 md:py-16">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <Logo size={26} />
            <p className="mt-4 max-w-[40ch] text-[14px] leading-relaxed text-ink-soft">
              Places, food and culture in India and beyond. Every claim sourced and dated. Affiliate links
              disclosed, never above the fold.
            </p>
          </div>

          <FooterCol title="Explore">
            <FooterLink href={routes.world()}>World map</FooterLink>
            <FooterLink href={routes.india()}>India</FooterLink>
            <FooterLink href={routes.themes()}>Themes</FooterLink>
            <FooterLink href="/search">Search</FooterLink>
          </FooterCol>

          <FooterCol title="Tools">
            <FooterLink href="/ask">Ask FactTrail</FooterLink>
            <FooterLink href="/plan">Plan a trip</FooterLink>
            <FooterLink href="/compare">Compare</FooterLink>
            <FooterLink href={routes.saved()}>Saved</FooterLink>
          </FooterCol>

          <FooterCol title="Trust">
            <FooterLink href={routes.about()}>How we check facts</FooterLink>
            <FooterLink href={routes.attributions()}>Attributions</FooterLink>
          </FooterCol>
          {/* Privacy / Terms / Contact / Disclosure linked to pages that did not
              exist (404 on every page view). They return when the pages are
              written with the owner's contact details — 2.0 roadmap Phase 1. */}
        </div>

        {/* Not decorative and not optional: OSM's ODbL and Wikivoyage's
            CC-BY-SA both require attribution wherever their data appears, and
            it appears on most pages. */}
        <div className="mt-12 border-t border-line pt-6">
          <p className="max-w-[110ch] text-[12px] leading-relaxed text-muted">
            Geodata © OpenStreetMap contributors, ODbL. Place names, populations and time zones from
            GeoNames, CC BY 4.0. Some text from Wikivoyage under CC-BY-SA 3.0.
            Photography licensed per asset — see{' '}
            <Link href={routes.attributions()} className="underline underline-offset-2 hover:text-ink-soft">
              attributions
            </Link>
            .
          </p>
          <p className="mt-2 text-[12px] text-muted">© {year} FactTrail</p>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="wg-eyebrow font-sans text-muted">{title}</h2>
      <ul className="mt-2 flex flex-col">{children}</ul>
    </div>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      {/* 44px rows: full touch targets. */}
      <Link href={href} className="flex min-h-11 items-center text-[15px] text-ink-soft transition-colors hover:text-ink">
        {children}
      </Link>
    </li>
  );
}
