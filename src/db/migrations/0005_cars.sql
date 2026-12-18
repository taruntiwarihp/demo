ALTER TYPE "public"."fact_type" ADD VALUE 'range_km';--> statement-breakpoint
ALTER TYPE "public"."fact_type" ADD VALUE 'battery_kwh';--> statement-breakpoint
ALTER TYPE "public"."fact_type" ADD VALUE 'charge_dc_kw';--> statement-breakpoint
ALTER TYPE "public"."fact_type" ADD VALUE 'charge_ac_kw';--> statement-breakpoint
ALTER TYPE "public"."fact_type" ADD VALUE 'power_kw';--> statement-breakpoint
ALTER TYPE "public"."fact_type" ADD VALUE 'torque_nm';--> statement-breakpoint
ALTER TYPE "public"."fact_type" ADD VALUE 'seats';--> statement-breakpoint
ALTER TYPE "public"."fact_type" ADD VALUE 'boot_l';--> statement-breakpoint
ALTER TYPE "public"."fact_type" ADD VALUE 'safety_rating';--> statement-breakpoint
ALTER TYPE "public"."fact_type" ADD VALUE 'warranty';--> statement-breakpoint
ALTER TYPE "public"."fact_type" ADD VALUE 'price_range';--> statement-breakpoint
CREATE TABLE "car_brands" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" varchar(64) NOT NULL,
	"name" varchar(128) NOT NULL,
	"wikidata_id" varchar(32),
	"state" "editorial_state" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "car_brands_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "car_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"model_id" integer NOT NULL,
	"url" text NOT NULL,
	"title" varchar(256),
	"publisher" varchar(192),
	"tier" smallint DEFAULT 2 NOT NULL,
	"text" text NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"retrieved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "car_market_availability" (
	"id" serial PRIMARY KEY NOT NULL,
	"model_id" integer NOT NULL,
	"variant_id" integer,
	"country_id" integer NOT NULL,
	"price_min" double precision,
	"price_max" double precision,
	"currency" varchar(3) NOT NULL,
	"fact_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "car_models" (
	"id" serial PRIMARY KEY NOT NULL,
	"brand_id" integer NOT NULL,
	"slug" varchar(96) NOT NULL,
	"name" varchar(160) NOT NULL,
	"aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"wikidata_id" varchar(32),
	"official_url" text NOT NULL,
	"body_type" varchar(24),
	"powertrain" varchar(8) DEFAULT 'ev' NOT NULL,
	"market_country_id" integer,
	"state" "editorial_state" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"last_collected_at" timestamp with time zone,
	"last_collect_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "car_spec_candidates" (
	"id" serial PRIMARY KEY NOT NULL,
	"model_id" integer NOT NULL,
	"document_id" integer NOT NULL,
	"variant_name" varchar(160) DEFAULT '' NOT NULL,
	"type" varchar(32) NOT NULL,
	"key" varchar(64) NOT NULL,
	"value" text NOT NULL,
	"value_norm" text NOT NULL,
	"numeric_value" double precision,
	"unit" varchar(24),
	"qualifier" varchar(64),
	"quote" text NOT NULL,
	"tier" smallint NOT NULL,
	"status" varchar(16) DEFAULT 'extracted' NOT NULL,
	"reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"extracted_by" varchar(64) NOT NULL,
	"fact_id" integer,
	"reviewed_by" integer,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "car_variants" (
	"id" serial PRIMARY KEY NOT NULL,
	"model_id" integer NOT NULL,
	"slug" varchar(96) NOT NULL,
	"name" varchar(160) NOT NULL,
	"state" "editorial_state" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "facts" ALTER COLUMN "entity_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "car_model_id" integer;--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "car_variant_id" integer;--> statement-breakpoint
ALTER TABLE "facts" ADD COLUMN "qualifier" varchar(64);--> statement-breakpoint
ALTER TABLE "car_documents" ADD CONSTRAINT "car_documents_model_id_car_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."car_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_market_availability" ADD CONSTRAINT "car_market_availability_model_id_car_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."car_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_market_availability" ADD CONSTRAINT "car_market_availability_variant_id_car_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."car_variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_market_availability" ADD CONSTRAINT "car_market_availability_country_id_countries_id_fk" FOREIGN KEY ("country_id") REFERENCES "public"."countries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_market_availability" ADD CONSTRAINT "car_market_availability_fact_id_facts_id_fk" FOREIGN KEY ("fact_id") REFERENCES "public"."facts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_models" ADD CONSTRAINT "car_models_brand_id_car_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."car_brands"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_models" ADD CONSTRAINT "car_models_market_country_id_countries_id_fk" FOREIGN KEY ("market_country_id") REFERENCES "public"."countries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_spec_candidates" ADD CONSTRAINT "car_spec_candidates_model_id_car_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."car_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_spec_candidates" ADD CONSTRAINT "car_spec_candidates_document_id_car_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."car_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_spec_candidates" ADD CONSTRAINT "car_spec_candidates_fact_id_facts_id_fk" FOREIGN KEY ("fact_id") REFERENCES "public"."facts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_spec_candidates" ADD CONSTRAINT "car_spec_candidates_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_variants" ADD CONSTRAINT "car_variants_model_id_car_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."car_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "car_documents_model_url_hash_uq" ON "car_documents" USING btree ("model_id","url","content_hash");--> statement-breakpoint
CREATE INDEX "car_documents_model_idx" ON "car_documents" USING btree ("model_id");--> statement-breakpoint
CREATE UNIQUE INDEX "car_market_fact_uq" ON "car_market_availability" USING btree ("fact_id");--> statement-breakpoint
CREATE INDEX "car_market_model_idx" ON "car_market_availability" USING btree ("model_id","country_id");--> statement-breakpoint
CREATE UNIQUE INDEX "car_models_brand_slug_uq" ON "car_models" USING btree ("brand_id","slug");--> statement-breakpoint
CREATE INDEX "car_models_state_idx" ON "car_models" USING btree ("state");--> statement-breakpoint
CREATE UNIQUE INDEX "car_spec_candidates_uq" ON "car_spec_candidates" USING btree ("model_id","variant_name","key","value_norm","document_id");--> statement-breakpoint
CREATE INDEX "car_spec_candidates_model_idx" ON "car_spec_candidates" USING btree ("model_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "car_variants_model_slug_uq" ON "car_variants" USING btree ("model_id","slug");--> statement-breakpoint
ALTER TABLE "facts" ADD CONSTRAINT "facts_car_model_id_car_models_id_fk" FOREIGN KEY ("car_model_id") REFERENCES "public"."car_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facts" ADD CONSTRAINT "facts_car_variant_id_car_variants_id_fk" FOREIGN KEY ("car_variant_id") REFERENCES "public"."car_variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "facts_car_key_uq" ON "facts" USING btree ("car_model_id",COALESCE("car_variant_id", 0),"key") WHERE "facts"."car_model_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "facts_car_model_idx" ON "facts" USING btree ("car_model_id");--> statement-breakpoint
ALTER TABLE "facts" ADD CONSTRAINT "facts_owner_ck" CHECK ("facts"."entity_id" IS NOT NULL OR "facts"."car_model_id" IS NOT NULL);