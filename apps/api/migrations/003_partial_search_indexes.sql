-- One-time idempotent upgrade from legacy full-table pg_trgm GIN indexes to partial (WHERE is_active = TRUE) indexes.
-- Only drops & recreates an existing index when its definition lacks the is_active predicate, so subsequent startups are no-ops.
DO $$
DECLARE
    def_title TEXT;
    def_blob  TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
        SELECT indexdef INTO def_title FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'idx_offers_title_trgm';
        IF def_title IS NOT NULL AND position('is_active' IN def_title) = 0 THEN
            EXECUTE 'DROP INDEX idx_offers_title_trgm';
            EXECUTE 'CREATE INDEX idx_offers_title_trgm ON offers USING gin (lower(title) gin_trgm_ops) WHERE is_active = TRUE';
        END IF;

        SELECT indexdef INTO def_blob FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'idx_offers_search_blob_trgm';
        IF def_blob IS NOT NULL AND position('is_active' IN def_blob) = 0 THEN
            EXECUTE 'DROP INDEX idx_offers_search_blob_trgm';
            EXECUTE 'CREATE INDEX idx_offers_search_blob_trgm ON offers USING gin (lower(title || '' '' || provider_slug || '' '' || offer_key || '' '' || datacenter || '' '' || region || '' '' || COALESCE(specs->>''cpu'','''') || '' '' || COALESCE(specs->>''gpu_type'','''') || '' '' || COALESCE(specs->>''tld'','''') || '' '' || COALESCE(specs->>''route'','''') || '' '' || COALESCE(specs->>''location'','''') || '' '' || COALESCE(specs->>''operators'','''') || '' '' || COALESCE(specs->>''model_id'','''') || '' '' || COALESCE(specs->>''disk_summary'','''') || '' '' || COALESCE(specs->>''cloud'','''') || '' '' || COALESCE(specs->>''engine'','''')) gin_trgm_ops) WHERE is_active = TRUE';
        END IF;
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_offers_ephemeral_inactive
    ON offers (updated_at) WHERE is_ephemeral = TRUE AND is_active = FALSE;
