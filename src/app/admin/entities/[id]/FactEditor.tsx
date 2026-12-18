'use client';

import { useState, useTransition } from 'react';
import { deleteFact, reverifyFact, upsertFact } from '@/app/admin/actions';
import { FACT_TYPES, TRAVEL_FACT_TYPES, ttlLabel, type FactTypeKey } from '@/lib/facts';

const TYPES = TRAVEL_FACT_TYPES.map((t) => [t, FACT_TYPES[t]] as [FactTypeKey, (typeof FACT_TYPES)[FactTypeKey]]);

interface ExistingFact {
  id: number;
  entityId: number;
  key: string;
  value: string;
  type: string;
}

/**
 * Two modes in one component because they share the same action.
 *
 * Row mode gives the one-click "still true" — which is the overwhelmingly
 * common operation at re-check time and deserves to be a single button rather
 * than a form. Re-verifying resets the TTL without touching the value, and is
 * audited distinctly from an edit, so "we checked and it had not changed" and
 * "we changed it" stay different events in the log.
 */
export function FactEditor(props: { fact: ExistingFact } | { entityId: number; mode: 'create' }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if ('fact' in props) {
    const { fact } = props;
    return (
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              try {
                await reverifyFact(fact.id);
              } catch (err) {
                setError((err as Error).message);
              }
            })
          }
          title="Confirm this claim is still true and reset its expiry"
          className="h-8 rounded-lg border border-[#E3E0DA] bg-white px-2.5 text-[12px] hover:border-verified hover:text-verified disabled:opacity-50"
        >
          Still true
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (!confirm(`Delete the claim "${fact.key}"? It will disappear from the live page.`)) return;
            startTransition(async () => {
              try {
                await deleteFact(fact.id, fact.entityId);
              } catch (err) {
                setError((err as Error).message);
              }
            });
          }}
          className="h-8 rounded-lg border border-[#E3E0DA] bg-white px-2.5 text-[12px] text-ink-soft hover:border-fact-red-bd hover:text-fact-red-fg disabled:opacity-50"
        >
          Remove
        </button>
        {error && <span className="self-center text-[11px] text-fact-red-fg">{error}</span>}
      </div>
    );
  }

  const [type, setType] = useState<FactTypeKey>('price');

  return (
    <form
      action={async (formData) => {
        setError(null);
        try {
          await upsertFact(formData);
          (document.activeElement as HTMLElement | null)?.blur();
        } catch (err) {
          setError((err as Error).message);
        }
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="entityId" value={props.entityId} />

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-medium">Type</span>
          <select
            name="type"
            value={type}
            onChange={(e) => setType(e.target.value as FactTypeKey)}
            className="h-9 rounded-lg border border-[#E3E0DA] bg-white px-2 text-[14px]"
          >
            {TYPES.map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label} ({ttlLabel(meta.ttlDays)})
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-medium">Key</span>
          <input
            name="key"
            required
            placeholder="price_for_two"
            className="h-9 rounded-lg border border-[#E3E0DA] bg-white px-3 font-mono text-[13px] outline-none focus:border-brand"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-[12px] font-medium">Value, exactly as it should read on the chip</span>
        <input
          name="value"
          required
          placeholder="₹450 for two"
          className="h-9 rounded-lg border border-[#E3E0DA] bg-white px-3 text-[14px] outline-none focus:border-brand"
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-medium">Confidence</span>
          <select name="confidence" defaultValue="high" className="h-9 rounded-lg border border-[#E3E0DA] bg-white px-2 text-[14px]">
            <option value="high">High — official source</option>
            <option value="medium">Medium — secondary source</option>
            <option value="low">Low — single unverified source</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-medium">Note (internal)</span>
          <input
            name="note"
            className="h-9 rounded-lg border border-[#E3E0DA] bg-white px-3 text-[14px] outline-none focus:border-brand"
          />
        </label>
      </div>

      <p className="text-[12px] text-ink-soft">
        Saving sets the verified date to now and the expiry to{' '}
        <strong>{ttlLabel(FACT_TYPES[type].ttlDays)}</strong> from today.
      </p>

      {error && (
        <p role="alert" className="rounded-lg border border-fact-red-bd bg-fact-red-bg px-3 py-2 text-[12px] text-fact-red-fg">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="h-9 self-start rounded-lg bg-brand px-4 text-[13px] font-semibold text-[#2B1400] disabled:opacity-50"
      >
        Save claim
      </button>
    </form>
  );
}
