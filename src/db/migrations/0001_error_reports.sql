CREATE TABLE "error_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_id" integer,
	"page_path" varchar(512) NOT NULL,
	"message" text NOT NULL,
	"contact" varchar(200),
	"status" varchar(16) DEFAULT 'new' NOT NULL,
	"ip_hash" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "error_reports" ADD CONSTRAINT "error_reports_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "error_reports_status_idx" ON "error_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "error_reports_ip_idx" ON "error_reports" USING btree ("ip_hash","created_at");