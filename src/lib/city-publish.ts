/**
 * When may a city page go public? Roadmap §6, as narrowed for wave 0:
 *
 *  - an intro that an editor approved, readable by the same rules as every
 *    page (gate G10: short paragraphs and sentences);
 *  - best months only if sourced: there is no sourced season data for a new
 *    city yet, so a city that is not live must have none;
 *  - at least 8 indexable entries (approved or published, with a cleared
 *    hero image) across at least 2 categories;
 *  - a cleared hero image of its own.
 *
 * Pure (no database, no server-only import) so it is unit-tested and the
 * admin action and the page share one rule. Neighbourhoods (§6 asks for 3)
 * are not checked yet: no source for them exists; see docs/PIPELINE.md.
 */
import { gateG10 } from '@/pipeline/gates';
import { wordCount } from '@/pipeline/text';

export const CITY_MIN_ENTITIES = 8;
export const CITY_MIN_CATEGORIES = 2;
export const CITY_INTRO_WORDS = { min: 40, max: 160 } as const;

export interface CityPublishInput {
  intro: string | null;
  /** Months stored on the city row (1–12). */
  bestMonths: number[];
  /** True only when a sourced season fact backs them (none exists for new cities yet). */
  bestMonthsSourced: boolean;
  entities: { category: string; state: string; hasHero: boolean }[];
  hasHeroImage: boolean;
}

export interface CityPublishCheck {
  ok: boolean;
  reasons: string[];
  indexable: number;
  categories: string[];
}

export const INDEXABLE_STATES = new Set(['approved', 'published']);

export function cityPublishCheck(c: CityPublishInput): CityPublishCheck {
  const reasons: string[] = [];
  const intro = (c.intro ?? '').trim();
  const words = wordCount(intro);
  if (!intro) reasons.push('no approved intro');
  else {
    if (words < CITY_INTRO_WORDS.min || words > CITY_INTRO_WORDS.max) {
      reasons.push(`intro is ${words} words; it must be ${CITY_INTRO_WORDS.min}–${CITY_INTRO_WORDS.max}`);
    }
    const g10 = gateG10({ answer: '', blocks: [{ heading: 'Intro', bodyMd: intro, citedFactIds: [] }], faqs: [] });
    reasons.push(...g10.reasons.map((r) => `readability: ${r.replace(/^block "Intro": /, '')}`));
  }
  if (c.bestMonths.length && !c.bestMonthsSourced) reasons.push('best months are set but not sourced: clear them');
  const ready = c.entities.filter((e) => INDEXABLE_STATES.has(e.state) && e.hasHero);
  const categories = [...new Set(ready.map((e) => e.category))].sort();
  if (ready.length < CITY_MIN_ENTITIES) reasons.push(`${ready.length} indexable entries (approved or published, with a hero image); the minimum is ${CITY_MIN_ENTITIES}`);
  if (categories.length < CITY_MIN_CATEGORIES) reasons.push(`${categories.length} categor${categories.length === 1 ? 'y' : 'ies'} among them; the minimum is ${CITY_MIN_CATEGORIES}`);
  if (!c.hasHeroImage) reasons.push('no cleared hero image for the city');
  return { ok: reasons.length === 0, reasons, indexable: ready.length, categories };
}

/** Where an approved entry goes: live if its city is live, otherwise it waits for the city. */
export function stateAfterApproval(entityState: string, cityState: string | null): 'published' | 'approved' | null {
  if (entityState === 'published') return null;
  return cityState === 'published' ? 'published' : 'approved';
}
