import { getPublishedCorpus } from '@/lib/queries';
import { buildLlmsTxt } from '@/lib/llms';
import { env } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET() {
  const body = buildLlmsTxt(await getPublishedCorpus(), env.NEXT_PUBLIC_SITE_URL);
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
