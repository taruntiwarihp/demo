import { NextResponse } from 'next/server';
import { resolveQuery, suggest } from '@/lib/search';

/**
 * Autocomplete. Budget: p95 under 50 ms.
 *
 * It returns the resolver telemetry alongside the suggestions so the hero can
 * render the stage strip without a second round trip — one request per
 * keystroke, not two.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get('q')?.slice(0, 120) ?? '';

  if (q.trim().length < 2) {
    return NextResponse.json({ places: [], categories: [], entities: [], telemetry: null });
  }

  const [data, resolved] = await Promise.all([suggest(q), resolveQuery(q)]);

  return NextResponse.json(
    {
      ...data,
      telemetry: {
        stage: resolved.stage,
        stageLabel: resolved.stageLabel,
        latencyMs: resolved.latencyMs,
        intent: {
          place: resolved.intent.citySlug,
          category: resolved.intent.categorySlug,
          priceMax: resolved.intent.filters.priceMax ?? null,
        },
      },
    },
    {
      headers: {
        // Private: a suggestion list is cheap to regenerate and caching it at
        // the edge would serve one user's prefix to the next.
        'Cache-Control': 'private, max-age=10',
      },
    },
  );
}
