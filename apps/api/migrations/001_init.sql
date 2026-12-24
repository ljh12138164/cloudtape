-- CloudTape Unified 4-Category Price & Restock Radar Schema (PostgreSQL 18)
-- Categories: vps | ai | esim | cloud

CREATE TABLE IF NOT EXISTS providers (
    slug                 TEXT PRIMARY KEY,
    name                 TEXT NOT NULL,
    category             TEXT NOT NULL CHECK (category IN ('vps', 'ai', 'esim', 'cloud')),
    connector_type       TEXT NOT NULL,
    website_url          TEXT NOT NULL,
    source_url           TEXT NOT NULL,
    relay_mode           TEXT NOT NULL DEFAULT 'none' CHECK (relay_mode IN ('none', 'cf_worker', 'vercel')),
    interval_minutes     INTEGER NOT NULL DEFAULT 60,
    enabled              BOOLEAN NOT NULL DEFAULT TRUE,
    is_ephemeral         BOOLEAN NOT NULL DEFAULT FALSE,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    last_status          TEXT NOT NULL DEFAULT 'pending',
    last_error           TEXT NOT NULL DEFAULT '',
    last_source_version  TEXT NOT NULL DEFAULT '',
    last_offer_count     INTEGER NOT NULL DEFAULT 0,
    last_run_at          TIMESTAMPTZ,
    last_success_at      TIMESTAMPTZ,
    next_run_at          TIMESTAMPTZ,
    notes                TEXT NOT NULL DEFAULT '',
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fx_rates (
    currency    TEXT PRIMARY KEY,
    rate_to_usd NUMERIC(18, 8) NOT NULL,
    source      TEXT NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO fx_rates (currency, rate_to_usd, source) VALUES
    ('USD', 1.00000000, 'seed'),
    ('EUR', 1.08000000, 'seed'),
    ('CNY', 0.13800000, 'seed'),
    ('GBP', 1.27000000, 'seed'),
    ('HKD', 0.12800000, 'seed')
ON CONFLICT (currency) DO NOTHING;

CREATE TABLE IF NOT EXISTS offers (
    id                      BIGSERIAL PRIMARY KEY,
    provider_slug           TEXT NOT NULL REFERENCES providers(slug) ON DELETE CASCADE,
    category                TEXT NOT NULL CHECK (category IN ('vps', 'ai', 'esim', 'cloud')),
    sub_category            TEXT NOT NULL DEFAULT '',
    offer_key               TEXT NOT NULL,
    slug                    TEXT NOT NULL,
    title                   TEXT NOT NULL,
    region                  TEXT NOT NULL DEFAULT 'global',
    datacenter              TEXT NOT NULL DEFAULT '',
    currency                TEXT NOT NULL DEFAULT 'USD',
    price_amount            NUMERIC(18, 6) NOT NULL,
    setup_fee               NUMERIC(18, 6) NOT NULL DEFAULT 0,
    price_basis             TEXT NOT NULL DEFAULT 'month',
    billing_cycle           TEXT NOT NULL DEFAULT 'monthly',
    normalized_monthly_usd  NUMERIC(18, 6),
    unit_metric_usd         NUMERIC(18, 6),
    unit_metric_label       TEXT NOT NULL DEFAULT '',
    stock_status            TEXT NOT NULL DEFAULT 'unknown'
                            CHECK (stock_status IN ('in_stock', 'out_of_stock', 'low_stock', 'unknown', 'removed')),
    pending_stock_status    TEXT NOT NULL DEFAULT '',
    is_ephemeral            BOOLEAN NOT NULL DEFAULT FALSE,
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    source_url              TEXT NOT NULL,
    specs                   JSONB NOT NULL DEFAULT '{}'::jsonb,
    tags                    TEXT[] NOT NULL DEFAULT '{}'::text[],
    first_seen_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_in_stock_at        TIMESTAMPTZ,
    last_change_at          TIMESTAMPTZ,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (provider_slug, offer_key)
);

CREATE INDEX IF NOT EXISTS idx_offers_cat_active_price
    ON offers (category, is_active, stock_status, normalized_monthly_usd NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_offers_provider_active
    ON offers (provider_slug, is_active);
CREATE INDEX IF NOT EXISTS idx_offers_region
    ON offers (region) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_offers_ephemeral
    ON offers (is_ephemeral, is_active) WHERE is_ephemeral = TRUE;
CREATE INDEX IF NOT EXISTS idx_offers_tags_gin
    ON offers USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_offers_specs_gin
    ON offers USING GIN (specs);

CREATE TABLE IF NOT EXISTS offer_history (
    id              BIGSERIAL PRIMARY KEY,
    offer_id        BIGINT NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    provider_slug   TEXT NOT NULL,
    category        TEXT NOT NULL,
    event_type      TEXT NOT NULL CHECK (event_type IN ('new', 'price_drop', 'price_rise', 'restock', 'out_of_stock', 'removed')),
    currency        TEXT NOT NULL,
    old_price       NUMERIC(18, 6),
    new_price       NUMERIC(18, 6) NOT NULL,
    old_stock       TEXT NOT NULL DEFAULT '',
    new_stock       TEXT NOT NULL,
    recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_offer_history_offer_time
    ON offer_history (offer_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_offer_history_recent
    ON offer_history (recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_offer_history_cat_event
    ON offer_history (category, event_type, recorded_at DESC);

CREATE TABLE IF NOT EXISTS scan_runs (
    id              BIGSERIAL PRIMARY KEY,
    provider_slug   TEXT NOT NULL REFERENCES providers(slug) ON DELETE CASCADE,
    started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at     TIMESTAMPTZ,
    duration_ms     INTEGER NOT NULL DEFAULT 0,
    status          TEXT NOT NULL CHECK (status IN ('ok', 'guarded', 'error', 'skipped')),
    http_status     INTEGER NOT NULL DEFAULT 0,
    fetched_count   INTEGER NOT NULL DEFAULT 0,
    in_stock_count  INTEGER NOT NULL DEFAULT 0,
    changes_count   INTEGER NOT NULL DEFAULT 0,
    source_version  TEXT NOT NULL DEFAULT '',
    error_code      TEXT NOT NULL DEFAULT '',
    error_message   TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_scan_runs_provider_time
    ON scan_runs (provider_slug, started_at DESC);

CREATE TABLE IF NOT EXISTS alert_events (
    id              BIGSERIAL PRIMARY KEY,
    provider_slug   TEXT NOT NULL,
    alert_type      TEXT NOT NULL,
    severity        TEXT NOT NULL DEFAULT 'warning',
    subject         TEXT NOT NULL,
    body            TEXT NOT NULL,
    sent_ok         BOOLEAN NOT NULL DEFAULT FALSE,
    error_message   TEXT NOT NULL DEFAULT '',
    sent_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alert_events_dedup
    ON alert_events (provider_slug, alert_type, sent_at DESC);
