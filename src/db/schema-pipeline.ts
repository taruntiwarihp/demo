import {
  pgTable, pgEnum, serial, integer, text, varchar, boolean, timestamp,
  doublePrecision, jsonb, index, uniqueIndex, smallint,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { entities, sources, users } from './schema';

/* ───────────────────────── verified content pipeline (roadmap Phase 3) ─────────────────────────
   Nothing in these tables reaches the public site by itself. The pipeline
   writes drafts (page_versions) and evidence (raw_documents, fact_candidates);
   only an editor's approval in /admin copies a version into content_blocks,
   faqs and facts. Kept in its own file so Phase 2's schema edits merge cleanly. */

export const jobStatus = pgEnum('job_status', [
  'queued', 'running', 'waiting_llm', 'done', 'failed', 'dead',
]);

/** One row per (target, stage, input). The idempotency key is
 *  `${targetType}:${targetId}:${stage}:${inputHash}`, so re-running a stage on
 *  the same input finds the existing row instead of adding one. */
export const contentJobs = pgTable('content_jobs', {
  id: serial('id').primaryKey(),
  targetType: varchar('target_type', { length: 24 }).notNull().default('entity'),
  targetId: integer('target_id').notNull(),
  /** collect | extract | verify | write | gate | judge | rewrite | queue */
  stage: varchar('stage', { length: 16 }).notNull(),
  status: jobStatus('status').notNull().default('queued'),
  attempts: integer('attempts').notNull().default(0),
  nextRunAt: timestamp('next_run_at', { withTimezone: true }).notNull().defaultNow(),
  lastError: text('last_error'),
  idempotencyKey: varchar('idempotency_key', { length: 160 }).notNull(),
  inputHash: varchar('input_hash', { length: 64 }).notNull(),
  runId: integer('run_id'),
  /** The pending model request id while status = waiting_llm. */
  requestId: varchar('request_id', { length: 64 }),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('content_jobs_idem_uq').on(t.idempotencyKey),
  index('content_jobs_due_idx').on(t.status, t.nextRunAt),
  index('content_jobs_target_idx').on(t.targetType, t.targetId),
]);

/** Fetched text. Wikipedia / Wikivoyage rows are research input only
 *  (`research_only`): the writer never sees them and gate G4 checks the
 *  page does not copy them. */
export const rawDocuments = pgTable('raw_documents', {
  id: serial('id').primaryKey(),
  entityId: integer('entity_id').references(() => entities.id, { onDelete: 'cascade' }),
  sourceId: integer('source_id').references(() => sources.id, { onDelete: 'set null' }),
  /** wikidata | wikipedia | wikivoyage | official */
  kind: varchar('kind', { length: 24 }).notNull(),
  url: text('url').notNull(),
  title: varchar('title', { length: 256 }),
  licence: varchar('licence', { length: 96 }).notNull(),
  tier: smallint('tier').notNull(),
  researchOnly: boolean('research_only').notNull().default(false),
  text: text('text').notNull(),
  contentHash: varchar('content_hash', { length: 64 }).notNull(),
  retrievedAt: timestamp('retrieved_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('raw_documents_entity_url_hash_uq').on(t.entityId, t.url, t.contentHash),
  index('raw_documents_entity_idx').on(t.entityId),
]);

/** A claim read out of a raw document (by code for Wikidata, by the model for
 *  prose), with the exact supporting quote. It renders nowhere until an
 *  editor approves a version that cites it. */
export const factCandidates = pgTable('fact_candidates', {
  id: serial('id').primaryKey(),
  entityId: integer('entity_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
  rawDocumentId: integer('raw_document_id').references(() => rawDocuments.id, { onDelete: 'cascade' }),
  /** A chip fact type (lib/facts.ts) or an evidence-only type: history,
   *  designation, location, feature, coordinates, website. */
  type: varchar('type', { length: 32 }).notNull(),
  key: varchar('key', { length: 64 }).notNull(),
  value: text('value').notNull(),
  valueNorm: text('value_norm').notNull(),
  quote: text('quote').notNull(),
  tier: smallint('tier').notNull(),
  /** extracted | verified | held | rejected | promoted */
  status: varchar('status', { length: 16 }).notNull().default('extracted'),
  confidence: varchar('confidence', { length: 8 }),
  corroborationCount: integer('corroboration_count').notNull().default(0),
  reasons: jsonb('reasons').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  extractedBy: varchar('extracted_by', { length: 48 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('fact_candidates_uq').on(t.entityId, t.key, t.valueNorm, t.rawDocumentId),
  index('fact_candidates_entity_idx').on(t.entityId, t.status),
]);

/** Every generated copy, kept forever: model, prompt version, gate results
 *  (content_scores) and who reviewed it. */
export const pageVersions = pgTable('page_versions', {
  id: serial('id').primaryKey(),
  entityId: integer('entity_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
  /** draft | gate_failed | editor_review | approved | rejected | superseded */
  status: varchar('status', { length: 16 }).notNull().default('draft'),
  answer: text('answer'),
  blocks: jsonb('blocks').$type<{ heading: string; bodyMd: string; citedFactIds: string[] }[]>()
    .notNull().default(sql`'[]'::jsonb`),
  faqs: jsonb('faqs').$type<{ question: string; answer: string; citedFactIds: string[] }[]>()
    .notNull().default(sql`'[]'::jsonb`),
  /** The fact list the writer was given: live facts as "f<id>", candidates as "c<id>". */
  factRefs: jsonb('fact_refs').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  model: varchar('model', { length: 64 }).notNull(),
  promptVersion: varchar('prompt_version', { length: 32 }).notNull(),
  /** 0 = first draft, 1-2 = rewrites. */
  rewriteNo: smallint('rewrite_no').notNull().default(0),
  parentId: integer('parent_id'),
  judge: jsonb('judge').$type<Record<string, unknown>>(),
  outcome: text('outcome'),
  inputHash: varchar('input_hash', { length: 64 }).notNull(),
  reviewedBy: integer('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  reviewNote: text('review_note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('page_versions_input_uq').on(t.entityId, t.inputHash),
  index('page_versions_status_idx').on(t.status, t.createdAt),
]);

/** One row per gate per version. */
export const contentScores = pgTable('content_scores', {
  id: serial('id').primaryKey(),
  pageVersionId: integer('page_version_id').notNull().references(() => pageVersions.id, { onDelete: 'cascade' }),
  gate: varchar('gate', { length: 4 }).notNull(),
  passed: boolean('passed').notNull(),
  critical: boolean('critical').notNull(),
  score: doublePrecision('score'),
  reasons: jsonb('reasons').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('content_scores_version_gate_uq').on(t.pageVersionId, t.gate)]);

/** Two sources disagree on one claim. The candidates are held; a person
 *  resolves it. A model never does. */
export const factConflicts = pgTable('fact_conflicts', {
  id: serial('id').primaryKey(),
  entityId: integer('entity_id').notNull().references(() => entities.id, { onDelete: 'cascade' }),
  key: varchar('key', { length: 64 }).notNull(),
  /** [{ ref: "f12" | "c40", value, sourceTitle, quote }] */
  claims: jsonb('claims').$type<{ ref: string; value: string; source: string; quote?: string }[]>().notNull(),
  /** open | resolved | dismissed */
  status: varchar('status', { length: 12 }).notNull().default('open'),
  fingerprint: varchar('fingerprint', { length: 64 }).notNull(),
  resolvedBy: integer('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('fact_conflicts_fp_uq').on(t.fingerprint),
  index('fact_conflicts_status_idx').on(t.status),
]);

/** A night run: its caps and how it ended. */
export const pipelineRuns = pgTable('pipeline_runs', {
  id: serial('id').primaryKey(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  /** running | done | stopped_cap | stopped_kill | stopped_usage | failed */
  status: varchar('status', { length: 16 }).notNull().default('running'),
  maxCalls: integer('max_calls').notNull(),
  maxItems: integer('max_items').notNull(),
  note: text('note'),
});

/** Every model call, logged by the host wrapper and copied here by the next
 *  runner step. Raw CLI calls are invisible to any usage report, so this
 *  table is the only count there is. */
export const llmCalls = pgTable('llm_calls', {
  id: serial('id').primaryKey(),
  runId: integer('run_id'),
  requestId: varchar('request_id', { length: 64 }).notNull(),
  purpose: varchar('purpose', { length: 16 }).notNull(),
  itemIds: jsonb('item_ids').$type<number[]>().notNull().default(sql`'[]'::jsonb`),
  model: varchar('model', { length: 64 }).notNull(),
  promptVersion: varchar('prompt_version', { length: 32 }).notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  durationMs: integer('duration_ms').notNull(),
  exitStatus: integer('exit_status').notNull(),
  outputBytes: integer('output_bytes').notNull(),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  cacheTokens: integer('cache_tokens'),
  error: text('error'),
}, (t) => [
  uniqueIndex('llm_calls_request_uq').on(t.requestId),
  index('llm_calls_started_idx').on(t.startedAt),
]);
