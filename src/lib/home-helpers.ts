import { formatDateShort } from '@/lib/format';
import { freshness } from '@/lib/facts';

export { formatDateShort };

/**
 * The right-hand status on a "recently re-verified" row.
 *
 * Showing three states rather than one is deliberate: a column of uniform
 * green reads as decoration, while "Expiring" and "In review" alongside it
 * read as a process that is actually running.
 */
export function freshnessLabel(
  expiresAt: Date,
  verifiedAt: Date,
): { label: string; tone: 'ok' | 'warn' | 'muted' } {
  const state = freshness(expiresAt);
  if (state === 'expired') return { label: 'In review', tone: 'muted' };
  if (state === 'expiring') return { label: 'Expiring', tone: 'warn' };
  return { label: `Verified ${formatDateShort(verifiedAt)}`, tone: 'ok' };
}
