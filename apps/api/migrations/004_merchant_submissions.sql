-- 004_merchant_submissions.sql
-- Merchant self-submission queue with SSRF-safe live probe results.
-- Submissions ALWAYS start in pending_review and are NEVER auto-published into offers.

CREATE TABLE IF NOT EXISTS merchant_submissions (
    id                    BIGSERIAL PRIMARY KEY,
    provider_name         TEXT NOT NULL,
    website_url           TEXT NOT NULL,
    category              TEXT NOT NULL,
    feed_type             TEXT NOT NULL,
    feed_url              TEXT NOT NULL,
    contact_email         TEXT NOT NULL,
    affiliate_program_url TEXT NOT NULL DEFAULT '',
    notes                 TEXT NOT NULL DEFAULT '',
    status                TEXT NOT NULL DEFAULT 'pending_review',
    probe_ok              BOOLEAN NOT NULL DEFAULT FALSE,
    probe_offer_count     INT NOT NULL DEFAULT 0,
    probe_summary         JSONB NOT NULL DEFAULT '{}'::jsonb,
    submitter_ip_hash     TEXT NOT NULL,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_merchant_submissions_status_created
    ON merchant_submissions (status, created_at DESC);
