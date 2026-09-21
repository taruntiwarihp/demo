import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/db';

/**
 * Liveness + readiness in one.
 *
 * It touches the database on purpose. A health check that only proves the
 * Node process is alive will happily report green while every page 500s
 * because Postgres is unreachable — which is the outage you actually need to
 * be told about.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const started = Date.now();
  try {
    const result = await db.execute<{ n: number }>(sql`SELECT 1 AS n`);
    if (result.rows[0]?.n !== 1) throw new Error('unexpected result');

    return NextResponse.json(
      { status: 'ok', db: 'up', latencyMs: Date.now() - started },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    return NextResponse.json(
      { status: 'degraded', db: 'down', error: (err as Error).message },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
