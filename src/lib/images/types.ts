/**
 * The provider contract.
 *
 * Every adapter returns the same shape, and that shape is rights-complete by
 * construction: there is no way to return a candidate without a licence and an
 * attribution string. That is deliberate — the compliance rule from the plan
 * ("every published image needs provider + creator + original URL + licence +
 * attribution") is enforced by the type system rather than by a checklist.
 */

export type ProviderName = 'pexels' | 'unsplash' | 'wikimedia' | 'openverse' | 'own' | 'commissioned' | 'paid_stock';

export interface ImageCandidate {
  provider: ProviderName;
  providerId: string;
  /** The URL we will actually render. */
  url: string;
  /** The page a human should visit to verify the licence. */
  sourcePageUrl: string;
  width: number | null;
  height: number | null;
  author: string | null;
  authorUrl: string | null;
  license: string;
  licenseUrl: string | null;
  /** Ready to print under the photo. Never assembled at render time. */
  attributionText: string;
  /** Set only when the licence permits re-hosting. */
  mayRehost: boolean;
  /**
   * Some providers require a callback when an image is actually used
   * (Unsplash). The adapter supplies it; the acquisition layer calls it.
   */
  onUse?: () => Promise<void>;
  title?: string | null;
  description?: string | null;
}

export interface SearchOptions {
  query: string;
  /** Portrait crops are useless for a 21:9 hero; adapters filter on this. */
  orientation?: 'landscape' | 'portrait' | 'square';
  minWidth?: number;
  limit?: number;
}

export interface Provider {
  name: ProviderName;
  /** False when the key is missing — the caller skips rather than throws. */
  isConfigured(): boolean;
  search(opts: SearchOptions): Promise<ImageCandidate[]>;
}

export class ProviderError extends Error {
  constructor(
    public provider: ProviderName,
    message: string,
    public status?: number,
  ) {
    super(`[${provider}] ${message}`);
    this.name = 'ProviderError';
  }
}
