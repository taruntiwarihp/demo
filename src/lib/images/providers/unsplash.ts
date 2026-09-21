import type { ImageCandidate, Provider, SearchOptions } from '@/lib/images/types';
import { ProviderError } from '@/lib/images/types';
import { env } from '@/lib/env';

/**
 * Unsplash.
 *
 * Two API requirements that are easy to breach by accident, both handled here:
 *
 *  1. **Serve the hotlinked URL they return.** Do not download and re-host.
 *     `mayRehost` is false, and the query layer honours it by keeping
 *     `localPath` null so the page renders `originalUrl`.
 *
 *  2. **Fire the download endpoint when an image is actually used.** Not when
 *     it appears in search results — when it is selected. `onUse` does this and
 *     the acquisition layer calls it at the moment of selection, not before.
 *
 * Breaking either is grounds for having the application key revoked, which is
 * why they are encoded in the adapter rather than left to a caller to remember.
 */

const API = 'https://api.unsplash.com/search/photos';

interface UnsplashPhoto {
  id: string;
  width: number;
  height: number;
  description: string | null;
  alt_description: string | null;
  urls: { raw: string; full: string; regular: string };
  links: { html: string; download_location: string };
  user: { name: string; username: string; links: { html: string } };
}

export const unsplash: Provider = {
  name: 'unsplash',

  isConfigured: () => Boolean(env.UNSPLASH_ACCESS_KEY),

  async search({ query, limit = 10, orientation = 'landscape', minWidth = 1600 }: SearchOptions) {
    const key = env.UNSPLASH_ACCESS_KEY;
    if (!key) return [];

    const params = new URLSearchParams({
      query,
      per_page: String(Math.min(limit * 2, 30)),
      orientation,
      content_filter: 'high',
    });

    let json: { results?: UnsplashPhoto[] };
    try {
      const res = await fetch(`${API}?${params}`, {
        headers: {
          Authorization: `Client-ID ${key}`,
          'Accept-Version': 'v1',
        },
      });
      if (res.status === 403) throw new ProviderError('unsplash', 'rate limited or key rejected', 403);
      if (!res.ok) throw new ProviderError('unsplash', `HTTP ${res.status}`, res.status);
      json = await res.json();
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError('unsplash', (err as Error).message);
    }

    return (json.results ?? [])
      .filter((p) => p.width >= minWidth)
      .slice(0, limit)
      .map<ImageCandidate>((p) => ({
        provider: 'unsplash',
        providerId: p.id,
        // Their sizing parameters, on their CDN — this is the hotlink the
        // terms require us to serve.
        url: `${p.urls.raw}&w=2400&q=80&fm=jpg&fit=max`,
        sourcePageUrl: p.links.html,
        width: p.width,
        height: p.height,
        author: p.user.name,
        authorUrl: `${p.user.links.html}?utm_source=wandergrid&utm_medium=referral`,
        license: 'Unsplash licence',
        licenseUrl: 'https://unsplash.com/license',
        attributionText: `Photo by ${p.user.name} on Unsplash`,
        mayRehost: false,
        title: p.description ?? p.alt_description,
        description: p.alt_description,

        onUse: async () => {
          // Required by the API terms on selection/download. Failure here must
          // not block the editorial action, but it must be visible in a log.
          try {
            await fetch(p.links.download_location, {
              headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' },
            });
          } catch (err) {
            console.warn('[unsplash] download trigger failed', (err as Error).message);
          }
        },
      }));
  },
};
