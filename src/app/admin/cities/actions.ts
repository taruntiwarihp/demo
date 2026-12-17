'use server';

import { revalidatePath } from 'next/cache';
import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { audit, requireRole } from '@/lib/admin-guard';
import { cityPublishCheck } from '@/lib/city-publish';
import { cityPublishInput } from '@/lib/city-admin';
import { routes } from '@/lib/routes';

/* ===========================================================================
   Wave 0 city actions (roadmap Phase 4). Same order as every admin action:
   role check, change, audit row. An editor writes or approves the intro; the
   city goes public only when cityPublishCheck passes, checked again here on
   the server whatever the page showed.
   =========================================================================== */

type Row = Record<string, unknown>;
const rows = async <T extends Row>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];

export async function saveCityIntro(cityId: number, formData: FormData) {
  const session = await requireRole('editor');
  const intro = String(formData.get('intro') ?? '').replace(/\r\n/g, '\n').trim().slice(0, 2000) || null;
  const [c] = await rows<{ intro: string | null; state: string }>(sql`SELECT intro, state::text AS state FROM cities WHERE id = ${cityId}`);
  if (!c) throw new Error('City not found');
  // A live city's intro is changed in the city editor, not here.
  if (c.state === 'published') throw new Error('This city is live; its copy is not edited from the wave page');
  await db.execute(sql`UPDATE cities SET intro = ${intro}, updated_at = NOW() WHERE id = ${cityId}`);
  await audit(session.userId, 'city.intro', { table: 'cities', id: cityId }, { before: { intro: c.intro }, after: { intro } });
  revalidatePath(routes.admin.cities());
}

export async function publishCity(cityId: number) {
  const session = await requireRole('editor');
  const input = await cityPublishInput(cityId);
  if (!input) throw new Error('City not found');
  if (input.cityState === 'published') throw new Error('This city is already live');
  const check = cityPublishCheck(input);
  if (!check.ok) throw new Error(`Not ready: ${check.reasons.join('; ')}`);

  const published = await db.transaction(async (tx) => {
    const run = async <T extends Row>(q: ReturnType<typeof sql>) => (await tx.execute(q)).rows as T[];
    const [c] = await run<{ state_id: number; blurb: string | null; intro: string | null }>(sql`
      SELECT state_id, blurb, intro FROM cities WHERE id = ${cityId} FOR UPDATE`);
    // The card line under the city name: the intro's first sentence when no blurb exists.
    const firstSentence = (c?.intro ?? '').split(/(?<=[.!?])\s+/)[0]?.slice(0, 300) ?? null;
    await run(sql`UPDATE cities SET state = 'published', blurb = COALESCE(blurb, ${firstSentence}), updated_at = NOW() WHERE id = ${cityId}`);
    // The region page lists its live cities; it goes live with its first one.
    const region = await run<{ id: number }>(sql`
      UPDATE states SET state = 'published' WHERE id = ${c!.state_id} AND state <> 'published' RETURNING id`);
    // Approved entries (with a cleared hero) were waiting for their city.
    const entries = await run<{ id: number }>(sql`
      UPDATE entities e SET state = 'published', updated_at = NOW()
       WHERE e.city_id = ${cityId} AND e.state = 'approved'
         AND EXISTS (SELECT 1 FROM entity_images ei JOIN images i ON i.id = ei.image_id
                      WHERE ei.entity_id = e.id AND ei.role = 'hero' AND i.cleared_at IS NOT NULL)
       RETURNING e.id`);
    return { regionPublished: region.length > 0, entries: entries.map((r) => r.id) };
  });

  await audit(session.userId, 'city.publish', { table: 'cities', id: cityId }, {
    before: { state: input.cityState }, after: { state: 'published', ...published, indexable: check.indexable, categories: check.categories },
  });
  revalidatePath('/', 'layout');
}
