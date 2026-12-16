import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

/**
 * Browser error intake (2.0 roadmap §17). ClientErrorReporter beacons uncaught
 * errors and unhandled promise rejections here; each lands as one JSON line in
 * the app log:   docker logs wandergrid-app 2>&1 | grep '\[client-error\]'
 *
 * Several of this site's worst bugs returned HTTP 200 and failed only in the
 * browser (CLAUDE.md hard rules 1-3). This is how those become visible.
 *
 * Abuse limits: 4 KB body, 20 reports per IP per minute, 600 per minute total.
 * Over the limit the report is dropped silently (still 204).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Report = z.object({
  message: z.string().max(500),
  source: z.string().max(300).optional(),
  line: z.number().int().nonnegative().optional(),
  col: z.number().int().nonnegative().optional(),
  stack: z.string().max(2000).optional(),
  path: z.string().max(300),
  kind: z.enum(['error', 'rejection']),
});

const WINDOW_MS = 60_000;
const PER_IP = 20;
const GLOBAL = 600;
let windowStart = Date.now();
let globalCount = 0;
const perIp = new Map<string, number>();

function allow(ip: string): boolean {
  const now = Date.now();
  if (now - windowStart > WINDOW_MS) {
    windowStart = now;
    globalCount = 0;
    perIp.clear();
  }
  const n = (perIp.get(ip) ?? 0) + 1;
  perIp.set(ip, n);
  globalCount += 1;
  return n <= PER_IP && globalCount <= GLOBAL;
}

const noContent = () => new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 4096) return noContent();

  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!allow(ip)) return noContent();

  let parsed: z.infer<typeof Report>;
  try {
    parsed = Report.parse(JSON.parse(raw));
  } catch {
    return noContent();
  }

  console.error(
    '[client-error]',
    JSON.stringify({
      at: new Date().toISOString(),
      ua: req.headers.get('user-agent')?.slice(0, 200),
      ...parsed,
    }),
  );
  return noContent();
}
