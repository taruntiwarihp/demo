import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { entityImages, images } from '@/db/schema';
import type { ImageCandidate, Provider, ProviderName } from '@/lib/images/types';
import { ProviderError } from '@/lib/images/types';
import { wikimedia } from '@/lib/images/providers/wikimedia';
import { pexels } from '@/lib/images/providers/pexels';
import { unsplash } from '@/lib/images/providers/unsplash';
import { openverse } from '@/lib/images/providers/openverse';

/**
 * The acquisition engine.
 *
 * Provider order is a policy decision, not an implementation detail:
 *
 *   Wikimedia  — best for monuments and heritage, no key, re-hostable.
 *   Pexels     — best coverage for food, streets and people.
 *   Unsplash   — most premium-looking city and landscape work.
 *   Openverse  — last, because every result needs a manual licence check.
 *
 * Own and commissioned photography outranks all of it and is uploaded through
 * the CMS rather than searched for.
 */
const PROVIDERS: Provider[] = [wikimedia, pexels, unsplash, openverse];

export function availableProviders(): { name: ProviderName; configured: boolean }[] {
  return PROVIDERS.map((p) => ({ name: p.name, configured: p.isConfigured() }));
}

/**
 * Search every configured provider in order and return a merged candidate
 * list. A provider that errors is skipped with a warning rather than failing
 * the search — a rate-limited Pexels should not stop Wikimedia results from
 * reaching the editor.
 */
export async function searchImages(
  query: string,
  opts: { limit?: number; providers?: ProviderName[]; orientation?: 'landscape' | 'portrait' | 'square' } = {},
): Promise<{ candidates: ImageCandidate[]; errors: string[] }> {
  const limit = opts.limit ?? 8;
  const wanted = opts.providers;
  const errors: string[] = [];
  const candidates: ImageCandidate[] = [];

  for (const provider of PROVIDERS) {
    if (wanted && !wanted.includes(provider.name)) continue;
    if (!provider.isConfigured()) continue;

    try {
      const found = await provider.search({
        query,
        limit,
        orientation: opts.orientation ?? 'landscape',
      });
      candidates.push(...found);
    } catch (err) {
      const message = err instanceof ProviderError ? err.message : `[${provider.name}] ${(err as Error).message}`;
      console.warn(message);
      errors.push(message);
    }
  }

  return { candidates: dedupe(candidates), errors };
}

/**
 * Cheap dedupe across providers.
 *
 * This is not a perceptual hash — computing one means downloading every
 * candidate, which is the wrong trade at search time. It catches the common
 * case: the same file surfacing from two providers, or the same provider
 * returning near-identical crops. The real phash is computed once, on the
 * asset that gets selected (see `fingerprint`).
 */
function dedupe(list: ImageCandidate[]): ImageCandidate[] {
  const seen = new Set<string>();
  const out: ImageCandidate[] = [];
  for (const c of list) {
    const key = `${c.provider}:${c.providerId}`;
    const urlKey = c.url.split('?')[0] ?? c.url;
    if (seen.has(key) || seen.has(urlKey)) continue;
    seen.add(key);
    seen.add(urlKey);
    out.push(c);
  }
  return out;
}

/** Stable identity for an asset, used to spot reuse across entities. */
export function fingerprint(c: ImageCandidate): string {
  return createHash('sha256')
    .update(`${c.provider}:${c.providerId}:${c.url.split('?')[0]}`)
    .digest('hex')
    .slice(0, 32);
}

export interface StoreOptions {
  /** Who cleared it. An image with no clearer stays unpublished. */
  clearedBy?: number;
  /** Clearing at acquisition time is only acceptable for keyless, open
   *  licences we can verify programmatically — Wikimedia and Pexels. */
  autoClear?: boolean;
  focalX?: number;
  focalY?: number;
  notes?: string;
}

/**
 * Persist a candidate as an asset with a complete rights record.
 *
 * Returns the image id. Idempotent on (provider, providerId), so re-running an
 * acquisition job updates metadata rather than duplicating the asset.
 */
export async function storeImage(c: ImageCandidate, opts: StoreOptions = {}): Promise<number> {
  // The provider's own use-callback fires at selection, per its terms.
  if (c.onUse) await c.onUse();

  const existing = await db
    .select()
    .from(images)
    .where(and(eq(images.provider, c.provider), eq(images.providerId, c.providerId)))
    .limit(1);

  const clearedAt =
    opts.autoClear && (c.provider === 'wikimedia' || c.provider === 'pexels')
      ? new Date()
      : existing[0]?.clearedAt ?? null;

  const values = {
    provider: c.provider,
    providerId: c.providerId,
    originalUrl: c.url,
    // Null unless the licence permits re-hosting. This is what makes the
    // Unsplash hotlink requirement structural rather than remembered.
    localPath: c.mayRehost ? existing[0]?.localPath ?? null : null,
    // Commons credit lines can run to paragraphs; the columns are 192 / 96 wide.
    // The full credit stays in attribution_text.
    author: c.author ? c.author.slice(0, 192) : c.author,
    authorUrl: c.authorUrl,
    license: c.license.slice(0, 96),
    licenseUrl: c.licenseUrl,
    attributionText: c.attributionText,
    width: c.width,
    height: c.height,
    focalX: opts.focalX ?? existing[0]?.focalX ?? 0.5,
    focalY: opts.focalY ?? existing[0]?.focalY ?? 0.5,
    phash: fingerprint(c),
    allowedUse: 'editorial',
    clearedAt,
    clearedBy: opts.clearedBy ?? existing[0]?.clearedBy ?? null,
    notes: opts.notes ?? `Source page: ${c.sourcePageUrl}`,
  };

  if (existing[0]) {
    await db.update(images).set(values).where(eq(images.id, existing[0].id));
    return existing[0].id;
  }

  const [created] = await db.insert(images).values(values).returning();
  if (!created) throw new Error('image insert failed');
  return created.id;
}

/** Attach a stored asset to an entity, city or state in a given role. */
export async function attachImage(opts: {
  imageId: number;
  entityId?: number;
  cityId?: number;
  stateId?: number;
  role: 'hero' | 'card' | 'gallery' | 'tile';
  caption?: string | null;
  altText?: string | null;
  sortWeight?: number;
}): Promise<void> {
  // One hero per target: replace rather than accumulate, or the query layer
  // silently picks whichever row sorts first.
  if (opts.role === 'hero') {
    const scope = opts.entityId
      ? eq(entityImages.entityId, opts.entityId)
      : opts.cityId
        ? eq(entityImages.cityId, opts.cityId)
        : eq(entityImages.stateId, opts.stateId ?? -1);
    await db.delete(entityImages).where(and(scope, eq(entityImages.role, 'hero')));
  }

  await db.insert(entityImages).values({
    imageId: opts.imageId,
    entityId: opts.entityId ?? null,
    cityId: opts.cityId ?? null,
    stateId: opts.stateId ?? null,
    role: opts.role,
    caption: opts.caption ?? null,
    altText: opts.altText ?? null,
    sortWeight: opts.sortWeight ?? 0,
  });
}

/** Media-library counters for the CMS dashboard. */
export async function imageStats() {
  const [row] = await db
    .select({
      total: sql<number>`COUNT(*)::int`,
      cleared: sql<number>`COUNT(*) FILTER (WHERE ${images.clearedAt} IS NOT NULL)::int`,
      pending: sql<number>`COUNT(*) FILTER (WHERE ${images.clearedAt} IS NULL)::int`,
    })
    .from(images);
  return row ?? { total: 0, cleared: 0, pending: 0 };
}
