-- Enable pg_trgm for typo-tolerant fuzzy search & partial trigram GIN indexes when permitted.
-- Note: Store.Migrate replays all *.sql files on boot, so every statement here MUST be strictly idempotent.
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS pg_trgm;
EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'pg_trgm extension skipped due to insufficient privileges';
END
$$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_offers_title_trgm ON offers USING gin (lower(title) gin_trgm_ops) WHERE is_active = TRUE';
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_offers_search_blob_trgm ON offers USING gin (lower(title || '' '' || provider_slug || '' '' || offer_key || '' '' || datacenter || '' '' || region || '' '' || COALESCE(specs->>''cpu'','''') || '' '' || COALESCE(specs->>''gpu_type'','''') || '' '' || COALESCE(specs->>''tld'','''') || '' '' || COALESCE(specs->>''route'','''') || '' '' || COALESCE(specs->>''location'','''') || '' '' || COALESCE(specs->>''operators'','''') || '' '' || COALESCE(specs->>''model_id'','''') || '' '' || COALESCE(specs->>''disk_summary'','''') || '' '' || COALESCE(specs->>''cloud'','''') || '' '' || COALESCE(specs->>''engine'','''')) gin_trgm_ops) WHERE is_active = TRUE';
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_providers_name_trgm ON providers USING gin (lower(name) gin_trgm_ops)';
    END IF;
END
$$;
