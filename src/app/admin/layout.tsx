import type { Metadata } from 'next';
import Link from 'next/link';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { logoutAction } from '@/app/admin/actions';

export const metadata: Metadata = {
  title: { default: 'CMS', template: '%s · FactTrail CMS' },
  // Belt and braces alongside the robots.txt disallow.
  robots: { index: false, follow: false, nocache: true },
};

/**
 * The CMS shell.
 *
 * Deliberately a different visual register from the public site: denser, no
 * display serif, a cool grey ground. Nobody should be able to mistake a
 * preview for the live page, and an operator should feel like they are in a
 * tool rather than in the magazine.
 *
 * The login page renders without this chrome — see the session check below.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  // Unauthenticated: render bare. The login page handles its own layout and
  // every other admin page guards itself, so this cannot leak content.
  if (!session) return <>{children}</>;

  return (
    <div data-accent="brand" className="min-h-screen bg-[#F6F5F3] text-ink">
      <header className="sticky top-0 z-40 border-b border-[#E3E0DA] bg-[#FBFAF8]">
        <div className="mx-auto flex h-14 max-w-[1500px] items-center gap-6 px-5">
          <Link href={routes.admin.root()} className="flex items-center gap-2.5">
            <span
              aria-hidden
              className="block size-[22px] rounded-md"
              style={{ background: 'linear-gradient(140deg,#FF8A1F,#FF5A36 55%,#0FB5A0)' }}
            />
            <span className="text-[15px] font-bold tracking-tight">FactTrail CMS</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="CMS sections">
            <NavLink href={routes.admin.root()}>Dashboard</NavLink>
            <NavLink href={routes.admin.queue()}>Queue</NavLink>
            <NavLink href={routes.admin.pipeline()}>Pipeline</NavLink>
            <NavLink href={routes.admin.cities()}>Cities</NavLink>
            <NavLink href={routes.admin.cars()}>Cars</NavLink>
            <NavLink href={routes.admin.entities()}>Entries</NavLink>
            <NavLink href={routes.admin.media()}>Media</NavLink>
            <NavLink href={routes.admin.sources()}>Sources</NavLink>
            <NavLink href={routes.admin.search()}>Search log</NavLink>
          </nav>

          <div className="ml-auto flex items-center gap-4">
            <Link
              href={routes.home()}
              target="_blank"
              className="text-[13px] text-ink-soft underline-offset-2 hover:underline"
            >
              View site ↗
            </Link>
            <span className="hidden text-[13px] sm:inline">
              {session.name}
              <span className="ml-1.5 rounded-full bg-[#ECEAE5] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-ink-soft">
                {session.role}
              </span>
            </span>
            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded-lg border border-[#E3E0DA] bg-white px-3 py-1.5 text-[13px] font-medium hover:border-ink-soft"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto border-t border-[#E3E0DA] px-5 py-2 md:hidden" aria-label="CMS sections">
          <NavLink href={routes.admin.root()}>Dashboard</NavLink>
          <NavLink href={routes.admin.queue()}>Queue</NavLink>
          <NavLink href={routes.admin.pipeline()}>Pipeline</NavLink>
          <NavLink href={routes.admin.cities()}>Cities</NavLink>
          <NavLink href={routes.admin.cars()}>Cars</NavLink>
          <NavLink href={routes.admin.entities()}>Entries</NavLink>
          <NavLink href={routes.admin.media()}>Media</NavLink>
          <NavLink href={routes.admin.sources()}>Sources</NavLink>
        </nav>
      </header>

      <main className="mx-auto max-w-[1500px] px-5 py-8">{children}</main>
    </div>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="whitespace-nowrap rounded-lg px-3 py-1.5 text-[14px] font-medium text-ink-soft transition-colors hover:bg-[#ECEAE5] hover:text-ink"
    >
      {children}
    </Link>
  );
}
