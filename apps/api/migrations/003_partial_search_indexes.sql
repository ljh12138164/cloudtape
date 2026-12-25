-- Restrict pg_trgm GIN indexes to active rows so historical inactive auction rows do not bloat 2C2G Postgres RAM/disk.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
        EXECUTE 'DROP INDEX IF EXISTS idx_offers_title_trgm';
        EXECUTE 'DROP INDEX IF EXISTS idx_offers_search_blob_trgm';
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_offers_title_trgm ON offers USING gin (lower(title) gin_trgm_ops) WHERE is_active = TRUE';
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_offers_search_blob_trgm ON offers USING gin (lower(title || '' '' || provider_slug || '' '' || offer_key || '' '' || datacenter || '' '' || region || '' '' || COALESCE(specs->>''cpu'','''') || '' '' || COALESCE(specs->>''gpu_type'','''') || '' '' || COALESCE(specs->>''tld'','''') || '' '' || COALESCE(specs->>''route'','''') || '' '' || COALESCE(specs->>''location'','''') || '' '' || COALESCE(specs->>''operators'','''') || '' '' || COALESCE(specs->>''model_id'','''') || '' '' || COALESCE(specs->>''disk_summary'','''') || '' '' || COALESCE(specs->>''cloud'','''') || '' '' || COALESCE(specs->>''engine'','''')) gin_trgm_ops) WHERE is_active = TRUE';
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_offers_ephemeral_inactive
    ON offers (updated_at) WHERE is_ephemeral = TRUE AND is_active = FALSE;
