import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import { env, isProd } from '@/lib/env';

/**
 * One pool per process. Next's dev server re-evaluates modules on every edit,
 * so without the global stash you accumulate a pool per hot reload and exhaust
 * Postgres connections after about twenty saves.
 */
const globalForDb = globalThis as unknown as { __wgPool?: Pool };

function createPool(): Pool {
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    // A content site is read-heavy and bursty. Keep the ceiling well under
    // Postgres max_connections so a traffic spike queues in the app rather
    // than failing to connect.
    max: isProd ? 20 : 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    // Statements that run this long are bugs, not slow queries.
    statement_timeout: 15_000,
  });

  pool.on('error', (err) => {
    console.error('[db] idle client error', err);
  });

  return pool;
}

export const pool = globalForDb.__wgPool ?? createPool();
if (!isProd) globalForDb.__wgPool = pool;

export const db = drizzle(pool, { schema });

export type Database = typeof db;
export { schema };
