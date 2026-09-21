CREATE TYPE "public"."category_slug" AS ENUM('places', 'food', 'culture', 'experiences', 'shopping');--> statement-breakpoint
CREATE TYPE "public"."confidence" AS ENUM('high', 'medium', 'low');--> statement-breakpoint
CREATE TYPE "public"."editorial_state" AS ENUM('draft', 'research', 'ai_draft', 'editor_review', 'approved', 'published', 'needs_recheck', 'archived');--> statement-breakpoint
CREATE TYPE "public"."fact_type" AS ENUM('price', 'opening_hours', 'duration', 'veg_status', 'signature', 'crowd', 'transit', 'season', 'accessibility', 'contact');--> statement-breakpoint
CREATE TYPE "public"."image_provider" AS ENUM('own', 'commissioned', 'pexels', 'unsplash', 'wikimedia', 'openverse', 'paid_stock');--> statement-breakpoint
CREATE TYPE "public"."image_role" AS ENUM('hero', 'card', 'gallery', 'tile');--> statement-breakpoint
CREATE TYPE "public"."relation_kind" AS ENUM('nearby', 'related', 'pairs_with');--> statement-breakpoint
CREATE TYPE "public"."source_type" AS ENUM('government', 'tourism_board', 'unesco', 'asi', 'wikidata', 'wikimedia', 'openstreetmap', 'openverse', 'press', 'official_site', 'first_hand', 'other');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('researcher', 'writer', 'editor', 'admin');--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"action" varchar(64) NOT NULL,
	"target_table" varchar(64),
	"target_id" integer,
	"before" jsonb,
	"after" jsonb,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cities" (
	"id" serial PRIMARY KEY NOT NULL,
	"state_id" integer NOT NULL,
	"slug" varchar(64) NOT NULL,
	"name" varchar(128) NOT NULL,
	"aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"blurb" text,
	"intro" text,
	"lat" double precision,
	"lon" double precision,
	"neighbourhoods" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"best_months" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hero_image_id" integer,
	"wikidata_id" varchar(32),
	"osm_id" varchar(32),
	"state" "editorial_state" DEFAULT 'draft' NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"sort_weight" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_blocks" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_id" integer NOT NULL,
	"heading" varchar(192) NOT NULL,
	"body_md" text NOT NULL,
	"cited_fact_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_weight" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countries" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" varchar(64) NOT NULL,
	"name" varchar(128) NOT NULL,
	"blurb" text,
	"hero_image_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "countries_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "entities" (
	"id" serial PRIMARY KEY NOT NULL,
	"city_id" integer,
	"state_id" integer,
	"category" "category_slug" NOT NULL,
	"slug" varchar(96) NOT NULL,
	"name" varchar(192) NOT NULL,
	"aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"type_key" varchar(48) NOT NULL,
	"type_label" varchar(64) NOT NULL,
	"blurb" text,
	"answer" text,
	"address" text,
	"lat" double precision,
	"lon" double precision,
	"attrs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"wikidata_id" varchar(32),
	"osm_id" varchar(32),
	"unesco_id" varchar(32),
	"hero_image_id" integer,
	"state" "editorial_state" DEFAULT 'draft' NOT NULL,
	"last_verified_at" timestamp with time zone,
	"next_recheck_at" timestamp with time zone,
	"popularity" integer DEFAULT 0 NOT NULL,
	"seo_title" varchar(200),
	"seo_description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entity_images" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_id" integer,
	"city_id" integer,
	"state_id" integer,
	"image_id" integer NOT NULL,
	"role" "image_role" DEFAULT 'gallery' NOT NULL,
	"caption" text,
	"alt_text" text,
	"sort_weight" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entity_relations" (
	"from_id" integer NOT NULL,
	"to_id" integer NOT NULL,
	"kind" "relation_kind" NOT NULL,
	"distance_m" integer,
	"sort_weight" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "entity_relations_from_id_to_id_kind_pk" PRIMARY KEY("from_id","to_id","kind")
);
--> statement-breakpoint
CREATE TABLE "entity_sources" (
	"entity_id" integer NOT NULL,
	"source_id" integer NOT NULL,
	"sort_weight" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "entity_sources_entity_id_source_id_pk" PRIMARY KEY("entity_id","source_id")
);
--> statement-breakpoint
CREATE TABLE "entity_themes" (
	"entity_id" integer NOT NULL,
	"theme_id" integer NOT NULL,
	CONSTRAINT "entity_themes_entity_id_theme_id_pk" PRIMARY KEY("entity_id","theme_id")
);
--> statement-breakpoint
CREATE TABLE "fact_sources" (
	"fact_id" integer NOT NULL,
	"source_id" integer NOT NULL,
	"claim_scope" text,
	CONSTRAINT "fact_sources_fact_id_source_id_pk" PRIMARY KEY("fact_id","source_id")
);
--> statement-breakpoint
CREATE TABLE "facts" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_id" integer NOT NULL,
	"type" "fact_type" NOT NULL,
	"key" varchar(64) NOT NULL,
	"value" text NOT NULL,
	"numeric_value" double precision,
	"unit" varchar(24),
	"ttl_days" integer NOT NULL,
	"confidence" "confidence" DEFAULT 'medium' NOT NULL,
	"verified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"editorial_note" text,
	"sort_weight" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "faqs" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_id" integer NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"sort_weight" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "images" (
	"id" serial PRIMARY KEY NOT NULL,
	"provider" "image_provider" NOT NULL,
	"provider_id" varchar(128),
	"original_url" text NOT NULL,
	"local_path" text,
	"author" varchar(192),
	"author_url" text,
	"license" varchar(96) NOT NULL,
	"license_url" text,
	"attribution_text" text NOT NULL,
	"width" integer,
	"height" integer,
	"focal_x" double precision DEFAULT 0.5 NOT NULL,
	"focal_y" double precision DEFAULT 0.5 NOT NULL,
	"blurhash" varchar(64),
	"dominant_color" varchar(9),
	"phash" varchar(64),
	"allowed_use" varchar(64) DEFAULT 'editorial' NOT NULL,
	"cleared_at" timestamp with time zone,
	"cleared_by" integer,
	"acquired_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "query_routes" (
	"id" serial PRIMARY KEY NOT NULL,
	"query_norm" varchar(256) NOT NULL,
	"destination" text NOT NULL,
	"intent" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	"promoted_from_stage" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "query_routes_query_norm_unique" UNIQUE("query_norm")
);
--> statement-breakpoint
CREATE TABLE "search_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"q" text NOT NULL,
	"q_norm" varchar(256) NOT NULL,
	"stage" smallint,
	"resolved" boolean DEFAULT false NOT NULL,
	"destination" text,
	"latency_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "source_registry" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(192) NOT NULL,
	"url" text NOT NULL,
	"type" "source_type" NOT NULL,
	"priority" varchar(2) DEFAULT 'B' NOT NULL,
	"has_api" boolean DEFAULT false NOT NULL,
	"api_docs_url" text,
	"scrape_allowed" boolean DEFAULT false NOT NULL,
	"robots_checked_at" timestamp with time zone,
	"license" varchar(96),
	"attribution_required" boolean DEFAULT true NOT NULL,
	"rate_limit_note" text,
	"notes" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"last_fetch_at" timestamp with time zone,
	"last_fetch_ok" boolean
);
--> statement-breakpoint
CREATE TABLE "sources" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" varchar(256) NOT NULL,
	"url" text,
	"publisher" varchar(192),
	"type" "source_type" NOT NULL,
	"license" varchar(96),
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_verified_at" timestamp with time zone,
	"content_hash" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "states" (
	"id" serial PRIMARY KEY NOT NULL,
	"country_id" integer NOT NULL,
	"slug" varchar(64) NOT NULL,
	"name" varchar(128) NOT NULL,
	"region_label" varchar(128),
	"blurb" text,
	"best_season" varchar(128),
	"hero_image_id" integer,
	"state" "editorial_state" DEFAULT 'draft' NOT NULL,
	"sort_weight" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "themes" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" varchar(64) NOT NULL,
	"name" varchar(128) NOT NULL,
	"emoji" varchar(8),
	"blurb" text,
	"accent" "category_slug" DEFAULT 'places' NOT NULL,
	"sort_weight" integer DEFAULT 0 NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	CONSTRAINT "themes_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" varchar(256) NOT NULL,
	"name" varchar(128) NOT NULL,
	"password_hash" text NOT NULL,
	"role" "user_role" DEFAULT 'researcher' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cities" ADD CONSTRAINT "cities_state_id_states_id_fk" FOREIGN KEY ("state_id") REFERENCES "public"."states"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_blocks" ADD CONSTRAINT "content_blocks_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entities" ADD CONSTRAINT "entities_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entities" ADD CONSTRAINT "entities_state_id_states_id_fk" FOREIGN KEY ("state_id") REFERENCES "public"."states"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_images" ADD CONSTRAINT "entity_images_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_images" ADD CONSTRAINT "entity_images_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_images" ADD CONSTRAINT "entity_images_state_id_states_id_fk" FOREIGN KEY ("state_id") REFERENCES "public"."states"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_images" ADD CONSTRAINT "entity_images_image_id_images_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."images"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_relations" ADD CONSTRAINT "entity_relations_from_id_entities_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_relations" ADD CONSTRAINT "entity_relations_to_id_entities_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_sources" ADD CONSTRAINT "entity_sources_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_sources" ADD CONSTRAINT "entity_sources_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_themes" ADD CONSTRAINT "entity_themes_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entity_themes" ADD CONSTRAINT "entity_themes_theme_id_themes_id_fk" FOREIGN KEY ("theme_id") REFERENCES "public"."themes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_sources" ADD CONSTRAINT "fact_sources_fact_id_facts_id_fk" FOREIGN KEY ("fact_id") REFERENCES "public"."facts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fact_sources" ADD CONSTRAINT "fact_sources_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facts" ADD CONSTRAINT "facts_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faqs" ADD CONSTRAINT "faqs_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "states" ADD CONSTRAINT "states_country_id_countries_id_fk" FOREIGN KEY ("country_id") REFERENCES "public"."countries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_created_idx" ON "audit_log" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cities_state_slug_uq" ON "cities" USING btree ("state_id","slug");--> statement-breakpoint
CREATE INDEX "cities_state_idx" ON "cities" USING btree ("state");--> statement-breakpoint
CREATE UNIQUE INDEX "entities_city_cat_slug_uq" ON "entities" USING btree ("city_id","category","slug");--> statement-breakpoint
CREATE INDEX "entities_state_idx" ON "entities" USING btree ("state");--> statement-breakpoint
CREATE INDEX "entities_category_idx" ON "entities" USING btree ("category");--> statement-breakpoint
CREATE INDEX "entities_city_idx" ON "entities" USING btree ("city_id");--> statement-breakpoint
CREATE INDEX "entities_recheck_idx" ON "entities" USING btree ("next_recheck_at");--> statement-breakpoint
CREATE INDEX "entity_images_entity_idx" ON "entity_images" USING btree ("entity_id","role");--> statement-breakpoint
CREATE INDEX "entity_images_city_idx" ON "entity_images" USING btree ("city_id","role");--> statement-breakpoint
CREATE UNIQUE INDEX "facts_entity_key_uq" ON "facts" USING btree ("entity_id","key");--> statement-breakpoint
CREATE INDEX "facts_expiry_idx" ON "facts" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "facts_entity_idx" ON "facts" USING btree ("entity_id");--> statement-breakpoint
CREATE INDEX "images_phash_idx" ON "images" USING btree ("phash");--> statement-breakpoint
CREATE INDEX "images_provider_idx" ON "images" USING btree ("provider","provider_id");--> statement-breakpoint
CREATE INDEX "images_cleared_idx" ON "images" USING btree ("cleared_at");--> statement-breakpoint
CREATE INDEX "search_log_norm_idx" ON "search_log" USING btree ("q_norm");--> statement-breakpoint
CREATE INDEX "search_log_created_idx" ON "search_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "sources_url_idx" ON "sources" USING btree ("url");--> statement-breakpoint
CREATE UNIQUE INDEX "states_country_slug_uq" ON "states" USING btree ("country_id","slug");