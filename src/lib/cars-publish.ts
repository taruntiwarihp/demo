import { cycleOf } from '@/pipeline/cars-verify';

/* ===========================================================================
   When a car model may go live (Phase 6). Checked in /admin/cars before the
   Publish button works, and again on the server when it is pressed. Pure.

   A model page must answer the basic EV questions from approved facts:
   a claimed range WITH its test cycle, the battery size, and at least
   CAR_PUBLISH_MIN_FACTS live facts in all.
   =========================================================================== */

export const CAR_PUBLISH_MIN_FACTS = 4;

export interface CarGateFact { type: string; qualifier: string | null; expiresAt: Date }

export function carPublishGate(facts: CarGateFact[], now = new Date()): { ok: boolean; reasons: string[] } {
  const live = facts.filter((f) => f.expiresAt.getTime() > now.getTime());
  const reasons: string[] = [];
  if (!live.some((f) => f.type === 'range_km' && cycleOf(f.qualifier))) reasons.push('needs an approved claimed range with its test cycle');
  if (!live.some((f) => f.type === 'battery_kwh')) reasons.push('needs an approved battery size');
  if (live.length < CAR_PUBLISH_MIN_FACTS) reasons.push(`needs at least ${CAR_PUBLISH_MIN_FACTS} approved specs (has ${live.length})`);
  return { ok: reasons.length === 0, reasons };
}
