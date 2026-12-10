-- Day 2, migration 2 (raw SQL): last-line-of-defence CHECK constraints + Vietnamese-friendly search index.

-- 1) CHECK constraints (design 5.4: DB must reject overselling even if app code has a bug)
ALTER TABLE "products"    ADD CONSTRAINT "products_stock_qty_check"    CHECK ("stock_qty" >= 0);
ALTER TABLE "products"    ADD CONSTRAINT "products_price_check"        CHECK ("price" >= 0);
ALTER TABLE "cart_items"  ADD CONSTRAINT "cart_items_quantity_check"   CHECK ("quantity" >= 1);
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_quantity_check"  CHECK ("quantity" >= 1);

-- 2) Text search on products(name, description): pg_trgm + unaccent.
-- Why: trigram GIN makes ILIKE '%term%' fast with no stemming/dictionary needed (Postgres has no Vietnamese
-- text-search config), and unaccent lets "vot cau long" match "Vợt cầu lông". Needs no extra service.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- unaccent() is only STABLE, so an index needs an IMMUTABLE wrapper.
CREATE OR REPLACE FUNCTION immutable_unaccent(text)
  RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

CREATE INDEX "products_search_trgm_idx" ON "products"
  USING GIN (immutable_unaccent(lower("name" || ' ' || coalesce("description", ''))) gin_trgm_ops);

-- Query shape (Day 5):
--   WHERE immutable_unaccent(lower(name || ' ' || coalesce(description, ''))) LIKE '%' || immutable_unaccent(lower($1)) || '%'
