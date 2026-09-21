'use client';

import { useState, useTransition } from 'react';
import { setEntityState } from '@/app/admin/actions';

/**
 * The editorial ladder, in order. Showing it as a path rather than a dropdown
 * makes the workflow visible: research → draft → review → approved → published,
 * with re-check hanging off the end as the state a job puts things into.
 */
const LADDER = [
  { key: 'research', label: 'Research' },
  { key: 'ai_draft', label: 'AI draft' },
  { key: 'editor_review', label: 'Editor review' },
  { key: 'approved', label: 'Approved' },
  { key: 'published', label: 'Published' },
] as const;

export function StateControls({
  entityId,
  current,
  canPublish,
}: {
  entityId: number;
  current: string;
  canPublish: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const move = (next: string) => {
    setError(null);
    startTransition(async () => {
      try {
        await setEntityState(entityId, next);
      } catch (err) {
        setError((err as Error).message);
      }
    });
  };

  return (
    <div>
      <ol className="flex flex-col gap-1.5">
        {LADDER.map((step) => {
          const active = step.key === current;
          const blocked = step.key === 'published' && !canPublish;
          return (
            <li key={step.key}>
              <button
                type="button"
                disabled={pending || active || blocked}
                onClick={() => move(step.key)}
                title={blocked ? 'Publishing is an editor action' : undefined}
                className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-[13px] transition ${
                  active
                    ? 'border-ink bg-ink text-canvas'
                    : blocked
                      ? 'cursor-not-allowed border-[#E3E0DA] bg-white text-muted'
                      : 'border-[#E3E0DA] bg-white hover:border-ink-soft'
                }`}
              >
                <span
                  aria-hidden
                  className={`size-2 rounded-full ${active ? 'bg-canvas' : 'bg-[#D6D2CA]'}`}
                />
                {step.label}
                {active && <span className="ml-auto text-[11px] opacity-70">current</span>}
                {blocked && <span className="ml-auto text-[11px]">editor only</span>}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={pending || current === 'archived'}
          onClick={() => move('archived')}
          className="h-8 flex-1 rounded-lg border border-[#E3E0DA] bg-white text-[12px] text-ink-soft hover:border-ink-soft disabled:opacity-50"
        >
          Archive
        </button>
        <button
          type="button"
          disabled={pending || current === 'needs_recheck'}
          onClick={() => move('needs_recheck')}
          className="h-8 flex-1 rounded-lg border border-fact-amber-bd bg-fact-amber-bg text-[12px] font-medium text-fact-amber-fg disabled:opacity-50"
        >
          Flag re-check
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-fact-red-bd bg-fact-red-bg px-3 py-2 text-[12px] text-fact-red-fg">
          {error}
        </p>
      )}
    </div>
  );
}
