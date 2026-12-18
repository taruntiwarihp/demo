import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { getPublishedCorpus } from '@/lib/queries';

/**
 * Writes the published corpus (Phase 5) to a JSON fixture for the unit tests:
 *   npx tsx --conditions=react-server scripts/dump-corpus.ts tests/unit/fixtures/corpus.json
 * Read-only. Published rows and live facts only, exactly what Ask, Compare,
 * Plan and the MCP server see.
 */
async function main() {
  const out = process.argv[2] ?? 'tests/unit/fixtures/corpus.json';
  const corpus = await getPublishedCorpus();
  writeFileSync(out, JSON.stringify(corpus, null, 1));
  console.log(`[dump-corpus] ${corpus.cities.length} cities, ${corpus.entities.length} entities -> ${out}`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
