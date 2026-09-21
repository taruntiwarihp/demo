import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { routes } from '@/lib/routes';
import { LoginForm } from '@/app/admin/login/LoginForm';

export const metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect(routes.admin.root());

  return (
    <div className="grid min-h-screen place-items-center bg-[#F6F5F3] px-5">
      <div className="w-full max-w-[400px]">
        <div className="mb-7 flex items-center gap-2.5">
          <span
            aria-hidden
            className="block size-[26px] rounded-lg"
            style={{ background: 'linear-gradient(140deg,#FF8A1F,#FF5A36 55%,#0FB5A0)' }}
          />
          <span className="font-display text-[21px] font-bold">Wandergrid</span>
        </div>

        <div className="rounded-2xl border border-[#E3E0DA] bg-white p-7 shadow-card">
          <h1 className="text-[20px] font-semibold">Sign in to the CMS</h1>
          <p className="mt-1.5 text-[13px] text-ink-soft">
            Content operations — entries, evidence, media and sources.
          </p>
          <LoginForm />
        </div>

        <p className="mt-5 text-center text-[12px] text-muted">
          Access is by account only. There is no public sign-up.
        </p>
      </div>
    </div>
  );
}
