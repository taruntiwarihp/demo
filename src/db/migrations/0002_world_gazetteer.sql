ALTER TYPE "public"."source_type" ADD VALUE 'geonames';--> statement-breakpoint
CREATE TABLE "geo_names" (
	"id" serial PRIMARY KEY NOT NULL,
	"place_type" varchar(8) NOT NULL,
	"place_id" integer NOT NULL,
	"name_norm" varchar(200) NOT NULL,
	"name_kind" smallint NOT NULL,
	"score" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "geonames_id" integer;--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "ascii_name" varchar(128);--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "population" integer;--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "timezone" varchar(48);--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "feature_code" varchar(10);--> statement-breakpoint
ALTER TABLE "cities" ADD COLUMN "tier" smallint;--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "iso2" varchar(2);--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "iso3" varchar(3);--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "geonames_id" integer;--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "capital" varchar(128);--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "currency_code" varchar(3);--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "currency_name" varchar(64);--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "languages" varchar(200);--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "population" bigint;--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "area_km2" double precision;--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "continent" varchar(2);--> statement-breakpoint
ALTER TABLE "countries" ADD COLUMN "calling_code" varchar(32);--> statement-breakpoint
ALTER TABLE "states" ADD COLUMN "geonames_id" integer;--> statement-breakpoint
ALTER TABLE "states" ADD COLUMN "admin_code" varchar(24);--> statement-breakpoint
CREATE INDEX "geo_names_norm_idx" ON "geo_names" USING btree ("name_norm" varchar_pattern_ops);--> statement-breakpoint
CREATE INDEX "geo_names_trgm_idx" ON "geo_names" USING gin ("name_norm" gin_trgm_ops) WHERE name_kind = 0;--> statement-breakpoint
CREATE INDEX "geo_names_place_idx" ON "geo_names" USING btree ("place_type","place_id");--> statement-breakpoint
CREATE INDEX "cities_tier_idx" ON "cities" USING btree ("tier");--> statement-breakpoint
ALTER TABLE "cities" ADD CONSTRAINT "cities_geonames_id_unique" UNIQUE("geonames_id");--> statement-breakpoint
ALTER TABLE "countries" ADD CONSTRAINT "countries_iso2_unique" UNIQUE("iso2");--> statement-breakpoint
ALTER TABLE "countries" ADD CONSTRAINT "countries_geonames_id_unique" UNIQUE("geonames_id");--> statement-breakpoint
ALTER TABLE "states" ADD CONSTRAINT "states_geonames_id_unique" UNIQUE("geonames_id");--> statement-breakpoint
ALTER TABLE "states" ADD CONSTRAINT "states_admin_code_unique" UNIQUE("admin_code");