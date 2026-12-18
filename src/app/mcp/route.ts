import { NextResponse, type NextRequest } from 'next/server';
import { clientIp, isSmoke } from '@/lib/client-ip';
import { MCP_LIMIT, limiter } from '@/lib/rate-limit';
import { getPublishedCars, getPublishedCorpus } from '@/lib/queries';
import { handleRpc } from '@/lib/mcp';
import { logAsk } from '@/lib/ask/server';
import { env } from '@/lib/env';

/**
 * FactTrail MCP server, streamable HTTP (JSON responses, no SSE stream, no
 * session). Read-only tools over published data; no auth; rate-limited per IP.
 * GET answers 405, which tells MCP clients there is no server-initiated stream.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
  'Cache-Control': 'no-store',
};

const rpcErr = (code: number, message: string, status: number) =>
  NextResponse.json({ jsonrpc: '2.0', id: null, error: { code, message } }, { status, headers: CORS });

export async function POST(req: NextRequest) {
  if (!limiter('mcp', MCP_LIMIT)(clientIp(req.headers))) {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Rate limit: try again in a minute.' } }, { status: 429, headers: { ...CORS, 'Retry-After': '60' } });
  }
  const raw = await req.text();
  if (raw.length > 64_000) return rpcErr(-32600, 'Request too large', 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return rpcErr(-32700, 'Parse error', 400);
  }
  const smoke = isSmoke(req.headers);
  const deps = {
    corpus: getPublishedCorpus,
    cars: getPublishedCars,
    base: env.NEXT_PUBLIC_SITE_URL,
    onToolCall: (name: string, args: Record<string, unknown>, result: Record<string, unknown>, ms: number) => {
      if (smoke) return;
      logAsk({
        question: `${name} ${JSON.stringify(args)}`.slice(0, 300), kind: `mcp_${name}`, intent: { tool: name, args, urls: result.urls },
        factIds: [], coverage: false, latencyMs: ms, source: 'mcp',
      });
    },
  };
  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > 20) return rpcErr(-32600, 'Invalid Request', 400);
    const out = (await Promise.all(body.map((m) => handleRpc(m, deps)))).filter((x) => x !== null);
    return out.length ? NextResponse.json(out, { headers: CORS }) : new NextResponse(null, { status: 202, headers: CORS });
  }
  const res = await handleRpc(body, deps);
  return res ? NextResponse.json(res, { headers: CORS }) : new NextResponse(null, { status: 202, headers: CORS });
}

export async function GET() {
  return NextResponse.json(
    { name: 'FactTrail MCP server', transport: 'streamable-http', endpoint: '/mcp', note: 'POST JSON-RPC 2.0 messages here. Read-only tools: find_place, place_facts, best_time_to_visit, compare, nearby, car_specs.' },
    { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } },
  );
}

export async function DELETE() {
  return new NextResponse(null, { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}
