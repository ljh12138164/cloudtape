package db

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/model"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Store struct {
	pool    *pgxpool.Pool
	hasTrgm bool
}

type ReconcileSummary struct {
	FetchedCount        int
	InStockCount        int
	ChangesCount        int
	PendingRestockCount int
	Guarded             bool
	GuardReason         string
	PreviousCount       int
}

type OfferFilter struct {
	IDs             []int64
	Category        string
	SubCategory     string
	Provider        string
	Region          string
	Stock           string // in_stock | all
	BillingCycle    string
	Query           string
	MaxUSD          *float64
	MinCPU          *int
	MinRAMGB        *float64
	MinDiskGB       *float64
	NVMeOnly        bool
	RouteOnly       bool
	NoSetupFee      bool
	MinCtxK         *int
	OpenWeightOnly  bool
	HasCacheOnly    bool
	MinVRAMGB       *float64
	GPUCount        *int
	MinDataGB       *float64
	MinDays         *int
	ChannelType     string // b2c | b2b
	SMSOnly         bool
	FreeOnly        bool
	HideFree        bool
	ExcludeIPv6Only bool
	GroupSKU        bool
	Sort            string // price_asc | price_desc | unit_asc | updated_desc | ram_desc | disk_desc | vram_desc | renewal_asc | tco3_asc | input_asc | output_asc | ctx_desc
	Limit           int
	Offset          int
}

func Connect(ctx context.Context, databaseURL string, maxConns int32) (*Store, error) {
	pcfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	pcfg.MaxConns = maxConns
	pcfg.MinConns = 1
	pcfg.MaxConnIdleTime = 5 * time.Minute
	pcfg.MaxConnLifetime = 30 * time.Minute

	pool, err := pgxpool.NewWithConfig(ctx, pcfg)
	if err != nil {
		return nil, fmt.Errorf("connect postgres: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}
	st := &Store{pool: pool}
	st.detectExtensions(ctx)
	return st, nil
}

func (s *Store) detectExtensions(ctx context.Context) {
	var ok bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm')`).Scan(&ok); err == nil {
		s.hasTrgm = ok
	}
}

func (s *Store) Close() {
	if s.pool != nil {
		s.pool.Close()
	}
}

func (s *Store) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}

func (s *Store) Migrate(ctx context.Context, migrationsDir string) error {
	entries, err := os.ReadDir(migrationsDir)
	if err != nil {
		return fmt.Errorf("read migrations dir %q: %w", migrationsDir, err)
	}
	var files []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".sql") {
			files = append(files, e.Name())
		}
	}
	sort.Strings(files)
	for _, name := range files {
		raw, err := os.ReadFile(filepath.Join(migrationsDir, name))
		if err != nil {
			return fmt.Errorf("read migration %s: %w", name, err)
		}
		if _, err := s.pool.Exec(ctx, string(raw)); err != nil {
			return fmt.Errorf("exec migration %s: %w", name, err)
		}
	}
	s.detectExtensions(ctx)
	return nil
}

func (s *Store) SyncProviders(ctx context.Context, sources []config.SourceConfig) error {
	for _, src := range sources {
		_, err := s.pool.Exec(ctx, `
			INSERT INTO providers (
				slug, name, category, connector_type, website_url, source_url,
				relay_mode, interval_minutes, enabled, is_ephemeral, notes, updated_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW())
			ON CONFLICT (slug) DO UPDATE SET
				name = EXCLUDED.name,
				category = EXCLUDED.category,
				connector_type = EXCLUDED.connector_type,
				website_url = EXCLUDED.website_url,
				source_url = EXCLUDED.source_url,
				relay_mode = EXCLUDED.relay_mode,
				interval_minutes = EXCLUDED.interval_minutes,
				enabled = EXCLUDED.enabled,
				is_ephemeral = EXCLUDED.is_ephemeral,
				notes = EXCLUDED.notes,
				updated_at = NOW()
		`, src.Slug, src.Name, src.Category, src.Connector, src.WebsiteURL, src.SourceURL,
			src.Relay, src.IntervalMinutes, src.Enabled, src.Ephemeral, src.Notes)
		if err != nil {
			return fmt.Errorf("upsert provider %s: %w", src.Slug, err)
		}
	}
	return nil
}

