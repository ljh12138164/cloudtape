package model

import "time"

const (
	CategoryVPS   = "vps"
	CategoryAI    = "ai"
	CategoryESIM  = "esim"
	CategoryCloud = "cloud"

	StockInStock    = "in_stock"
	StockOutOfStock = "out_of_stock"
	StockLowStock   = "low_stock"
	StockUnknown    = "unknown"
	StockRemoved    = "removed"
)

// RawOffer is the normalized record emitted by every connector before DB reconciliation.
type RawOffer struct {
	ProviderSlug         string         `json:"provider_slug"`
	Category             string         `json:"category"`
	SubCategory          string         `json:"sub_category"`
	OfferKey             string         `json:"offer_key"`
	Slug                 string         `json:"slug"`
	Title                string         `json:"title"`
	Region               string         `json:"region"`
	Datacenter           string         `json:"datacenter"`
	Currency             string         `json:"currency"`
	PriceAmount          float64        `json:"price_amount"`
	SetupFee             float64        `json:"setup_fee"`
	PriceBasis           string         `json:"price_basis"`   // month | term | monthly_cap | hour | per_1m_tokens | year | plan
	BillingCycle         string         `json:"billing_cycle"` // monthly | quarterly | semiannual | annual | hourly | one_time | per_1m
	NormalizedMonthlyUSD *float64       `json:"normalized_monthly_usd,omitempty"`
	UnitMetricUSD        *float64       `json:"unit_metric_usd,omitempty"`
	UnitMetricLabel      string         `json:"unit_metric_label"`
	StockStatus          string         `json:"stock_status"`
	IsEphemeral          bool           `json:"is_ephemeral"`
	SourceURL            string         `json:"source_url"`
	Specs                map[string]any `json:"specs"`
	Tags                 []string       `json:"tags"`
}

type FetchResult struct {
	Offers        []RawOffer
	HTTPStatus    int
	SourceVersion string
	RawSnippet    string
}

type Offer struct {
	ID                   int64          `json:"id"`
	ProviderSlug         string         `json:"provider_slug"`
	ProviderName         string         `json:"provider_name"`
	Category             string         `json:"category"`
	SubCategory          string         `json:"sub_category"`
	OfferKey             string         `json:"offer_key"`
	Slug                 string         `json:"slug"`
	Title                string         `json:"title"`
	Region               string         `json:"region"`
	Datacenter           string         `json:"datacenter"`
	Currency             string         `json:"currency"`
	PriceAmount          float64        `json:"price_amount"`
	SetupFee             float64        `json:"setup_fee"`
	PriceBasis           string         `json:"price_basis"`
	BillingCycle         string         `json:"billing_cycle"`
	NormalizedMonthlyUSD *float64       `json:"normalized_monthly_usd"`
	UnitMetricUSD        *float64       `json:"unit_metric_usd"`
	UnitMetricLabel      string         `json:"unit_metric_label"`
	StockStatus          string         `json:"stock_status"`
	IsEphemeral          bool           `json:"is_ephemeral"`
	IsActive             bool           `json:"is_active"`
	SourceURL            string         `json:"source_url"`
	BuyURL               string         `json:"buy_url,omitempty"`
	IsAffiliate          bool           `json:"is_affiliate,omitempty"`
	Specs                map[string]any `json:"specs"`
	Tags                 []string       `json:"tags"`
	FirstSeenAt          time.Time      `json:"first_seen_at"`
	LastSeenAt           time.Time      `json:"last_seen_at"`
	LastInStockAt        *time.Time     `json:"last_in_stock_at,omitempty"`
	LastChangeAt         *time.Time     `json:"last_change_at,omitempty"`
}

type OfferHistory struct {
	ID           int64     `json:"id"`
	OfferID      int64     `json:"offer_id"`
	ProviderSlug string    `json:"provider_slug"`
	ProviderName string    `json:"provider_name,omitempty"`
	OfferTitle   string    `json:"offer_title,omitempty"`
	OfferSlug    string    `json:"offer_slug,omitempty"`
	Region       string    `json:"region,omitempty"`
	SourceURL    string    `json:"source_url,omitempty"`
	BuyURL       string    `json:"buy_url,omitempty"`
	IsAffiliate  bool      `json:"is_affiliate,omitempty"`
	Category     string    `json:"category"`
	EventType    string    `json:"event_type"`
	Currency     string    `json:"currency"`
	OldPrice     *float64  `json:"old_price,omitempty"`
	NewPrice     float64   `json:"new_price"`
	OldStock     string    `json:"old_stock,omitempty"`
	NewStock     string    `json:"new_stock"`
	RecordedAt   time.Time `json:"recorded_at"`
}

type ProviderStatus struct {
	Slug                string     `json:"slug"`
	Name                string     `json:"name"`
	Category            string     `json:"category"`
	ConnectorType       string     `json:"connector_type"`
	WebsiteURL          string     `json:"website_url"`
	SourceURL           string     `json:"source_url"`
	RelayMode           string     `json:"relay_mode"`
	IntervalMinutes     int        `json:"interval_minutes"`
	Enabled             bool       `json:"enabled"`
	IsEphemeral         bool       `json:"is_ephemeral"`
	ConsecutiveFailures int        `json:"consecutive_failures"`
	LastStatus          string     `json:"last_status"`
	LastError           string     `json:"last_error"`
	LastSourceVersion   string     `json:"last_source_version"`
	LastOfferCount      int        `json:"last_offer_count"`
	ActiveCount         int        `json:"active_count"`
	InStockCount        int        `json:"in_stock_count"`
	LastRunAt           *time.Time `json:"last_run_at,omitempty"`
	LastSuccessAt       *time.Time `json:"last_success_at,omitempty"`
	NextRunAt           *time.Time `json:"next_run_at,omitempty"`
	Notes               string     `json:"notes"`
}

type ScanRun struct {
	ID            int64      `json:"id"`
	ProviderSlug  string     `json:"provider_slug"`
	StartedAt     time.Time  `json:"started_at"`
	FinishedAt    *time.Time `json:"finished_at,omitempty"`
	DurationMS    int        `json:"duration_ms"`
	Status        string     `json:"status"`
	HTTPStatus    int        `json:"http_status"`
	FetchedCount  int        `json:"fetched_count"`
	InStockCount  int        `json:"in_stock_count"`
	ChangesCount  int        `json:"changes_count"`
	SourceVersion string     `json:"source_version"`
	ErrorCode     string     `json:"error_code"`
	ErrorMessage  string     `json:"error_message"`
}

type CategorySummary struct {
	Category     string `json:"category"`
	TotalOffers  int    `json:"total_offers"`
	InStockCount int    `json:"in_stock_count"`
	Providers    int    `json:"providers"`
}

type MetaResponse struct {
	Service        string             `json:"service"`
	GeneratedAt    time.Time          `json:"generated_at"`
	TotalOffers    int                `json:"total_offers"`
	InStockOffers  int                `json:"in_stock_offers"`
	LiveAuctions   int                `json:"live_auctions"`
	RecentChanges  int                `json:"recent_changes_24h"`
	LastUpdatedAt  *time.Time         `json:"last_updated_at,omitempty"`
	FXRates        map[string]float64 `json:"fx_rates"`
	Categories     []CategorySummary  `json:"categories"`
	SchedulerMode  string             `json:"scheduler_mode"`
}
