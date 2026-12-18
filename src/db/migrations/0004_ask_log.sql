CREATE TABLE "ask_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"question" varchar(300) NOT NULL,
	"q_norm" varchar(300) NOT NULL,
	"kind" varchar(24) NOT NULL,
	"intent" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"fact_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"coverage" boolean DEFAULT false NOT NULL,
	"latency_ms" integer,
	"source" varchar(12) DEFAULT 'page' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ask_log_created_idx" ON "ask_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ask_log_kind_idx" ON "ask_log" USING btree ("kind","created_at");