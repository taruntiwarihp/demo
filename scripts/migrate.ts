import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg'; // default import: works under both tsx and plain node (pg is CommonJS)
const { Pool } = pg;

/**
 * Applies every pending migration in src/db/migrations, in order, inside a
 * transaction. Safe to run on every deploy: drizzle records what it has
 * applied in __drizzle_migrations, so a re-run is a no-op.
 */
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');

  const pool = new Pool({ connectionString: url, max: 1 });
  const db = drizzle(pool);

  console.log(`[migrate] applying to ${url.replace(/:[^:@]+@/, ':***@')}`);
  await migrate(db, { migrationsFolder: './src/db/migrations' });
  console.log('[migrate] up to date');

  await pool.end();
}

main().catch((err) => {
  console.error('[migrate] failed:', err);
  process.exit(1);
});
