'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { loginAction } from '@/app/admin/actions';

export function LoginForm() {
  const [state, action] = useActionState(loginAction, undefined);

  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      <Field label="Email" name="email" type="email" autoComplete="username" required autoFocus />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />

      {state?.error && (
        <p role="alert" className="rounded-lg border border-fact-red-bd bg-fact-red-bg px-3 py-2 text-[13px] text-fact-red-fg">
          {state.error}
        </p>
      )}

      <Submit />
    </form>
  );
}

function Submit() {
  // useFormStatus must be inside the form to read it — hence a child component.
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="h-11 rounded-xl bg-brand text-[15px] font-bold text-[#2B1400] transition hover:brightness-[0.97] disabled:opacity-60"
    >
      {pending ? 'Signing in…' : 'Sign in'}
    </button>
  );
}

function Field({
  label,
  name,
  ...rest
}: { label: string; name: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">{label}</span>
      <input
        name={name}
        {...rest}
        className="h-11 rounded-xl border border-[#E3E0DA] bg-white px-3 text-[15px] outline-none transition focus:border-brand"
      />
    </label>
  );
}
