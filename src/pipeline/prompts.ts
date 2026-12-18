/**
 * Prompt loading. The prompt files are versioned in the repo; the version
 * recorded on every call and page version is "<file version>+<hash of the
 * file and the style guide / rubric it includes>", so an edit to
 * docs/STYLE.md is visible in the data even if nobody bumps the number.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashOf } from './text.ts';

export type Purpose = 'extract' | 'write' | 'judge' | 'car_extract';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

export interface LoadedPrompt { purpose: Purpose; version: string; system: string }

export function loadPrompt(purpose: Purpose): LoadedPrompt {
  const raw = readFileSync(join(HERE, 'prompts', `${purpose}.md`), 'utf8');
  const head = raw.match(/<!--\s*prompt:\s*([\w.-]+)\s*-->/);
  if (!head) throw new Error(`prompts/${purpose}.md has no version line`);
  let system = raw.replace(head[0], '').trim();
  if (system.includes('{{STYLE}}')) system = system.replace('{{STYLE}}', readDoc('STYLE.md'));
  if (system.includes('{{RUBRIC}}')) system = system.replace('{{RUBRIC}}', readDoc('RUBRIC.md'));
  return { purpose, version: `${head[1]}+${hashOf(system).slice(0, 8)}`, system };
}

function readDoc(name: string): string {
  // Only the rules matter to the model; the file's own preamble is for people.
  const text = readFileSync(join(ROOT, 'docs', name), 'utf8');
  const cut = text.indexOf('\n## ');
  return (cut >= 0 ? text.slice(cut + 1) : text).trim();
}

/** The model the CLI is asked for. Owner decision (roadmap §23): Sonnet on the CLI. */
export const MODEL = process.env.PIPELINE_MODEL || 'sonnet';
