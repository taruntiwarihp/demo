import type { ImageCandidate, Provider, SearchOptions } from '@/lib/images/types';
import { ProviderError } from '@/lib/images/types';
import { env } from '@/lib/env';

/**
 * Openverse.
 *
 * A discovery layer across many open repositories rather than a library of its
 * own. Openverse itself says the licence on each work should be verified at the
 * source — so results here are marked `mayRehost: false` and are expected to
 * pass through an editor who opens `sourcePageUrl` before clearing them.
 *
 * That is why it is last in the provider order: it finds things the others
 * miss, at the cost of a manual check.
 */

const API = 'https://api.openverse.org/v1/images/';

const ACCEPTED = ['cc0', 'pdm', 'by', 'by-sa'];

interface OpenverseResult {
  id: string;
  title: string | null;
  url: string;
  foreign_landing_url: string;
  creator: string | null;
  creator_url: string | null;
  license: string;
  license_version: string | null;
  license_url: string | null;
  width: number | null;
  height: number | null;
  attribution: string | null;
}

export const openverse: Provider = {
  name: 'openverse',

  isConfigured: () => true, // anonymous access is allowed, at a lower rate limit

  async search({ query, limit = 10, minWidth = 1600 }: SearchOptions) {
    const params = new URLSearchParams({
      q: query,
      license_type: 'commercial,modification',
      page_size: String(Math.min(limit * 2, 40)),
      mature: 'false',
    });

    let json: { results?: OpenverseResult[] };
    try {
      const res = await fetch(`${API}?${params}`, {
        headers: { 'User-Agent': env.WIKIMEDIA_USER_AGENT, Accept: 'application/json' },
      });
      if (res.status === 429) throw new ProviderError('openverse', 'rate limited', 429);
      if (!res.ok) throw new ProviderError('openverse', `HTTP ${res.status}`, res.status);
      json = await res.json();
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError('openverse', (err as Error).message);
    }

    return (json.results ?? [])
      .filter((r) => ACCEPTED.includes(r.license.toLowerCase()))
      .filter((r) => (r.width ?? 0) >= minWidth)
      .slice(0, limit)
      .map<ImageCandidate>((r) => {
        const license = [r.license.toUpperCase(), r.license_version].filter(Boolean).join(' ');
        return {
          provider: 'openverse',
          providerId: r.id,
          url: r.url,
          sourcePageUrl: r.foreign_landing_url,
          width: r.width,
          height: r.height,
          author: r.creator,
          authorUrl: r.creator_url,
          license,
          licenseUrl: r.license_url,
          attributionText: r.attribution ?? `${r.creator ?? 'Unknown'} · ${license} · via Openverse`,
          // Verify at the source before this becomes true.
          mayRehost: false,
          title: r.title,
          description: r.title,
        };
      });
  },
};
