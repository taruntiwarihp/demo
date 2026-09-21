'use client';

import { useTransition } from 'react';
import { toggleSource } from '@/app/admin/actions';

export function SourceToggle({
  id,
  enabled,
  canToggle,
}: {
  id: number;
  enabled: boolean;
  canToggle: boolean;
}) {
  const [pending, startTransition] = useTransition();

  if (!canToggle) {
    return (
      <span
        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
          enabled ? 'bg-fact-green-bg text-fact-green-fg' : 'bg-[#EFEDE8] text-muted'
        }`}
      >
        {enabled ? 'Enabled' : 'Disabled'}
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => toggleSource(id, !enabled).then(() => undefined))}
      aria-pressed={enabled}
      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
        enabled
          ? 'bg-fact-green-bg text-fact-green-fg hover:brightness-95'
          : 'bg-[#EFEDE8] text-muted hover:brightness-95'
      }`}
    >
      {pending ? '…' : enabled ? 'Enabled' : 'Disabled'}
    </button>
  );
}
