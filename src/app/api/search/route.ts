import { NextResponse } from 'next/server';
import { resolveQuery } from '@/lib/search';

/**
 * Full resolution. The client calls this on Enter and follows `destination`.
 *
 * Resolution is server-side on purpose: the gazetteer, the trigram index and
 * the query_route table all live here, and the destination must be identical
 * whether a human pressed Enter or a crawler followed the search form.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get('q')?.slice(0, 200) ?? '';
  const result = await resolveQuery(q);

  return NextResponse.json(result, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
