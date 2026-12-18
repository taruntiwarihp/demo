import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Corpus } from '@/lib/ask/types';

/** The published corpus of 2026-12-18 (scripts/dump-corpus.ts), dates revived. */
export function loadCorpus(): Corpus {
  const raw = JSON.parse(readFileSync(fileURLToPath(new URL('../fixtures/corpus-2026-12-18.json', import.meta.url)), 'utf8'));
  for (const e of raw.entities) {
    e.lastVerifiedAt = e.lastVerifiedAt ? new Date(e.lastVerifiedAt) : null;
    for (const f of e.facts) {
      f.verifiedAt = new Date(f.verifiedAt);
      f.expiresAt = new Date(f.expiresAt);
    }
  }
  return raw as Corpus;
}

/** A fixed clock inside every fixture fact's window. */
export const NOW = new Date('2026-12-18T12:00:00Z');
