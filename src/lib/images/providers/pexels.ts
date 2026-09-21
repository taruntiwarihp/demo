import type { ImageCandidate, Provider, SearchOptions } from '@/lib/images/types';
import { ProviderError } from '@/lib/images/types';
import { env } from '@/lib/env';

/**
 * Pexels.
 *
 * Free for commercial use, no attribution legally required — but the API terms
 * ask for a prominent Pexels link and for photographers to be credited where
 * possible, so we store both anyway. Costs nothing and keeps us on the right
 * side of a term that is easy to forget.
 *
 * Free-tier limits are 200 requests/hour and 20,000/month, which is generous
 * for a build-time acquisition job and tight for anything per-request. This is
 * only ever called from the CMS or a script, never from a page render.
 */

const API = 'https://api.pexels.com/v1/search';

interface PexelsPhoto {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url: string;
  alt: string | null;
  src: { original: string; large2x: string; large: string };
}

export const pexels: Provider = {
  name: 'pexels',

  isConfigured: () => Boolean(env.PEXELS_API_KEY),

  async search({ query, limit = 10, orientation = 'landscape', minWidth = 1600 }: SearchOptions) {
    if (!env.PEXELS_API_KEY) return [];

    const params = new URLSearchParams({
      query,
      per_page: String(Math.min(limit * 2, 40)),
      orientation,
      size: 'large',
    });

    let json: { photos?: PexelsPhoto[] };
    try {
      const res = await fetch(`${API}?${params}`, {
        headers: { Authorization: env.PEXELS_API_KEY },
      });
      if (res.status === 429) throw new ProviderError('pexels', 'rate limited', 429);
      if (!res.ok) throw new ProviderError('pexels', `HTTP ${res.status}`, res.status);
      json = await res.json();
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError('pexels', (err as Error).message);
    }

    return (json.photos ?? [])
      .filter((p) => p.width >= minWidth)
      .slice(0, limit)
      .map<ImageCandidate>((p) => ({
        provider: 'pexels',
        providerId: String(p.id),
        // large2x is ~1880px and is the right trade for a hero; `original`
        // can be 6000px and is wasted bandwidth we would only downscale.
        url: p.src.large2x,
        sourcePageUrl: p.url,
        width: p.width,
        height: p.height,
        author: p.photographer,
        authorUrl: p.photographer_url,
        license: 'Pexels licence',
        licenseUrl: 'https://www.pexels.com/license/',
        attributionText: `Photo by ${p.photographer} on Pexels`,
        mayRehost: true,
        title: p.alt,
        description: p.alt,
      }));
  },
};
