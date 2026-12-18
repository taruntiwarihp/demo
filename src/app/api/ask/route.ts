import { NextResponse, type NextRequest } from 'next/server';
import { clientIp, isSmoke } from '@/lib/client-ip';
import { ASK_LIMIT, limiter } from '@/lib/rate-limit';
import { parseCtx, runAsk } from '@/lib/ask/server';

/**
 * Ask FactTrail as JSON, for the contextual panel on city and entity pages.
 * Rule-based and database-only (no model call). Rate-limited per IP; smoke
 * requests (cookie ft_smoke=1) are answered but not logged.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 300);
  const headers = { 'Cache-Control': 'no-store' };
  if (!q) return NextResponse.json({ error: 'q is required' }, { status: 400, headers });
  if (!limiter('ask', ASK_LIMIT)(clientIp(req.headers))) {
    return NextResponse.json({ error: 'Too many questions. Try again in a minute.' }, { status: 429, headers: { ...headers, 'Retry-After': '60' } });
  }
  const answer = await runAsk(q, { ctx: parseCtx(req.nextUrl.searchParams.get('ctx')), source: 'panel', smoke: isSmoke(req.headers) });
  return NextResponse.json({ answer }, { headers });
}
