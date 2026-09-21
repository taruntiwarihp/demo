-- pg_trgm powers resolver stage 2 (typo tolerance: "jaipour" -> Jaipur) without
-- a second search service to run and keep in sync.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
-- unaccent so "cafe" and "café" are one token in the gazetteer.
CREATE EXTENSION IF NOT EXISTS unaccent;
