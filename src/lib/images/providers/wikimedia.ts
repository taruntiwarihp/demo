import type { ImageCandidate, Provider, SearchOptions } from '@/lib/images/types';
import { ProviderError } from '@/lib/images/types';
import { env } from '@/lib/env';

/**
 * Wikimedia Commons.
 *
 * Needs no key, and is the strongest source we have for monuments, forts and
 * heritage — exactly the subjects the stock libraries are weakest on.
 *
 * The one rule that matters: **licence is per file**. Commons holds CC0, CC-BY,
 * CC-BY-SA and non-free fair-use files side by side, and the file next to a CC0
 * one tells you nothing about it. So this adapter reads `extmetadata` for every
 * single result and drops anything whose licence it cannot positively identify
 * as freely reusable. A missing licence is treated as unusable, never as
 * probably fine.
 */

const API = 'https://commons.wikimedia.org/w/api.php';

/** Licences we accept. Anything not on this list is discarded. */
const ACCEPTED = [
  'cc0', 'publicdomain', 'public domain',
  'cc-by-1.0', 'cc-by-2.0', 'cc-by-2.5', 'cc-by-3.0', 'cc-by-4.0',
  'cc-by-sa-1.0', 'cc-by-sa-2.0', 'cc-by-sa-2.5', 'cc-by-sa-3.0', 'cc-by-sa-4.0',
];

interface ExtMeta {
  value: string;
}

interface CommonsPage {
  pageid: number;
  title: string;
  imageinfo?: {
    url: string;
    /** Server-side resize at `iiurlwidth`. Always prefer this over `url`. */
    thumburl?: string;
    thumbwidth?: number;
    thumbheight?: number;
    descriptionurl: string;
    width: number;
    height: number;
    mime: string;
    extmetadata?: {
      LicenseShortName?: ExtMeta;
      License?: ExtMeta;
      LicenseUrl?: ExtMeta;
      Artist?: ExtMeta;
      Credit?: ExtMeta;
      Attribution?: ExtMeta;
      ImageDescription?: ExtMeta;
      ObjectName?: ExtMeta;
    };
  }[];
}

function stripHtml(html: string | undefined): string | null {
  if (!html) return null;
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * GET with exponential backoff on 429 and 5xx.
 *
 * Honours `Retry-After` when Commons sends one, otherwise backs off
 * 1s / 3s / 7s. Four attempts total — beyond that the run is going too fast
 * and should be slowed at the caller instead.
 */
async function fetchWithRetry(
  url: string,
  attempts = 4,
): Promise<{ query?: { pages?: Record<string, CommonsPage> } }> {
  let lastError = '';

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': env.WIKIMEDIA_USER_AGENT, Accept: 'application/json' },
      });

      if (res.ok) return await res.json();

      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable) throw new ProviderError('wikimedia', `HTTP ${res.status}`, res.status);

      lastError = `HTTP ${res.status}`;
      const header = Number(res.headers.get('retry-after'));
      const waitMs = Number.isFinite(header) && header > 0
        ? header * 1000
        : [1000, 3000, 7000][attempt] ?? 7000;

      if (attempt < attempts - 1) await sleep(waitMs);
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      lastError = (err as Error).message;
      if (attempt < attempts - 1) await sleep([1000, 3000, 7000][attempt] ?? 7000);
    }
  }

  throw new ProviderError('wikimedia', `${lastError} after ${attempts} attempts`);
}

function isAcceptable(license: string | null): boolean {
  if (!license) return false;
  const l = license.toLowerCase().replace(/\s+/g, '-');
  return ACCEPTED.some((a) => l.includes(a.replace(/\s+/g, '-')));
}

export const wikimedia: Provider = {
  name: 'wikimedia',

  // No credential needed. Wikimedia does ask for a descriptive User-Agent
  // with a contact address, and will rate-limit an anonymous one.
  isConfigured: () => true,

  async search({ query, limit = 10, minWidth = 1600 }: SearchOptions): Promise<ImageCandidate[]> {
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      generator: 'search',
      gsrsearch: `filetype:bitmap ${query}`,
      gsrnamespace: '6', // File:
      gsrlimit: String(Math.min(limit * 3, 50)), // over-fetch: most get filtered
      prop: 'imageinfo',
      iiprop: 'url|size|mime|extmetadata',
      iiurlwidth: '1920', // Commons only serves a fixed ladder of widths; 1920 is on it.
      origin: '*',
    });

    // Commons rate-limits anonymous bursts with a 429. Retrying matters more
    // here than anywhere else: this is the highest-priority provider AND the
    // only one whose licences auto-clear, so a silent 429 does not just lose a
    // result — it hands the slot to a lower-priority provider whose assets sit
    // unpublished waiting for an editor. That is how a bulk run produced a
    // site full of placeholders.
    const json = await fetchWithRetry(`${API}?${params}`);

    const pages = Object.values(json.query?.pages ?? {});
    const out: ImageCandidate[] = [];

    for (const page of pages) {
      const c = toCandidate(page, minWidth);
      if (!c) continue;
      out.push(c);
      if (out.length >= limit) break;
    }

    return out;
  },
};

/**
 * One named Commons file — a Wikidata item's own image (P18) — through the
 * same licence gate as search results. Null when the file is missing, too
 * small, or its licence cannot be positively identified as free.
 */
export async function wikimediaFile(fileName: string, minWidth = 1600): Promise<ImageCandidate | null> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    titles: `File:${fileName.replace(/^File:/i, '')}`,
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: '1920',
    origin: '*',
  });
  const json = await fetchWithRetry(`${API}?${params}`);
  const page = Object.values(json.query?.pages ?? {})[0];
  return page ? toCandidate(page, minWidth) : null;
}

function toCandidate(page: CommonsPage, minWidth: number): ImageCandidate | null {
  const info = page.imageinfo?.[0];
  if (!info) return null;
  if (!info.mime.startsWith('image/')) return null;
  if (info.mime === 'image/svg+xml') return null;
  if (info.width < minWidth) return null;

  const meta = info.extmetadata ?? {};
  const license = stripHtml(meta.LicenseShortName?.value) ?? stripHtml(meta.License?.value);

  // The gate. Unidentifiable licence means unusable, full stop.
  if (!isAcceptable(license)) return null;

  const author = stripHtml(meta.Artist?.value) ?? stripHtml(meta.Credit?.value);
  const title = page.title.replace(/^File:/, '').replace(/\.(jpg|jpeg|png|webp)$/i, '');

  return {
    provider: 'wikimedia',
    providerId: String(page.pageid),
    // Commons originals are routinely 5,000px and 15MB. `thumburl` is
    // their CDN resize at the width we asked for — taking `url` instead
    // means every page pulls a print-resolution master through the image
    // optimiser on first request.
    url: info.thumburl ?? info.url,
    sourcePageUrl: info.descriptionurl,
    width: info.thumbwidth ?? info.width,
    height: info.thumbheight ?? info.height,
    author,
    authorUrl: info.descriptionurl,
    license: license ?? 'Unknown',
    licenseUrl: stripHtml(meta.LicenseUrl?.value),
    attributionText: [author ?? 'Unknown author', license, 'via Wikimedia Commons']
      .filter(Boolean)
      .join(' · '),
    // CC and public-domain files may be re-hosted provided attribution
    // travels with them, which it does — see the images table.
    mayRehost: true,
    title: stripHtml(meta.ObjectName?.value) ?? title,
    description: stripHtml(meta.ImageDescription?.value),
  };
}