func (s *Store) UpsertFXRates(ctx context.Context, rates map[string]float64, source string) error {
	for cur, rate := range rates {
		if rate <= 0 {
			continue
		}
		_, err := s.pool.Exec(ctx, `
			INSERT INTO fx_rates (currency, rate_to_usd, source, updated_at)
			VALUES ($1, $2, $3, NOW())
			ON CONFLICT (currency) DO UPDATE SET
				rate_to_usd = EXCLUDED.rate_to_usd,
				source = EXCLUDED.source,
				updated_at = NOW()
		`, strings.ToUpper(cur), rate, source)
		if err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) GetFXRates(ctx context.Context) (map[string]float64, error) {
	rows, err := s.pool.Query(ctx, `SELECT currency, rate_to_usd::float8 FROM fx_rates`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]float64{"USD": 1.0}
	for rows.Next() {
		var c string
		var r float64
		if err := rows.Scan(&c, &r); err == nil && r > 0 {
			out[c] = r
		}
	}
	return out, nil
}

// ReconcileSnapshot applies 5-layer anti-redesign contract guards and updates offers + change history atomically.
func (s *Store) ReconcileSnapshot(
	ctx context.Context,
	src config.SourceConfig,
	offers []model.RawOffer,
	sourceVersion string,
	fx map[string]float64,
) (*ReconcileSummary, error) {
	summary := &ReconcileSummary{FetchedCount: len(offers)}

	var prevActive int
	_ = s.pool.QueryRow(ctx, `SELECT count(*) FROM offers WHERE provider_slug = $1 AND is_active = TRUE`, src.Slug).Scan(&prevActive)
	summary.PreviousCount = prevActive

	// Guard 1: Zero-count guard (never wipe live offers on silent parse failure)
	if len(offers) == 0 {
		summary.Guarded = true
		summary.GuardReason = "PARSE_ZERO: connector returned 0 offers; previous snapshot preserved"
		return summary, nil
	}

	// Guard 2: Severe drop guard (>50% sudden drop for non-ephemeral sources with >= 10 active rows)
	if !src.Ephemeral && prevActive >= 10 && len(offers) < prevActive/2 {
		summary.Guarded = true
		summary.GuardReason = fmt.Sprintf("COUNT_DROP: fetched %d < 50%% of previous %d active offers; snapshot preserved", len(offers), prevActive)
		return summary, nil
	}

	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	type existingRow struct {
		id           int64
		currency     string
		price        float64
		stock        string
		pendingStock string
		isActive     bool
	}
	existing := make(map[string]existingRow, prevActive+32)
	rows, err := tx.Query(ctx, `
		SELECT id, offer_key, currency, price_amount::float8, stock_status, pending_stock_status, is_active
		FROM offers WHERE provider_slug = $1
	`, src.Slug)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var key string
		var r existingRow
		if err := rows.Scan(&r.id, &key, &r.currency, &r.price, &r.stock, &r.pendingStock, &r.isActive); err != nil {
			rows.Close()
			return nil, err
		}
		existing[key] = r
	}
	rows.Close()

	now := time.Now().UTC()
	seen := make(map[string]struct{}, len(offers))
	inStock := 0
	changes := 0
	pendingRestocks := 0

	for _, o := range offers {
		if o.OfferKey == "" || o.Title == "" {
			continue
		}
		if _, dup := seen[o.OfferKey]; dup {
			continue
		}
		seen[o.OfferKey] = struct{}{}

		if o.Currency == "" {
			o.Currency = "USD"
		}
		if o.StockStatus == "" {
			o.StockStatus = model.StockUnknown
		}

		// Compute normalized USD equivalent if not already set.
		// Domain offers sort by annual USD registration and display annual USD renewal in unit_metric_usd.
		normUSD := o.NormalizedMonthlyUSD
		unitUSD := o.UnitMetricUSD
		specs := o.Specs
		if o.SubCategory == "domain" && normUSD == nil {
			if rate, ok := fx[strings.ToUpper(o.Currency)]; ok && rate > 0 {
				regUSD := math.Round(o.PriceAmount*rate*100) / 100
				normUSD = &regUSD
				cloned := make(map[string]any, len(o.Specs)+4)
				for k, v := range o.Specs {
					cloned[k] = v
				}
				cloned["registration"] = regUSD
				if unitUSD == nil {
					if renNative := specFloat(o.Specs["renewal_native"]); renNative > 0 {
						renUSD := math.Round(renNative*rate*100) / 100
						unitUSD = &renUSD
						cloned["renewal"] = renUSD
						cloned["tco_3yr"] = math.Round((regUSD+renUSD*2.0)*100) / 100
					}
				}
				if trnNative := specFloat(o.Specs["transfer_native"]); trnNative > 0 {
					cloned["transfer"] = math.Round(trnNative*rate*100) / 100
				}
				specs = cloned
			}
		} else if normUSD == nil && !(o.Category == model.CategoryVPS && o.PriceBasis == "hour") {
			// Hourly VPS rates alone cannot establish a monthly price or billing cap.
			if rate, ok := fx[strings.ToUpper(o.Currency)]; ok && rate > 0 {
				v := calcMonthlyEquivalent(o.PriceAmount*rate, o.PriceBasis, o.BillingCycle)
				if v != nil {
					normUSD = v
				}
			}
		}

		// Compute $/GB RAM using live FX-normalized USD when connector left UnitMetricUSD unset (e.g., OVH Eco EUR)
		if unitUSD == nil && normUSD != nil && *normUSD > 0 && o.UnitMetricLabel == "$/GB RAM" {
			if ramVal := specFloat(specs["ram_gb"]); ramVal > 0 {
				v := math.Round((*normUSD/ramVal)*1000000) / 1000000
				unitUSD = &v
			}
		}

		specsJSON, err := json.Marshal(specs)
		if err != nil || len(specsJSON) == 0 {
			specsJSON = []byte("{}")
		}
		tags := o.Tags
		if tags == nil {
			tags = []string{}
		}

		prev, exists := existing[o.OfferKey]
		if !exists {
			var lastInStock *time.Time
			if o.StockStatus == model.StockInStock || o.StockStatus == model.StockLowStock {
				inStock++
				lastInStock = &now
			}
			var newID int64
			err := tx.QueryRow(ctx, `
				INSERT INTO offers (
					provider_slug, category, sub_category, offer_key, slug, title,
					region, datacenter, currency, price_amount, setup_fee, price_basis, billing_cycle,
					normalized_monthly_usd, unit_metric_usd, unit_metric_label,
					stock_status, pending_stock_status, is_ephemeral, is_active,
					source_url, specs, tags, first_seen_at, last_seen_at, last_in_stock_at, last_change_at, updated_at
				) VALUES (
					$1,$2,$3,$4,$5,$6,
					$7,$8,$9,$10,$11,$12,$13,
					$14,$15,$16,
					$17,'',$18,TRUE,
					$19,$20,$21,$22,$22,$23,$22,$22
				) RETURNING id
			`, src.Slug, o.Category, o.SubCategory, o.OfferKey, o.Slug, o.Title,
				o.Region, o.Datacenter, o.Currency, o.PriceAmount, o.SetupFee, o.PriceBasis, o.BillingCycle,
				normUSD, unitUSD, o.UnitMetricLabel,
				o.StockStatus, o.IsEphemeral,
				o.SourceURL, specsJSON, tags, now, lastInStock).Scan(&newID)
			if err != nil {
				return nil, fmt.Errorf("insert offer %s/%s: %w", src.Slug, o.OfferKey, err)
			}
			// Record initial 'new' event only if provider already had baseline data (prevents boot flood)
			if prevActive > 0 {
				if err := insertHistory(ctx, tx, newID, src.Slug, o.Category, "new", o.Currency, nil, o.PriceAmount, "", o.StockStatus, now); err != nil {
					return nil, err
				}
				changes++
			}
			continue
		}

		// Original-currency price delta (never triggered by FX drift)
		priceChanged := prev.currency == o.Currency && math.Abs(o.PriceAmount-prev.price) >= 0.000001
		eventType := ""
		effectiveStock := o.StockStatus
		nextPending := ""

		if priceChanged {
			if o.PriceAmount < prev.price {
				eventType = "price_drop"
			} else {
				eventType = "price_rise"
			}
		}

		// Double-confirmation for restocks on non-ephemeral sources to avoid flapping false positives
		if prev.stock == model.StockOutOfStock && (o.StockStatus == model.StockInStock || o.StockStatus == model.StockLowStock) {
			if src.Ephemeral || prev.pendingStock == model.StockInStock {
				effectiveStock = o.StockStatus
				nextPending = ""
				if eventType == "" {
					eventType = "restock"
				}
			} else {
				// First observation of restock: keep stock as previous until next fresh cycle confirms
				effectiveStock = prev.stock
				nextPending = model.StockInStock
				pendingRestocks++
			}
		} else if (prev.stock == model.StockInStock || prev.stock == model.StockLowStock) && o.StockStatus == model.StockOutOfStock {
			if eventType == "" {
				eventType = "out_of_stock"
			}
		}

		var lastInStock *time.Time
		if effectiveStock == model.StockInStock || effectiveStock == model.StockLowStock {
			inStock++
			lastInStock = &now
		}

		var changeAt *time.Time
		if eventType != "" {
			changeAt = &now
		}

		_, err = tx.Exec(ctx, `
			UPDATE offers SET
				sub_category = $2,
				slug = $3,
				title = $4,
				region = $5,
				datacenter = $6,
				currency = $7,
				price_amount = $8,
				setup_fee = $9,
				price_basis = $10,
				billing_cycle = $11,
				normalized_monthly_usd = $12,
				unit_metric_usd = $13,
				unit_metric_label = $14,
				stock_status = $15,
				pending_stock_status = $16,
				is_active = TRUE,
				source_url = $17,
				specs = $18,
				tags = $19,
				last_seen_at = $20,
				last_in_stock_at = COALESCE($21, last_in_stock_at),
				last_change_at = COALESCE($22, last_change_at),
				updated_at = $20
			WHERE id = $1
		`, prev.id, o.SubCategory, o.Slug, o.Title, o.Region, o.Datacenter,
			o.Currency, o.PriceAmount, o.SetupFee, o.PriceBasis, o.BillingCycle,
			normUSD, unitUSD, o.UnitMetricLabel,
			effectiveStock, nextPending, o.SourceURL, specsJSON, tags, now, lastInStock, changeAt)
		if err != nil {
			return nil, fmt.Errorf("update offer %d: %w", prev.id, err)
		}

		if eventType != "" {
			oldP := prev.price
			if err := insertHistory(ctx, tx, prev.id, src.Slug, o.Category, eventType, o.Currency, &oldP, o.PriceAmount, prev.stock, effectiveStock, now); err != nil {
				return nil, err
			}
			changes++
		}
	}

	// Mark disappeared offers as inactive/removed (never infer "sold out" for auctions, just departed)
	for key, prev := range existing {
		if !prev.isActive {
			continue
		}
		if _, ok := seen[key]; !ok {
			_, err := tx.Exec(ctx, `
				UPDATE offers SET is_active = FALSE, stock_status = 'removed', updated_at = $2
				WHERE id = $1
			`, prev.id, now)
			if err != nil {
				return nil, err
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	summary.InStockCount = inStock
	summary.ChangesCount = changes
	summary.PendingRestockCount = pendingRestocks
	return summary, nil
}

func insertHistory(ctx context.Context, tx pgx.Tx, offerID int64, provider, category, eventType, currency string, oldPrice *float64, newPrice float64, oldStock, newStock string, at time.Time) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO offer_history (
			offer_id, provider_slug, category, event_type, currency, old_price, new_price, old_stock, new_stock, recorded_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
	`, offerID, provider, category, eventType, currency, oldPrice, newPrice, oldStock, newStock, at)
	return err
}

func (s *Store) RecordScanRun(ctx context.Context, run model.ScanRun, nextRunAt time.Time) (int, int, error) {
	var prevFailures int
	_ = s.pool.QueryRow(ctx, `SELECT consecutive_failures FROM providers WHERE slug = $1`, run.ProviderSlug).Scan(&prevFailures)

	_, err := s.pool.Exec(ctx, `
		INSERT INTO scan_runs (
			provider_slug, started_at, finished_at, duration_ms, status, http_status,
			fetched_count, in_stock_count, changes_count, source_version, error_code, error_message
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
	`, run.ProviderSlug, run.StartedAt, run.FinishedAt, run.DurationMS, run.Status, run.HTTPStatus,
		run.FetchedCount, run.InStockCount, run.ChangesCount, run.SourceVersion, run.ErrorCode, run.ErrorMessage)
	if err != nil {
		return prevFailures, prevFailures, err
	}

	newFailures := 0
	if run.Status == "ok" {
		_, err = s.pool.Exec(ctx, `
			UPDATE providers SET
				consecutive_failures = 0,
				last_status = 'ok',
				last_error = '',
				last_source_version = $2,
				last_offer_count = $3,
				last_run_at = $4,
				last_success_at = $4,
				next_run_at = $5,
				updated_at = NOW()
			WHERE slug = $1
		`, run.ProviderSlug, run.SourceVersion, run.FetchedCount, run.FinishedAt, nextRunAt)
	} else {
		newFailures = prevFailures + 1
		_, err = s.pool.Exec(ctx, `
			UPDATE providers SET
				consecutive_failures = $2,
				last_status = $3,
				last_error = $4,
				last_run_at = $5,
				next_run_at = $6,
				updated_at = NOW()
			WHERE slug = $1
		`, run.ProviderSlug, newFailures, run.Status, run.ErrorMessage, run.FinishedAt, nextRunAt)
	}
	if err != nil {
		return prevFailures, newFailures, err
	}

	// Keep scan_runs and ephemeral auction history compact on 2C2G
	_, _ = s.pool.Exec(ctx, `DELETE FROM scan_runs WHERE started_at < NOW() - INTERVAL '7 days'`)
	_, _ = s.pool.Exec(ctx, `DELETE FROM offers WHERE is_ephemeral = TRUE AND is_active = FALSE AND updated_at < NOW() - INTERVAL '14 days'`)
	_, _ = s.pool.Exec(ctx, `DELETE FROM offer_history WHERE provider_slug = 'hetzner_auction' AND recorded_at < NOW() - INTERVAL '14 days'`)
	return prevFailures, newFailures, nil
}

func (s *Store) ShouldSendAlert(ctx context.Context, providerSlug, alertType string, cooldownHours int) bool {
	var count int
	err := s.pool.QueryRow(ctx, `
		SELECT count(*) FROM alert_events
		WHERE provider_slug = $1 AND alert_type = $2
		  AND sent_at > NOW() - ($3::int * INTERVAL '1 hour')
	`, providerSlug, alertType, cooldownHours).Scan(&count)
	if err != nil {
		return true
	}
	return count == 0
}

func (s *Store) RecordAlertEvent(ctx context.Context, providerSlug, alertType, severity, subject, body string, sentOK bool, errMsg string) {
	_, _ = s.pool.Exec(ctx, `
		INSERT INTO alert_events (provider_slug, alert_type, severity, subject, body, sent_ok, error_message, sent_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
	`, providerSlug, alertType, severity, subject, body, sentOK, errMsg)
}

func (s *Store) GetMeta(ctx context.Context, schedulerMode string) (*model.MetaResponse, error) {
	meta := &model.MetaResponse{
		Service:       "CloudTape",
		GeneratedAt:   time.Now().UTC(),
		SchedulerMode: schedulerMode,
	}
	_ = s.pool.QueryRow(ctx, `
		SELECT
			count(*) FILTER (WHERE is_active),
			count(*) FILTER (WHERE is_active AND stock_status IN ('in_stock', 'low_stock')),
			count(*) FILTER (WHERE is_active AND is_ephemeral),
			max(last_seen_at)
		FROM offers
	`).Scan(&meta.TotalOffers, &meta.InStockOffers, &meta.LiveAuctions, &meta.LastUpdatedAt)

	_ = s.pool.QueryRow(ctx, `
		SELECT count(*) FROM offer_history WHERE recorded_at > NOW() - INTERVAL '24 hours'
	`).Scan(&meta.RecentChanges)

	meta.FXRates, _ = s.GetFXRates(ctx)

	rows, err := s.pool.Query(ctx, `
		SELECT p.category,
		       count(DISTINCT p.slug) FILTER (WHERE p.enabled),
		       count(o.id) FILTER (WHERE o.is_active),
		       count(o.id) FILTER (WHERE o.is_active AND o.stock_status IN ('in_stock', 'low_stock'))
		FROM providers p
		LEFT JOIN offers o ON o.provider_slug = p.slug
		GROUP BY p.category
		ORDER BY CASE p.category WHEN 'vps' THEN 1 WHEN 'ai' THEN 2 WHEN 'esim' THEN 3 ELSE 4 END
	`)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var cs model.CategorySummary
			if err := rows.Scan(&cs.Category, &cs.Providers, &cs.TotalOffers, &cs.InStockCount); err == nil {
				meta.Categories = append(meta.Categories, cs)
			}
		}
	}
	return meta, nil
}

func (s *Store) QueryOffers(ctx context.Context, f OfferFilter) ([]model.Offer, int, error) {
	if f.Limit <= 0 || f.Limit > 250 {
		f.Limit = 50
	}
	if f.Offset < 0 {
		f.Offset = 0
	}

	where := []string{"o.is_active = TRUE"}
	args := []any{}
	idx := 1

	if len(f.IDs) > 0 {
		where = append(where, fmt.Sprintf("o.id = ANY($%d)", idx))
		args = append(args, f.IDs)
		idx++
	}

	if f.Category != "" && f.Category != "all" {
		where = append(where, fmt.Sprintf("o.category = $%d", idx))
		args = append(args, f.Category)
		idx++
	}
	switch strings.ToLower(strings.TrimSpace(f.SubCategory)) {
	case "", "all":
	case "vps_only":
		where = append(where, "o.sub_category NOT IN ('auction', 'dedicated', 'dedicated-eco')")
	case "dedicated":
		where = append(where, "o.sub_category IN ('auction', 'dedicated', 'dedicated-eco')")
	case "infra":
		where = append(where, "o.sub_category <> 'domain'")
	default:
		where = append(where, fmt.Sprintf("LOWER(o.sub_category) = LOWER($%d)", idx))
		args = append(args, strings.TrimSpace(f.SubCategory))
		idx++
	}
	if f.Provider != "" {
		where = append(where, fmt.Sprintf("o.provider_slug = $%d", idx))
		args = append(args, f.Provider)
		idx++
	}
	if f.Region != "" && f.Region != "all" {
		rawRegs := strings.Split(f.Region, ",")
		regs := make([]string, 0, len(rawRegs))
		for _, r := range rawRegs {
			if clean := strings.ToLower(strings.TrimSpace(r)); clean != "" && clean != "all" {
				regs = append(regs, clean)
			}
		}
		if len(regs) == 1 {
			where = append(where, fmt.Sprintf("LOWER(o.region) = $%d", idx))
			args = append(args, regs[0])
			idx++
		} else if len(regs) > 1 {
			where = append(where, fmt.Sprintf("LOWER(o.region) = ANY($%d)", idx))
			args = append(args, regs)
			idx++
		}
	}
	if f.Stock == "in_stock" {
		where = append(where, "o.stock_status IN ('in_stock', 'low_stock')")
	}
	if f.BillingCycle != "" && f.BillingCycle != "all" {
		where = append(where, fmt.Sprintf("LOWER(o.billing_cycle) = LOWER($%d)", idx))
		args = append(args, f.BillingCycle)
		idx++
	}
	var parsed ParsedSearch
	if strings.TrimSpace(f.Query) != "" {
		parsed = ParseSearchQuery(f.Query, f.Category, f.SubCategory)
		// Apply lightweight inferred intents only when caller did not explicitly set those filters.
		if f.MaxUSD == nil && parsed.InferredMax != nil {
			f.MaxUSD = parsed.InferredMax
		}
		if f.MinCPU == nil && parsed.InferredCPU != nil {
			f.MinCPU = parsed.InferredCPU
		}
		if f.GPUCount == nil && parsed.InferredGPU != nil {
			f.GPUCount = parsed.InferredGPU
		}
		if f.MinDataGB == nil && parsed.InferredData != nil {
			f.MinDataGB = parsed.InferredData
		}
		if f.MinDays == nil && parsed.InferredDays != nil {
			f.MinDays = parsed.InferredDays
		}
		if f.MinCtxK == nil && parsed.InferredCtxK != nil {
			f.MinCtxK = parsed.InferredCtxK
		}
		if parsed.InferredRAM != nil {
			if f.SubCategory == "gpu-cloud" || parsed.BoostSubCat == "gpu-cloud" {
				if f.MinVRAMGB == nil {
					f.MinVRAMGB = parsed.InferredRAM
				}
			} else if f.MinRAMGB == nil {
				f.MinRAMGB = parsed.InferredRAM
			}
		}
		if parsed.WantNVMe {
			f.NVMeOnly = true
		}
		if parsed.WantRoute {
			f.RouteOnly = true
		}
		if parsed.WantNoSetup {
			f.NoSetupFee = true
		}
		if parsed.WantOpen {
			f.OpenWeightOnly = true
		}
		if parsed.WantCache {
			f.HasCacheOnly = true
		}
		if parsed.WantSMS {
			f.SMSOnly = true
		}
		if parsed.WantFree && !f.HideFree {
			f.FreeOnly = true
		}
		if parsed.WantB2C && f.ChannelType == "" {
			f.ChannelType = "b2c"
		}
		if parsed.WantNoIPv6 {
			f.ExcludeIPv6Only = true
		}

		// Expression matches idx_offers_search_blob_trgm exactly so PostgreSQL GIN trigram index is usable.
		offerSearchBlob := `lower(o.title || ' ' || o.provider_slug || ' ' || o.offer_key || ' ' || o.datacenter || ' ' || o.region || ' ' || COALESCE(o.specs->>'cpu','') || ' ' || COALESCE(o.specs->>'gpu_type','') || ' ' || COALESCE(o.specs->>'tld','') || ' ' || COALESCE(o.specs->>'route','') || ' ' || COALESCE(o.specs->>'location','') || ' ' || COALESCE(o.specs->>'operators','') || ' ' || COALESCE(o.specs->>'model_id','') || ' ' || COALESCE(o.specs->>'disk_summary','') || ' ' || COALESCE(o.specs->>'cloud','') || ' ' || COALESCE(o.specs->>'engine',''))`

		for _, tk := range parsed.Tokens {
			var parts []string
			parts = append(parts, fmt.Sprintf("%s LIKE ANY($%d)", offerSearchBlob, idx))
			parts = append(parts, fmt.Sprintf("lower(p.name) LIKE ANY($%d)", idx))
			parts = append(parts, fmt.Sprintf("lower(COALESCE(array_to_string(o.tags, ' '),'')) LIKE ANY($%d)", idx))
			args = append(args, tk.Patterns)
			idx++

			if tk.Region != "" {
				parts = append(parts, fmt.Sprintf("o.region = $%d", idx))
				args = append(args, tk.Region)
				idx++
			}
			if s.hasTrgm && tk.Fuzzy {
				// Use GIN-indexable <% operator on indexed lower(title) / lower(p.name) for typo recovery.
				parts = append(parts, fmt.Sprintf("$%d <%% lower(o.title)", idx))
				parts = append(parts, fmt.Sprintf("$%d <%% lower(p.name)", idx))
				args = append(args, tk.Raw)
				idx++
			}
			where = append(where, "("+strings.Join(parts, " OR ")+")")
		}
	}
	numSpec := func(key string) string {
		return fmt.Sprintf("CASE WHEN (o.specs->>'%s') ~ '^[0-9]+(\\.[0-9]+)?$' THEN (o.specs->>'%s')::numeric ELSE 0 END", key, key)
	}
	if f.MaxUSD != nil {
		where = append(where, fmt.Sprintf(`(CASE
			WHEN o.sub_category = 'domain' THEN COALESCE(NULLIF(%s, 0), o.price_amount)
			WHEN o.sub_category = 'llm-api' THEN o.price_amount
			ELSE o.normalized_monthly_usd
		END) <= $%d`, numSpec("renewal"), idx))
		args = append(args, *f.MaxUSD)
		idx++
	}
	if f.FreeOnly {
		where = append(where, fmt.Sprintf("o.price_amount = 0 AND %s = 0", numSpec("input_per_1m")))
	}
	if f.HideFree {
		where = append(where, fmt.Sprintf("NOT (o.price_amount = 0 AND %s = 0)", numSpec("input_per_1m")))
	}
	if f.ExcludeIPv6Only {
		where = append(where, "NOT ('ipv6-only' = ANY(o.tags)) AND COALESCE(o.specs->>'ipv6_only','false') <> 'true' AND LOWER(o.offer_key) NOT LIKE '%-v6:%'")
	}
	if f.NVMeOnly {
		where = append(where, "(COALESCE(o.specs->>'has_nvme','false') = 'true' OR o.title ILIKE '%nvme%' OR COALESCE(o.specs->>'disk_summary','') ILIKE '%nvme%')")
	}
	if f.RouteOnly {
		where = append(where, "COALESCE(o.specs->>'route','') NOT IN ('', 'Standard KVM')")
	}
	if f.NoSetupFee {
		where = append(where, "o.setup_fee = 0 AND COALESCE(o.specs->>'setup_fee_unknown','false') <> 'true'")
	}
	if f.OpenWeightOnly {
		where = append(where, "COALESCE(o.specs->>'is_open_weight','false') = 'true'")
	}
	if f.HasCacheOnly {
		where = append(where, fmt.Sprintf("%s > 0", numSpec("cache_read_1m")))
	}
	if f.SMSOnly {
		where = append(where, "(LOWER(COALESCE(o.specs->>'sms','')) = 'yes' OR 'sms' = ANY(o.tags))")
	}
	switch strings.ToLower(strings.TrimSpace(f.ChannelType)) {
	case "b2c":
		where = append(where, "o.provider_slug <> 'esimaccess' AND NOT ('b2b-wholesale' = ANY(o.tags))")
	case "b2b":
		where = append(where, "(o.provider_slug = 'esimaccess' OR 'b2b-wholesale' = ANY(o.tags))")
	}
	if f.MinCPU != nil && *f.MinCPU > 0 {
		where = append(where, fmt.Sprintf("GREATEST(%s, %s) >= $%d", numSpec("vcpu"), numSpec("cpu_cores"), idx))
		args = append(args, *f.MinCPU)
		idx++
	}
	if f.MinRAMGB != nil && *f.MinRAMGB > 0 {
		where = append(where, fmt.Sprintf("%s >= $%d", numSpec("ram_gb"), idx))
		args = append(args, *f.MinRAMGB)
		idx++
	}
	if f.MinDiskGB != nil && *f.MinDiskGB > 0 {
		where = append(where, fmt.Sprintf("%s >= $%d", numSpec("disk_gb"), idx))
		args = append(args, *f.MinDiskGB)
		idx++
	}
	if f.MinCtxK != nil && *f.MinCtxK > 0 {
		where = append(where, fmt.Sprintf("%s >= $%d", numSpec("context_length"), idx))
		args = append(args, *f.MinCtxK*1000)
		idx++
	}
	if f.MinVRAMGB != nil && *f.MinVRAMGB > 0 {
		where = append(where, fmt.Sprintf("%s >= $%d", numSpec("vram_gb"), idx))
		args = append(args, *f.MinVRAMGB)
		idx++
	}
	if f.GPUCount != nil && *f.GPUCount > 0 {
		where = append(where, fmt.Sprintf("%s = $%d", numSpec("num_gpus"), idx))
		args = append(args, *f.GPUCount)
		idx++
	}
	if f.MinDataGB != nil && *f.MinDataGB > 0 {
		where = append(where, fmt.Sprintf("%s >= $%d", numSpec("data_gb"), idx))
		args = append(args, *f.MinDataGB)
		idx++
	}
	if f.MinDays != nil && *f.MinDays > 0 {
		where = append(where, fmt.Sprintf("%s >= $%d", numSpec("days"), idx))
		args = append(args, *f.MinDays)
		idx++
	}

	whereSQL := strings.Join(where, " AND ")

	skuExpr := skuExprSQL

	var total int
	countSQL := `SELECT count(*) FROM offers o JOIN providers p ON p.slug = o.provider_slug WHERE ` + whereSQL
	if f.GroupSKU {
		countSQL = fmt.Sprintf(`SELECT count(DISTINCT %s) FROM offers o JOIN providers p ON p.slug = o.provider_slug WHERE %s`, skuExpr, whereSQL)
	}
	if err := s.pool.QueryRow(ctx, countSQL, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	// Compute weighted relevance score when Query is present and relevance ranking is requested (or default on search).
	useRelevance := parsed.Raw != "" && (f.Sort == "relevance" || f.Sort == "")
	relevanceExpr := "0"
	if useRelevance {
		rawLower := strings.ToLower(parsed.Raw)
		var scoreTerms []string
		scoreTerms = append(scoreTerms, "CASE WHEN o.stock_status IN ('in_stock','low_stock') THEN 15 ELSE 0 END")

		if parsed.ExactTLD != "" {
			scoreTerms = append(scoreTerms, fmt.Sprintf("CASE WHEN lower(COALESCE(o.specs->>'tld','')) = $%d THEN 240 ELSE 0 END", idx))
			args = append(args, parsed.ExactTLD)
			idx++
		}

		scoreTerms = append(scoreTerms, fmt.Sprintf("CASE WHEN lower(o.title) = $%d OR lower(p.name) = $%d OR lower(o.provider_slug) = $%d OR lower(COALESCE(o.specs->>'model_id','')) = $%d THEN 160 ELSE 0 END", idx, idx, idx, idx))
		args = append(args, rawLower)
		idx++

		scoreTerms = append(scoreTerms, fmt.Sprintf("CASE WHEN lower(o.title) LIKE $%d THEN 90 ELSE 0 END", idx))
		args = append(args, rawLower+"%")
		idx++

		scoreTerms = append(scoreTerms, fmt.Sprintf("CASE WHEN lower(o.title) LIKE $%d THEN 60 ELSE 0 END", idx))
		args = append(args, "%"+rawLower+"%")
		idx++

		for _, tk := range parsed.Tokens {
			scoreTerms = append(scoreTerms, fmt.Sprintf("CASE WHEN lower(o.title) LIKE ANY($%d) THEN 35 ELSE 0 END", idx))
			args = append(args, tk.Patterns)
			idx++
			scoreTerms = append(scoreTerms, fmt.Sprintf("CASE WHEN lower(p.name || ' ' || o.datacenter || ' ' || COALESCE(o.specs->>'route','') || ' ' || COALESCE(o.specs->>'gpu_type','')) LIKE ANY($%d) THEN 20 ELSE 0 END", idx))
			args = append(args, tk.Patterns)
			idx++
		}

		if f.Category == "" {
			if parsed.BoostSubCat != "" {
				scoreTerms = append(scoreTerms, fmt.Sprintf("CASE WHEN o.sub_category = $%d THEN 45 ELSE 0 END", idx))
				args = append(args, parsed.BoostSubCat)
				idx++
			} else if parsed.BoostCat != "" {
				scoreTerms = append(scoreTerms, fmt.Sprintf("CASE WHEN o.category = $%d THEN 35 ELSE 0 END", idx))
				args = append(args, parsed.BoostCat)
				idx++
			}
			if !parsed.WantFree {
				scoreTerms = append(scoreTerms, fmt.Sprintf("CASE WHEN o.price_amount = 0 AND %s = 0 THEN -10 ELSE 0 END", numSpec("input_per_1m")))
			}
			if parsed.BoostCat != "esim" {
				scoreTerms = append(scoreTerms, "CASE WHEN 'b2b-wholesale' = ANY(o.tags) THEN -12 ELSE 0 END")
			}
		}

		if s.hasTrgm && !hasAnyCJK(rawLower) && len(rawLower) >= 3 {
			scoreTerms = append(scoreTerms, fmt.Sprintf("ROUND(word_similarity($%d, lower(o.title || ' ' || p.name)) * 40)::int", idx))
			args = append(args, rawLower)
			idx++
		}

		relevanceExpr = "(" + strings.Join(scoreTerms, " + ") + ")"
	}

	orderSQL := "CASE WHEN o.stock_status IN ('in_stock','low_stock') THEN 0 ELSE 1 END, o.normalized_monthly_usd ASC NULLS LAST, o.price_amount ASC"
	switch f.Sort {
	case "relevance":
		orderSQL = "o.relevance_score DESC, CASE WHEN o.stock_status IN ('in_stock','low_stock') THEN 0 ELSE 1 END, o.normalized_monthly_usd ASC NULLS LAST, o.price_amount ASC"
	case "price_desc":
		orderSQL = "o.normalized_monthly_usd DESC NULLS LAST, o.price_amount DESC"
	case "unit_asc":
		orderSQL = "CASE WHEN o.stock_status IN ('in_stock','low_stock') THEN 0 ELSE 1 END, o.unit_metric_usd ASC NULLS LAST, o.normalized_monthly_usd ASC NULLS LAST"
	case "updated_desc":
		orderSQL = "o.last_seen_at DESC, o.id DESC"
	case "ram_desc":
		orderSQL = fmt.Sprintf("CASE WHEN o.stock_status IN ('in_stock','low_stock') THEN 0 ELSE 1 END, %s DESC, o.normalized_monthly_usd ASC NULLS LAST", numSpec("ram_gb"))
	case "disk_desc":
		orderSQL = fmt.Sprintf("CASE WHEN o.stock_status IN ('in_stock','low_stock') THEN 0 ELSE 1 END, %s DESC, o.normalized_monthly_usd ASC NULLS LAST", numSpec("disk_gb"))
	case "vram_desc":
		orderSQL = fmt.Sprintf("CASE WHEN o.stock_status IN ('in_stock','low_stock') THEN 0 ELSE 1 END, %s DESC, o.normalized_monthly_usd ASC NULLS LAST", numSpec("vram_gb"))
	case "renewal_asc":
		orderSQL = fmt.Sprintf("CASE WHEN %s > 0 THEN 0 ELSE 1 END, %s ASC, o.price_amount ASC", numSpec("renewal"), numSpec("renewal"))
	case "tco3_asc":
		orderSQL = fmt.Sprintf("CASE WHEN %s > 0 THEN 0 ELSE 1 END, %s ASC, o.price_amount ASC", numSpec("tco_3yr"), numSpec("tco_3yr"))
	case "input_asc":
		orderSQL = fmt.Sprintf("%s ASC, o.price_amount ASC", numSpec("input_per_1m"))
	case "output_asc":
		orderSQL = fmt.Sprintf("%s ASC, o.normalized_monthly_usd ASC NULLS LAST", numSpec("output_per_1m"))
	case "ctx_desc":
		orderSQL = fmt.Sprintf("%s DESC, o.normalized_monthly_usd ASC NULLS LAST", numSpec("context_length"))
	default:
		if useRelevance {
			orderSQL = "o.relevance_score DESC, CASE WHEN o.stock_status IN ('in_stock','low_stock') THEN 0 ELSE 1 END, o.normalized_monthly_usd ASC NULLS LAST, o.price_amount ASC"
		}
	}

	if !useRelevance && parsed.ExactTLD != "" {
		orderSQL = fmt.Sprintf("CASE WHEN lower(COALESCE(o.specs->>'tld','')) = $%d THEN 0 ELSE 1 END, %s", idx, orderSQL)
		args = append(args, parsed.ExactTLD)
		idx++
	}

	var listSQL string
	if f.GroupSKU {
		listSQL = fmt.Sprintf(`
			WITH filtered AS (
				SELECT o.*, p.name AS provider_name, (%s) AS sku_key, (%s) AS relevance_score
				FROM offers o
				JOIN providers p ON p.slug = o.provider_slug
				WHERE %s
			),
			agg AS (
				SELECT sku_key,
				       count(*)::int AS sku_count,
				       COALESCE(jsonb_agg(DISTINCT datacenter) FILTER (WHERE datacenter <> '' AND stock_status IN ('in_stock', 'low_stock')), '[]'::jsonb) AS sku_dcs,
				       COALESCE(jsonb_agg(DISTINCT billing_cycle) FILTER (WHERE billing_cycle <> ''), '[]'::jsonb) AS sku_cycles
				FROM filtered
				GROUP BY sku_key
			),
			dedup AS (
				SELECT DISTINCT ON (f.sku_key)
				       f.id, f.provider_slug, f.provider_name, f.category, f.sub_category, f.offer_key, f.slug, f.title,
				       f.region, f.datacenter, f.currency, f.price_amount, f.setup_fee,
				       f.price_basis, f.billing_cycle, f.normalized_monthly_usd, f.unit_metric_usd,
				       f.unit_metric_label, f.stock_status, f.is_ephemeral, f.is_active, f.source_url,
				       (f.specs || jsonb_build_object('sku_count', a.sku_count, 'sku_dcs', a.sku_dcs, 'sku_cycles', a.sku_cycles)) AS specs,
				       f.tags, f.first_seen_at, f.last_seen_at, f.last_in_stock_at, f.last_change_at, f.relevance_score
				FROM filtered f
				JOIN agg a ON a.sku_key = f.sku_key
				ORDER BY f.sku_key,
				         f.relevance_score DESC,
				         CASE WHEN f.stock_status IN ('in_stock','low_stock') THEN 0 ELSE 1 END,
				         f.normalized_monthly_usd ASC NULLS LAST,
				         f.price_amount ASC,
				         f.id ASC
			)
			SELECT o.id, o.provider_slug, o.provider_name, o.category, o.sub_category, o.offer_key, o.slug, o.title,
			       o.region, o.datacenter, o.currency, o.price_amount::float8, o.setup_fee::float8,
			       o.price_basis, o.billing_cycle, o.normalized_monthly_usd::float8, o.unit_metric_usd::float8,
			       o.unit_metric_label, o.stock_status, o.is_ephemeral, o.is_active, o.source_url,
			       o.specs, o.tags, o.first_seen_at, o.last_seen_at, o.last_in_stock_at, o.last_change_at
			FROM dedup o
			ORDER BY %s
			LIMIT $%d OFFSET $%d
		`, skuExpr, relevanceExpr, whereSQL, orderSQL, idx, idx+1)
	} else {
		listSQL = fmt.Sprintf(`
			WITH scored AS (
				SELECT o.*, p.name AS provider_name, (%s) AS relevance_score
				FROM offers o
				JOIN providers p ON p.slug = o.provider_slug
				WHERE %s
			)
			SELECT o.id, o.provider_slug, o.provider_name, o.category, o.sub_category, o.offer_key, o.slug, o.title,
			       o.region, o.datacenter, o.currency, o.price_amount::float8, o.setup_fee::float8,
			       o.price_basis, o.billing_cycle, o.normalized_monthly_usd::float8, o.unit_metric_usd::float8,
			       o.unit_metric_label, o.stock_status, o.is_ephemeral, o.is_active, o.source_url,
			       o.specs, o.tags, o.first_seen_at, o.last_seen_at, o.last_in_stock_at, o.last_change_at
			FROM scored o
			ORDER BY %s
			LIMIT $%d OFFSET $%d
		`, relevanceExpr, whereSQL, orderSQL, idx, idx+1)
	}
	args = append(args, f.Limit, f.Offset)

	rows, err := s.pool.Query(ctx, listSQL, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var items []model.Offer
	for rows.Next() {
		o, err := scanOffer(rows)
		if err != nil {
			return nil, 0, err
		}
		items = append(items, o)
	}
	if items == nil {
		items = []model.Offer{}
	}
	return items, total, nil
}

func (s *Store) GetAuctions(ctx context.Context, limit int) ([]model.Offer, error) {
	if limit <= 0 || limit > 250 {
		limit = 150
	}
	rows, err := s.pool.Query(ctx, `
		SELECT o.id, o.provider_slug, p.name, o.category, o.sub_category, o.offer_key, o.slug, o.title,
		       o.region, o.datacenter, o.currency, o.price_amount::float8, o.setup_fee::float8,
		       o.price_basis, o.billing_cycle, o.normalized_monthly_usd::float8, o.unit_metric_usd::float8,
		       o.unit_metric_label, o.stock_status, o.is_ephemeral, o.is_active, o.source_url,
		       o.specs, o.tags, o.first_seen_at, o.last_seen_at, o.last_in_stock_at, o.last_change_at
		FROM offers o
		JOIN providers p ON p.slug = o.provider_slug
		WHERE o.is_active = TRUE AND o.is_ephemeral = TRUE
		ORDER BY o.normalized_monthly_usd ASC NULLS LAST, o.price_amount ASC
		LIMIT $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.Offer{}
	for rows.Next() {
		o, err := scanOffer(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, o)
	}
	return out, nil
}

func (s *Store) GetOffersByIDs(ctx context.Context, ids []int64) ([]model.Offer, error) {
	if len(ids) == 0 {
		return []model.Offer{}, nil
	}
	if len(ids) > 8 {
		ids = ids[:8]
	}
	rows, err := s.pool.Query(ctx, `
		SELECT o.id, o.provider_slug, p.name, o.category, o.sub_category, o.offer_key, o.slug, o.title,
		       o.region, o.datacenter, o.currency, o.price_amount::float8, o.setup_fee::float8,
		       o.price_basis, o.billing_cycle, o.normalized_monthly_usd::float8, o.unit_metric_usd::float8,
		       o.unit_metric_label, o.stock_status, o.is_ephemeral, o.is_active, o.source_url,
		       o.specs, o.tags, o.first_seen_at, o.last_seen_at, o.last_in_stock_at, o.last_change_at
		FROM offers o
		JOIN providers p ON p.slug = o.provider_slug
		WHERE o.id = ANY($1)
	`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byID := make(map[int64]model.Offer, len(ids))
	for rows.Next() {
		o, err := scanOffer(rows)
		if err != nil {
			return nil, err
		}
		byID[o.ID] = o
	}
	out := make([]model.Offer, 0, len(byID))
	for _, id := range ids {
		if o, ok := byID[id]; ok {
			out = append(out, o)
		}
	}
	return out, nil
}

// OfferHistoryStat summarizes recorded price range & change count for side-by-side comparison.
type OfferHistoryStat struct {
	MinPrice float64 `json:"min_price"`
	MaxPrice float64 `json:"max_price"`
	Events   int     `json:"events"`
}

func (s *Store) GetOfferHistoryStats(ctx context.Context, ids []int64) (map[int64]OfferHistoryStat, error) {
	out := make(map[int64]OfferHistoryStat, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, `
		SELECT offer_id, MIN(new_price)::float8, MAX(new_price)::float8, COUNT(*)::int
		FROM offer_history
		WHERE offer_id = ANY($1) AND new_price > 0
		GROUP BY offer_id
	`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var oid int64
		var st OfferHistoryStat
		if err := rows.Scan(&oid, &st.MinPrice, &st.MaxPrice, &st.Events); err != nil {
			return nil, err
		}
		out[oid] = st
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *Store) GetOfferByID(ctx context.Context, id int64) (*model.Offer, []model.OfferHistory, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT o.id, o.provider_slug, p.name, o.category, o.sub_category, o.offer_key, o.slug, o.title,
		       o.region, o.datacenter, o.currency, o.price_amount::float8, o.setup_fee::float8,
		       o.price_basis, o.billing_cycle, o.normalized_monthly_usd::float8, o.unit_metric_usd::float8,
		       o.unit_metric_label, o.stock_status, o.is_ephemeral, o.is_active, o.source_url,
		       o.specs, o.tags, o.first_seen_at, o.last_seen_at, o.last_in_stock_at, o.last_change_at
		FROM offers o
		JOIN providers p ON p.slug = o.provider_slug
		WHERE o.id = $1
	`, id)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	if !rows.Next() {
		return nil, nil, pgx.ErrNoRows
	}
	o, err := scanOffer(rows)
	if err != nil {
		return nil, nil, err
	}
	rows.Close()

	hRows, err := s.pool.Query(ctx, `
		SELECT id, offer_id, provider_slug, category, event_type, currency,
		       old_price::float8, new_price::float8, old_stock, new_stock, recorded_at
		FROM offer_history
		WHERE offer_id = $1
		ORDER BY recorded_at DESC
		LIMIT 60
	`, id)
	if err != nil {
		return &o, nil, err
	}
	defer hRows.Close()
	history := []model.OfferHistory{}
	for hRows.Next() {
		var h model.OfferHistory
		if err := hRows.Scan(&h.ID, &h.OfferID, &h.ProviderSlug, &h.Category, &h.EventType, &h.Currency,
			&h.OldPrice, &h.NewPrice, &h.OldStock, &h.NewStock, &h.RecordedAt); err == nil {
			history = append(history, h)
		}
	}
	return &o, history, nil
}

func (s *Store) GetOfferByProviderSlug(ctx context.Context, providerSlug, offerSlug string) (*model.Offer, []model.OfferHistory, error) {
	var id int64
	err := s.pool.QueryRow(ctx, `
		SELECT id FROM offers
		WHERE provider_slug = $1 AND (
			slug = $2 OR offer_key = $2 OR
			($1 = 'ovh_eco' AND specs->>'legacy_slug' = $2)
		)
		ORDER BY is_active DESC, (slug = $2 OR offer_key = $2) DESC, price_amount, id
		LIMIT 1
	`, providerSlug, offerSlug).Scan(&id)
	if err != nil {
		return nil, nil, err
	}
	return s.GetOfferByID(ctx, id)
}

const skuExprSQL = `CASE o.provider_slug
		WHEN 'bandwagonhost' THEN o.provider_slug || ':' || COALESCE(NULLIF(o.specs->>'product_id',''), o.title)
		WHEN 'vultr' THEN o.provider_slug || ':' || COALESCE(NULLIF(o.specs->>'plan_id',''), o.title)
		WHEN 'linode' THEN o.provider_slug || ':' || COALESCE(NULLIF(o.specs->>'plan_id',''), o.title)
		WHEN 'lightsail' THEN o.provider_slug || ':' || COALESCE(NULLIF(o.specs->>'plan_id',''), o.title)
		WHEN 'scaleway' THEN o.provider_slug || ':' || COALESCE(NULLIF(o.specs->>'plan_id',''), o.title)
		WHEN 'verda_vps' THEN o.provider_slug || ':' || COALESCE(NULLIF(o.specs->>'plan_id',''), o.title)
		WHEN 'ovh_vps' THEN o.provider_slug || ':' || COALESCE(NULLIF(o.specs->>'plan_code',''), o.title)
		WHEN 'ovh_eco' THEN o.provider_slug || ':' || COALESCE(NULLIF(o.specs->>'plan_code',''), o.title) || ':' || COALESCE(o.specs->>'ram_raw','') || ':' || COALESCE(o.specs->>'disk_summary','')
		ELSE o.provider_slug || ':' || o.offer_key
	END`

func specFloat(v any) float64 {
	switch x := v.(type) {
	case float64:
		return x
	case int:
		return float64(x)
	case int64:
		return float64(x)
	default:
		return 0
	}
}

func (s *Store) GetOfferVariants(ctx context.Context, offer *model.Offer) ([]model.Offer, error) {
	if offer == nil || offer.IsEphemeral || offer.Category != model.CategoryVPS {
		return []model.Offer{}, nil
	}
	q := fmt.Sprintf(`
		WITH target AS (
			SELECT (%s) AS sku_key
			FROM offers o
			WHERE o.id = $1
		)
		SELECT o.id, o.provider_slug, p.name, o.category, o.sub_category, o.offer_key, o.slug, o.title,
		       o.region, o.datacenter, o.currency, o.price_amount::float8, o.setup_fee::float8,
		       o.price_basis, o.billing_cycle, o.normalized_monthly_usd::float8, o.unit_metric_usd::float8,
		       o.unit_metric_label, o.stock_status, o.is_ephemeral, o.is_active, o.source_url,
		       o.specs, o.tags, o.first_seen_at, o.last_seen_at, o.last_in_stock_at, o.last_change_at
		FROM offers o
		JOIN providers p ON p.slug = o.provider_slug
		JOIN target t ON (%s) = t.sku_key
		WHERE o.is_active = TRUE AND o.provider_slug = $2
		ORDER BY CASE WHEN o.stock_status IN ('in_stock','low_stock') THEN 0 ELSE 1 END,
		         o.normalized_monthly_usd ASC NULLS LAST,
		         o.datacenter ASC,
		         o.id ASC
		LIMIT 40
	`, skuExprSQL, skuExprSQL)
	rows, err := s.pool.Query(ctx, q, offer.ID, offer.ProviderSlug)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.Offer{}
	for rows.Next() {
		o, err := scanOffer(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, o)
	}
	return out, nil
}

func (s *Store) GetRecentAlerts(ctx context.Context, category, provider, region, eventType string, maxUSD *float64, limit, offset int, includeAuctions bool) ([]model.OfferHistory, error) {
	if limit <= 0 || limit > 150 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}
	where := []string{"1=1"}
	args := []any{}
	idx := 1
	if category != "" && category != "all" {
		where = append(where, fmt.Sprintf("h.category = $%d", idx))
		args = append(args, category)
		idx++
	}
	if provider != "" {
		where = append(where, fmt.Sprintf("h.provider_slug = $%d", idx))
		args = append(args, provider)
		idx++
	} else if !includeAuctions {
		// Exclude routine Dutch-auction price ticks from global alerts unless explicitly requested
		where = append(where, "h.provider_slug <> 'hetzner_auction'")
	}
	if region != "" && region != "all" {
		where = append(where, fmt.Sprintf("LOWER(o.region) = LOWER($%d)", idx))
		args = append(args, region)
		idx++
	}
	switch strings.ToLower(strings.TrimSpace(eventType)) {
	case "", "all":
	case "price_up", "price_rise":
		where = append(where, "h.event_type IN ('price_rise', 'price_up')")
	case "out_of_stock", "removed":
		where = append(where, "h.event_type IN ('out_of_stock', 'removed')")
	default:
		where = append(where, fmt.Sprintf("LOWER(h.event_type) = LOWER($%d)", idx))
		args = append(args, strings.TrimSpace(eventType))
		idx++
	}
	if maxUSD != nil {
		where = append(where, fmt.Sprintf("o.normalized_monthly_usd IS NOT NULL AND o.normalized_monthly_usd <= $%d", idx))
		args = append(args, *maxUSD)
		idx++
	}
	args = append(args, limit, offset)

	q := fmt.Sprintf(`
		SELECT h.id, h.offer_id, h.provider_slug, p.name, o.title, o.slug, o.region, o.source_url,
		       h.category, h.event_type, h.currency, h.old_price::float8, h.new_price::float8,
		       h.old_stock, h.new_stock, h.recorded_at
		FROM offer_history h
		JOIN offers o ON o.id = h.offer_id
		JOIN providers p ON p.slug = h.provider_slug
		WHERE %s
		ORDER BY h.recorded_at DESC
		LIMIT $%d OFFSET $%d
	`, strings.Join(where, " AND "), idx, idx+1)

	rows, err := s.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []model.OfferHistory{}
	for rows.Next() {
		var h model.OfferHistory
		if err := rows.Scan(&h.ID, &h.OfferID, &h.ProviderSlug, &h.ProviderName, &h.OfferTitle, &h.OfferSlug,
			&h.Region, &h.SourceURL, &h.Category, &h.EventType, &h.Currency, &h.OldPrice, &h.NewPrice,
			&h.OldStock, &h.NewStock, &h.RecordedAt); err == nil {
			out = append(out, h)
		}
	}
	return out, nil
}

func (s *Store) GetProvidersStatus(ctx context.Context) ([]model.ProviderStatus, []model.ScanRun, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT p.slug, p.name, p.category, p.connector_type, p.website_url, p.source_url,
		       p.relay_mode, p.interval_minutes, p.enabled, p.is_ephemeral, p.consecutive_failures,
		       p.last_status, p.last_error, p.last_source_version, p.last_offer_count,
		       count(o.id) FILTER (WHERE o.is_active) AS active_count,
		       count(o.id) FILTER (WHERE o.is_active AND o.stock_status IN ('in_stock', 'low_stock')) AS in_stock_count,
		       p.last_run_at, p.last_success_at, p.next_run_at, p.notes
		FROM providers p
		LEFT JOIN offers o ON o.provider_slug = p.slug
		GROUP BY p.slug
		ORDER BY CASE p.category WHEN 'vps' THEN 1 WHEN 'ai' THEN 2 WHEN 'esim' THEN 3 ELSE 4 END, p.slug
	`)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	providers := []model.ProviderStatus{}
	for rows.Next() {
		var p model.ProviderStatus
		if err := rows.Scan(
			&p.Slug, &p.Name, &p.Category, &p.ConnectorType, &p.WebsiteURL, &p.SourceURL,
			&p.RelayMode, &p.IntervalMinutes, &p.Enabled, &p.IsEphemeral, &p.ConsecutiveFailures,
			&p.LastStatus, &p.LastError, &p.LastSourceVersion, &p.LastOfferCount,
			&p.ActiveCount, &p.InStockCount, &p.LastRunAt, &p.LastSuccessAt, &p.NextRunAt, &p.Notes,
		); err != nil {
			return nil, nil, err
		}
		providers = append(providers, p)
	}

	rRows, err := s.pool.Query(ctx, `
		SELECT id, provider_slug, started_at, finished_at, duration_ms, status, http_status,
		       fetched_count, in_stock_count, changes_count, source_version, error_code, error_message
		FROM scan_runs
		ORDER BY started_at DESC
		LIMIT 40
	`)
	if err != nil {
		return providers, nil, err
	}
	defer rRows.Close()

	runs := []model.ScanRun{}
	for rRows.Next() {
		var r model.ScanRun
		if err := rRows.Scan(&r.ID, &r.ProviderSlug, &r.StartedAt, &r.FinishedAt, &r.DurationMS,
			&r.Status, &r.HTTPStatus, &r.FetchedCount, &r.InStockCount, &r.ChangesCount,
			&r.SourceVersion, &r.ErrorCode, &r.ErrorMessage); err == nil {
			runs = append(runs, r)
		}
	}
	return providers, runs, nil
}

func (s *Store) GetStableSitemapPlans(ctx context.Context, limit int) ([]struct {
	ProviderSlug string
	OfferSlug    string
	UpdatedAt    time.Time
}, error) {
	if limit <= 0 || limit > 1000 {
		limit = 300
	}
	rows, err := s.pool.Query(ctx, `
		SELECT provider_slug, slug, updated_at
		FROM offers
		WHERE is_active = TRUE AND is_ephemeral = FALSE AND stock_status IN ('in_stock', 'low_stock', 'unknown')
		ORDER BY CASE category WHEN 'vps' THEN 1 WHEN 'ai' THEN 2 WHEN 'esim' THEN 3 ELSE 4 END,
		         normalized_monthly_usd ASC NULLS LAST
		LIMIT $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []struct {
		ProviderSlug string
		OfferSlug    string
		UpdatedAt    time.Time
	}
	for rows.Next() {
		var row struct {
			ProviderSlug string
			OfferSlug    string
			UpdatedAt    time.Time
		}
		if err := rows.Scan(&row.ProviderSlug, &row.OfferSlug, &row.UpdatedAt); err == nil {
			out = append(out, row)
		}
	}
	return out, nil
}

func scanOffer(rows pgx.Rows) (model.Offer, error) {
	var o model.Offer
	var specsBytes []byte
	err := rows.Scan(
		&o.ID, &o.ProviderSlug, &o.ProviderName, &o.Category, &o.SubCategory, &o.OfferKey, &o.Slug, &o.Title,
		&o.Region, &o.Datacenter, &o.Currency, &o.PriceAmount, &o.SetupFee,
		&o.PriceBasis, &o.BillingCycle, &o.NormalizedMonthlyUSD, &o.UnitMetricUSD,
		&o.UnitMetricLabel, &o.StockStatus, &o.IsEphemeral, &o.IsActive, &o.SourceURL,
		&specsBytes, &o.Tags, &o.FirstSeenAt, &o.LastSeenAt, &o.LastInStockAt, &o.LastChangeAt,
	)
	if err != nil {
		return o, err
	}
	if len(specsBytes) > 0 {
		_ = json.Unmarshal(specsBytes, &o.Specs)
	}
	if o.Specs == nil {
		o.Specs = map[string]any{}
	}
	if o.Tags == nil {
		o.Tags = []string{}
	}
	return o, nil
}

func calcMonthlyEquivalent(usdAmount float64, basis, cycle string) *float64 {
	if usdAmount < 0 {
		return nil
	}
	var v float64
	switch strings.ToLower(basis) {
	case "month", "monthly_cap", "monthly_quote":
		v = usdAmount
	case "year":
		v = usdAmount / 12.0
	case "term":
		switch strings.ToLower(cycle) {
		case "annual", "yearly":
			v = usdAmount / 12.0
		case "semiannual", "semi-annually":
			v = usdAmount / 6.0
		case "quarterly":
			v = usdAmount / 3.0
		case "monthly":
			v = usdAmount
		default:
			return nil
		}
	case "hour", "per_1m_tokens", "plan", "gb_month":
		// Keep direct comparable unit in normalized_monthly_usd for sorting within its category
		v = usdAmount
	default:
		v = usdAmount
	}
	rounded := math.Round(v*1000000) / 1000000
	return &rounded
}

type MerchantSubmissionRecord struct {
	ProviderName        string
	WebsiteURL          string
	Category            string
	FeedType            string
	FeedURL             string
	ContactEmail        string
	AffiliateProgramURL string
	Notes               string
	ProbeOK             bool
	ProbeOfferCount     int
	ProbeSummaryJSON    []byte
	SubmitterIPHash     string
}

func (s *Store) CreateMerchantSubmission(ctx context.Context, rec MerchantSubmissionRecord) (int64, error) {
	if len(rec.ProbeSummaryJSON) == 0 {
		rec.ProbeSummaryJSON = []byte("{}")
	}
	var id int64
	err := s.pool.QueryRow(ctx, `
		INSERT INTO merchant_submissions (
			provider_name, website_url, category, feed_type, feed_url,
			contact_email, affiliate_program_url, notes, status,
			probe_ok, probe_offer_count, probe_summary, submitter_ip_hash
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending_review',$9,$10,$11::jsonb,$12)
		RETURNING id`,
		rec.ProviderName, rec.WebsiteURL, rec.Category, rec.FeedType, rec.FeedURL,
		rec.ContactEmail, rec.AffiliateProgramURL, rec.Notes,
		rec.ProbeOK, rec.ProbeOfferCount, string(rec.ProbeSummaryJSON), rec.SubmitterIPHash,
	).Scan(&id)
	return id, err
}
