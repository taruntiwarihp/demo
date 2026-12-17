CREATE TYPE "public"."job_status" AS ENUM('queued', 'running', 'waiting_llm', 'done', 'failed', 'dead');--> statement-breakpoint
CREATE TABLE "content_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"target_type" varchar(24) DEFAULT 'entity' NOT NULL,
	"target_id" integer NOT NULL,
	"stage" varchar(16) NOT NULL,
	"status" "job_status" DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"idempotency_key" varchar(160) NOT NULL,
	"input_hash" varchar(64) NOT NULL,
	"run_id" integer,
	"request_id" varchar(64),
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_scores" (
	"id" serial PRIMARY KEY NOT NULL,
	"page_version_id" integer NOT NULL,
	"gate" varchar(4) NOT NULL,
	"passed" boolean NOT NULL,
	"critical" boolean NOT NULL,
	"score" double precision,
	"reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fact_candidates" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_id" integer NOT NULL,
	"raw_document_id" integer,
	"type" varchar(32) NOT NULL,
	"key" varchar(64) NOT NULL,
	"value" text NOT NULL,
	"value_norm" text NOT NULL,
	"quote" text NOT NULL,
	"tier" smallint NOT NULL,
	"status" varchar(16) DEFAULT 'extracted' NOT NULL,
	"confidence" varchar(8),
	"corroboration_count" integer DEFAULT 0 NOT NULL,
	"reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extracted_by" varchar(48) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fact_conflicts" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_id" integer NOT NULL,
	"key" varchar(64) NOT NULL,
	"claims" jsonb NOT NULL,
	"status" varchar(12) DEFAULT 'open' NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"resolved_by" integer,
	"resolved_at" timestamp with time zone,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "llm_calls" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" integer,
	"request_id" varchar(64) NOT NULL,
	"purpose" varchar(16) NOT NULL,
	"item_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model" varchar(64) NOT NULL,
	"prompt_version" varchar(32) NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"duration_ms" integer NOT NULL,
	"exit_status" integer NOT NULL,
	"output_bytes" integer NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"cache_tokens" integer,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "page_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_id" integer NOT NULL,
	"status" varchar(16) DEFAULT 'draft' NOT NULL,
	"answer" text,
	"blocks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"faqs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fact_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model" varchar(64) NOT NULL,
	"prompt_version" varchar(32) NOT NULL,
	"rewrite_no" smallint DEFAULT 0 NOT NULL,
	"parent_id" integer,
	"judge" jsonb,
	"outcome" text,
	"input_hash" varchar(64) NOT NULL,
	"reviewed_by" integer,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pipeline_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" varchar(16) DEFAULT 'running' NOT NULL,
	"max_calls" integer NOT NULL,
	"max_items" integer NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "raw_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_id" integer,
	"source_id" integer,
	"kind" varchar(24) NOT NULL,
	"url" text NOT NULL,
	"title" varchar(256),
	"licence" varchar(96) NOT NULL,
	"tier" smallint NOT NULL,
	"research_only" boolean DEFAULT false NOT NULL,
	"text" text NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"retrieved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fact_sources" ADD COLUMN "quote" text;--> statement-breakpoint
ALTER TABLE "fact_sources" ADD COLUMN "retrieved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "corroboration_count" integer;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "tier" smallint DEFAULT 6 NOT NULL;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "status" varchar(12) DEFAULT 'ok' NOT NULL;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "last_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "content_scores" ADD CONSTRAINT "content_scores_page_version_id_page_versions_id_fk" FOREIGN KEY ("page_version_id") REFERENCES "public"."page_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_candidates" ADD CONSTRAINT "fact_candidates_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_candidates" ADD CONSTRAINT "fact_candidates_raw_document_id_raw_documents_id_fk" FOREIGN KEY ("raw_document_id") REFERENCES "public"."raw_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_conflicts" ADD CONSTRAINT "fact_conflicts_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_conflicts" ADD CONSTRAINT "fact_conflicts_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_versions" ADD CONSTRAINT "page_versions_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_versions" ADD CONSTRAINT "page_versions_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raw_documents" ADD CONSTRAINT "raw_documents_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raw_documents" ADD CONSTRAINT "raw_documents_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "content_jobs_idem_uq" ON "content_jobs" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "content_jobs_due_idx" ON "content_jobs" USING btree ("status","next_run_at");--> statement-breakpoint
CREATE INDEX "content_jobs_target_idx" ON "content_jobs" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE UNIQUE INDEX "content_scores_version_gate_uq" ON "content_scores" USING btree ("page_version_id","gate");--> statement-breakpoint
CREATE UNIQUE INDEX "fact_candidates_uq" ON "fact_candidates" USING btree ("entity_id","key","value_norm","raw_document_id");--> statement-breakpoint
CREATE INDEX "fact_candidates_entity_idx" ON "fact_candidates" USING btree ("entity_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "fact_conflicts_fp_uq" ON "fact_conflicts" USING btree ("fingerprint");--> statement-breakpoint
CREATE INDEX "fact_conflicts_status_idx" ON "fact_conflicts" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "llm_calls_request_uq" ON "llm_calls" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "llm_calls_started_idx" ON "llm_calls" USING btree ("started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "page_versions_input_uq" ON "page_versions" USING btree ("entity_id","input_hash");--> statement-breakpoint
CREATE INDEX "page_versions_status_idx" ON "page_versions" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "raw_documents_entity_url_hash_uq" ON "raw_documents" USING btree ("entity_id","url","content_hash");--> statement-breakpoint
CREATE INDEX "raw_documents_entity_idx" ON "raw_documents" USING btree ("entity_id");--> statement-breakpoint
-- Roadmap §9.1 source tiers, backfilled from the existing source type.
-- Hand-entered facts keep their confidence: nothing here changes what renders.
UPDATE "sources" SET "tier" = CASE "type"
  WHEN 'government' THEN 1 WHEN 'asi' THEN 1 WHEN 'unesco' THEN 1
  WHEN 'tourism_board' THEN 2 WHEN 'official_site' THEN 2
  WHEN 'wikidata' THEN 4 WHEN 'openstreetmap' THEN 4
  WHEN 'press' THEN 5
  ELSE 6 END;
