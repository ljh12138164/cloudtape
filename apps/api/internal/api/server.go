package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"cloudtape/internal/affiliate"
	"cloudtape/internal/config"
	"cloudtape/internal/db"
	"cloudtape/internal/mailer"
	"cloudtape/internal/model"
	"cloudtape/internal/submit"

	"github.com/jackc/pgx/v5"
)

// ReadStore defines the read-only database operations needed by HTTP, RSS/Atom, and MCP handlers.
type ReadStore interface {
	Ping(ctx context.Context) error
	GetMeta(ctx context.Context, schedulerMode string) (*model.MetaResponse, error)
	QueryOffers(ctx context.Context, f db.OfferFilter) ([]model.Offer, int, error)
	GetOffersByIDs(ctx context.Context, ids []int64) ([]model.Offer, error)
	GetOfferHistoryStats(ctx context.Context, ids []int64) (map[int64]db.OfferHistoryStat, error)
	GetOfferByID(ctx context.Context, id int64) (*model.Offer, []model.OfferHistory, error)
	GetOfferByProviderSlug(ctx context.Context, provider, slug string) (*model.Offer, []model.OfferHistory, error)
	GetOfferVariants(ctx context.Context, offer *model.Offer) ([]model.Offer, error)
	GetAuctions(ctx context.Context, limit int) ([]model.Offer, error)
	GetRecentAlerts(ctx context.Context, category, provider, region, eventType string, maxUSD *float64, limit, offset int, includeAuctions bool) ([]model.OfferHistory, error)
	GetProvidersStatus(ctx context.Context) ([]model.ProviderStatus, []model.ScanRun, error)
}

type SubmissionStore interface {
	CreateMerchantSubmission(ctx context.Context, rec db.MerchantSubmissionRecord) (int64, error)
}

type Server struct {
	cfg               *config.Config
	store             ReadStore
	logger            *slog.Logger
	mux               *http.ServeMux
	mcpGate           chan struct{}
	aff               *affiliate.Rewriter
	prober            *submit.Prober
	mailClient        *mailer.Mailer
	metaMu            sync.Mutex
	metaCache         *model.MetaResponse
	metaCacheExp      time.Time
	providersMu       sync.Mutex
	providersCache    []model.ProviderStatus
	providersCacheExp time.Time
}

func New(cfg *config.Config, store ReadStore, logger *slog.Logger) *Server {
	aff, err := affiliate.NewFromJSON(cfg.AffiliateConfigJSON)
	if err != nil {
		if logger != nil {
			logger.Warn("invalid AFFILIATE_CONFIG_JSON; affiliate rewriting disabled", "err", err)
		}
		aff, _ = affiliate.NewFromJSON("")
	}
	s := &Server{
		cfg:     cfg,
		store:   store,
		logger:  logger,
		mux:     http.NewServeMux(),
		mcpGate: make(chan struct{}, 2),
		aff:     aff,
		prober:  submit.NewProber(),
	}
	s.routes()
	return s
}

func (s *Server) SetMailer(m *mailer.Mailer) {
	s.mailClient = m
}

func (s *Server) enrichOffer(o *model.Offer) {
	if o == nil || s.aff == nil {
		return
	}
	buy, isAff := s.aff.Rewrite(o.ProviderSlug, o.SourceURL)
	o.BuyURL = buy
	o.IsAffiliate = isAff
}

func (s *Server) enrichOffers(items []model.Offer) {
	for i := range items {
		s.enrichOffer(&items[i])
	}
}

func (s *Server) enrichAlert(e *model.OfferHistory) {
	if e == nil || s.aff == nil {
		return
	}
	buy, isAff := s.aff.Rewrite(e.ProviderSlug, e.SourceURL)
	e.BuyURL = buy
	e.IsAffiliate = isAff
}

func (s *Server) enrichAlerts(items []model.OfferHistory) {
	for i := range items {
		s.enrichAlert(&items[i])
	}
}

func (s *Server) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", s.cfg.CORSAllowOrigin)
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			if strings.HasSuffix(r.URL.Path, ".md") && s.tryServeMarkdown(w, r, true) {
				return
			}
			if wantsMarkdown(r) && s.tryServeMarkdown(w, r, false) {
				return
			}
		}
		s.mux.ServeHTTP(w, r)
	})
}

func (s *Server) routes() {
	s.mux.HandleFunc("GET /health", s.handleHealth)
	s.mux.HandleFunc("GET /api/v1/meta", s.handleMeta)
	s.mux.HandleFunc("GET /api/v1/tape", s.handleTape)
	s.mux.HandleFunc("GET /api/v1/offers", s.handleOffers)
	s.mux.HandleFunc("GET /api/v1/offers/{id}", s.handleOfferDetail)
	s.mux.HandleFunc("GET /api/v1/compare", s.handleCompare)
	s.mux.HandleFunc("GET /api/v1/plans/{provider}/{slug}", s.handlePlanDetail)
	s.mux.HandleFunc("GET /api/v1/auctions", s.handleAuctions)
	s.mux.HandleFunc("GET /api/v1/alerts", s.handleAlerts)
	s.mux.HandleFunc("GET /api/v1/providers", s.handleProviders)
	s.mux.HandleFunc("GET /api/v1/providers/{slug}", s.handleProviderDetail)
	s.mux.HandleFunc("GET /api/v1/status", s.handleStatus)
	s.mux.HandleFunc("GET /api/v1/merchant-feed-schema.json", s.handleMerchantFeedSchema)
	s.mux.HandleFunc("POST /api/v1/submissions/probe", s.handleSubmissionProbe)
	s.mux.HandleFunc("POST /api/v1/submissions", s.handleSubmissionCreate)

	// RSS 2.0 & Atom 1.0 feeds
	s.mux.HandleFunc("GET /rss.xml", s.handleRSSFeed)
	s.mux.HandleFunc("GET /feed.xml", s.handleRSSFeed)
	s.mux.HandleFunc("GET /atom.xml", s.handleAtomFeed)
	s.mux.HandleFunc("GET /feed.atom", s.handleAtomFeed)

	// Public snapshots, GEO index, IndexNow & multilingual sitemaps
	s.mux.HandleFunc("GET /data/latest.json", s.handleLatestSnapshot)
	s.mux.HandleFunc("GET /llms.txt", s.handleLLMsTxt)
	s.mux.HandleFunc("GET /llms-full.txt", s.handleLLMsFullTxt)
	s.mux.HandleFunc("GET /indexnow-key.txt", s.handleIndexNowKey)
	s.mux.HandleFunc("GET /sitemap.xml", s.handleSitemapIndex)
	for _, loc := range []string{"en", "zh", "ja", "ko", "es", "de"} {
		localeCode := loc
		s.mux.HandleFunc("GET /sitemap-"+localeCode+".xml", func(w http.ResponseWriter, r *http.Request) {
			s.handleLocaleSitemap(w, r, localeCode)
		})
	}

	// Read-only Streamable HTTP MCP server & Server Card
	s.mux.HandleFunc("/mcp", s.handleMCP)
	s.mux.HandleFunc("GET /mcp/server-card", s.handleMCPServerCard)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	if err := s.store.Ping(r.Context()); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{"status": "degraded", "error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":         "ok",
		"service":        "cloudtape",
		"scheduler_mode": fmt.Sprintf("serial(max=%d,gap=%ds)", s.cfg.MaxConcurrency, int(s.cfg.GapBetweenJobs.Seconds())),
		"time":           time.Now().UTC(),
	})
}

func (s *Server) getMetaCached(ctx context.Context) (*model.MetaResponse, error) {
	now := time.Now()
	s.metaMu.Lock()
	if s.metaCache != nil && now.Before(s.metaCacheExp) {
		cached := s.metaCache
		s.metaMu.Unlock()
		return cached, nil
	}
	s.metaMu.Unlock()

	mode := fmt.Sprintf("serial (max=%d, gap=%ds)", s.cfg.MaxConcurrency, int(s.cfg.GapBetweenJobs.Seconds()))
	meta, err := s.store.GetMeta(ctx, mode)
	if err != nil {
		return nil, err
	}
	s.metaMu.Lock()
	s.metaCache = meta
	s.metaCacheExp = time.Now().Add(30 * time.Second)
	s.metaMu.Unlock()
	return meta, nil
}

func (s *Server) handleMeta(w http.ResponseWriter, r *http.Request) {
	meta, err := s.getMetaCached(r.Context())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=30")
	writeJSON(w, http.StatusOK, meta)
}

func (s *Server) handleTape(w http.ResponseWriter, r *http.Request) {
	events, err := s.store.GetRecentAlerts(r.Context(), "", "", "", "", nil, 12, 0, false)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	s.enrichAlerts(events)

	type tapeItem struct {
		Kind      string   `json:"kind"`
		Category  string   `json:"category"`
		Provider  string   `json:"provider"`
		Label     string   `json:"label"`
		Currency  string   `json:"currency"`
		OldPrice  *float64 `json:"old_price,omitempty"`
		Price     float64  `json:"price"`
		Delta     string   `json:"delta"`
		URL       string   `json:"url"`
		Timestamp string   `json:"timestamp"`
	}

	items := make([]tapeItem, 0, 12)
	for _, e := range events {
		delta := strings.ToUpper(e.EventType)
		if e.OldPrice != nil && *e.OldPrice != e.NewPrice {
			diff := e.NewPrice - *e.OldPrice
			if diff < 0 {
				delta = fmt.Sprintf("%.2f ▼", diff)
			} else {
				delta = fmt.Sprintf("+%.2f ▲", diff)
			}
		} else if e.EventType == "restock" {
			delta = "RESTOCK ▲"
		} else if e.EventType == "new" {
			delta = "NEW ▲"
		}
		items = append(items, tapeItem{
			Kind:      e.EventType,
			Category:  e.Category,
			Provider:  e.ProviderName,
			Label:     e.OfferTitle,
			Currency:  e.Currency,
			OldPrice:  e.OldPrice,
			Price:     e.NewPrice,
			Delta:     delta,
			URL:       firstNonEmpty(e.BuyURL, e.SourceURL),
			Timestamp: e.RecordedAt.Format(time.RFC3339),
		})
	}

	// If no change history yet (fresh boot), populate tape with top verified in-stock benchmarks across all 4 categories
	if len(items) < 6 {
		for _, cat := range []string{model.CategoryVPS, model.CategoryAI, model.CategoryESIM, model.CategoryCloud} {
			offers, _, qErr := s.store.QueryOffers(r.Context(), db.OfferFilter{
				Category: cat,
				Stock:    "in_stock",
				Sort:     "price_asc",
				Limit:    3,
			})
			if qErr != nil {
				continue
			}
			for _, o := range offers {
				s.enrichOffer(&o)
				items = append(items, tapeItem{
					Kind:      "live",
					Category:  o.Category,
					Provider:  o.ProviderName,
					Label:     o.Title,
					Currency:  o.Currency,
					Price:     o.PriceAmount,
					Delta:     "IN_STOCK",
					URL:       firstNonEmpty(o.BuyURL, o.SourceURL),
					Timestamp: o.LastSeenAt.Format(time.RFC3339),
				})
			}
		}
	}

	w.Header().Set("Cache-Control", "public, max-age=30")
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) handleOffers(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f := db.OfferFilter{
		Category:        q.Get("category"),
		SubCategory:     q.Get("sub_category"),
		Provider:        q.Get("provider"),
		Region:          q.Get("region"),
		Stock:           q.Get("stock"),
		BillingCycle:    q.Get("billing_cycle"),
		Query:           strings.TrimSpace(q.Get("q")),
		NVMeOnly:        parseQueryBool(q.Get("nvme_only")),
		RouteOnly:       parseQueryBool(q.Get("route_only")),
		NoSetupFee:      parseQueryBool(q.Get("no_setup")),
		OpenWeightOnly:  parseQueryBool(q.Get("open_weight")),
		HasCacheOnly:    parseQueryBool(q.Get("has_cache")),
		ChannelType:     strings.TrimSpace(q.Get("channel")),
		SMSOnly:         parseQueryBool(q.Get("sms_only")),
		FreeOnly:        parseQueryBool(q.Get("free_only")),
		HideFree:        parseQueryBool(q.Get("hide_free")),
		ExcludeIPv6Only: parseQueryBool(q.Get("exclude_ipv6")),
		GroupSKU:        parseQueryBool(q.Get("group_sku")),
		Sort:            q.Get("sort"),
		Limit:           parseQueryInt(q.Get("limit"), 50),
		Offset:          parseQueryInt(q.Get("offset"), 0),
	}
	if rawIDs := strings.TrimSpace(q.Get("ids")); rawIDs != "" {
		seen := map[int64]bool{}
		for _, part := range strings.Split(rawIDs, ",") {
			id, err := strconv.ParseInt(strings.TrimSpace(part), 10, 64)
			if err != nil || id <= 0 || seen[id] {
				continue
			}
			seen[id] = true
			f.IDs = append(f.IDs, id)
			if len(f.IDs) >= 30 {
				break
			}
		}
		if len(f.IDs) == 0 {
			w.Header().Set("Cache-Control", "public, max-age=30")
			writeJSON(w, http.StatusOK, map[string]any{
				"total":  0,
				"limit":  f.Limit,
				"offset": f.Offset,
				"items":  []model.Offer{},
			})
			return
		}
	}
	if v := parseQueryFloatPtr(q.Get("max_usd")); v != nil {
		f.MaxUSD = v
	}
	if v := parseQueryInt(q.Get("min_cpu"), 0); v > 0 {
		f.MinCPU = &v
	}
	if v := parseQueryFloatPtr(q.Get("min_ram_gb")); v != nil && *v > 0 {
		f.MinRAMGB = v
	}
	if v := parseQueryFloatPtr(q.Get("min_disk_gb")); v != nil && *v > 0 {
		f.MinDiskGB = v
	}
	if v := parseQueryInt(q.Get("min_ctx_k"), 0); v > 0 {
		f.MinCtxK = &v
	}
	if v := parseQueryFloatPtr(q.Get("min_vram_gb")); v != nil && *v > 0 {
		f.MinVRAMGB = v
	}
	if v := parseQueryInt(q.Get("gpu_count"), 0); v > 0 {
		f.GPUCount = &v
	}
	if v := parseQueryFloatPtr(q.Get("min_data_gb")); v != nil && *v > 0 {
		f.MinDataGB = v
	}
	if v := parseQueryInt(q.Get("min_days"), 0); v > 0 {
		f.MinDays = &v
	}

	items, total, err := s.store.QueryOffers(r.Context(), f)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	s.enrichOffers(items)
	w.Header().Set("Cache-Control", "public, max-age=30")
	writeJSON(w, http.StatusOK, map[string]any{
		"total":  total,
		"limit":  f.Limit,
		"offset": f.Offset,
		"items":  items,
	})
}

func (s *Server) handleOfferDetail(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid offer id"})
		return
	}
	offer, history, err := s.store.GetOfferByID(r.Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "offer not found"})
			return
		}
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	variants, _ := s.store.GetOfferVariants(r.Context(), offer)
	if variants == nil {
		variants = []model.Offer{}
	}
	s.enrichOffer(offer)
	s.enrichOffers(variants)
	w.Header().Set("Cache-Control", "public, max-age=30")
	writeJSON(w, http.StatusOK, map[string]any{"offer": offer, "history": history, "variants": variants})
}

func (s *Server) handlePlanDetail(w http.ResponseWriter, r *http.Request) {
	provider := r.PathValue("provider")
	slug := r.PathValue("slug")
	offer, history, err := s.store.GetOfferByProviderSlug(r.Context(), provider, slug)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "plan not found"})
			return
		}
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	variants, _ := s.store.GetOfferVariants(r.Context(), offer)
	if variants == nil {
		variants = []model.Offer{}
	}
	s.enrichOffer(offer)
	s.enrichOffers(variants)
	w.Header().Set("Cache-Control", "public, max-age=60")
	writeJSON(w, http.StatusOK, map[string]any{"offer": offer, "history": history, "variants": variants})
}

func (s *Server) handleAuctions(w http.ResponseWriter, r *http.Request) {
	limit := parseQueryInt(r.URL.Query().Get("limit"), 250)
	items, err := s.store.GetAuctions(r.Context(), limit)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	s.enrichOffers(items)
	w.Header().Set("Cache-Control", "public, max-age=30")
	writeJSON(w, http.StatusOK, map[string]any{"total": len(items), "items": items})
}

func (s *Server) handleAlerts(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	limit := parseQueryInt(q.Get("limit"), 60)
	offset := parseQueryInt(q.Get("offset"), 0)
	includeAuctions := parseQueryBool(q.Get("include_auctions"))
	items, err := s.store.GetRecentAlerts(r.Context(), q.Get("category"), q.Get("provider"), q.Get("region"), q.Get("event_type"), parseQueryFloatPtr(q.Get("max_usd")), limit, offset, includeAuctions)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	s.enrichAlerts(items)
	w.Header().Set("Cache-Control", "public, max-age=30")
	writeJSON(w, http.StatusOK, map[string]any{"total": len(items), "limit": limit, "offset": offset, "items": items})
}

func parseQueryBool(raw string) bool {
	s := strings.ToLower(strings.TrimSpace(raw))
	return s == "1" || s == "true" || s == "yes"
}

func sanitizePublicProvider(p model.ProviderStatus) model.ProviderStatus {
	p.LastError = ""
	p.RelayMode = ""
	p.SourceURL = ""
	p.ConsecutiveFailures = 0
	return p
}

func (s *Server) getProvidersCached(ctx context.Context) ([]model.ProviderStatus, error) {
	now := time.Now()
	s.providersMu.Lock()
	if s.providersCache != nil && now.Before(s.providersCacheExp) {
		cached := s.providersCache
		s.providersMu.Unlock()
		return cached, nil
	}
	s.providersMu.Unlock()

	providers, _, err := s.store.GetProvidersStatus(ctx)
	if err != nil {
		return nil, err
	}
	s.providersMu.Lock()
	s.providersCache = providers
	s.providersCacheExp = time.Now().Add(30 * time.Second)
	s.providersMu.Unlock()
	return providers, nil
}

func (s *Server) handleProviders(w http.ResponseWriter, r *http.Request) {
	providers, err := s.getProvidersCached(r.Context())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	public := make([]model.ProviderStatus, len(providers))
	for i, p := range providers {
		public[i] = sanitizePublicProvider(p)
	}
	w.Header().Set("Cache-Control", "public, max-age=60")
	writeJSON(w, http.StatusOK, map[string]any{"providers": public})
}

func (s *Server) handleProviderDetail(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	providers, err := s.getProvidersCached(r.Context())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	var found *model.ProviderStatus
	for i := range providers {
		if providers[i].Slug == slug {
			sanitized := sanitizePublicProvider(providers[i])
			found = &sanitized
			break
		}
	}
	if found == nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "provider not found"})
		return
	}
	q := r.URL.Query()
	limit := parseQueryInt(q.Get("limit"), 60)
	offset := parseQueryInt(q.Get("offset"), 0)
	groupSKU := found.Category == model.CategoryVPS
	if raw := strings.TrimSpace(q.Get("group_sku")); raw != "" {
		groupSKU = parseQueryBool(raw)
	}
	items, total, err := s.store.QueryOffers(r.Context(), db.OfferFilter{
		Provider: slug,
		Query:    strings.TrimSpace(q.Get("q")),
		Stock:    q.Get("stock"),
		Sort:     q.Get("sort"),
		GroupSKU: groupSKU,
		Limit:    limit,
		Offset:   offset,
	})
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	s.enrichOffers(items)
	w.Header().Set("Cache-Control", "public, max-age=60")
	writeJSON(w, http.StatusOK, map[string]any{
		"provider": found,
		"total":    total,
		"limit":    limit,
		"offset":   offset,
		"offers":   items,
	})
}

func (s *Server) handleStatus(w http.ResponseWriter, r *http.Request) {
	providers, runs, err := s.store.GetProvidersStatus(r.Context())
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("X-Robots-Tag", "noindex")
	w.Header().Set("Cache-Control", "public, max-age=15")
	writeJSON(w, http.StatusOK, map[string]any{
		"scheduler": map[string]any{
			"mode":            "serial_staggered",
			"max_concurrency": s.cfg.MaxConcurrency,
			"gap_seconds":     int(s.cfg.GapBetweenJobs.Seconds()),
			"smtp_enabled":    s.cfg.SMTP.Enabled,
		},
		"providers":   providers,
		"recent_runs": runs,
	})
}

func (s *Server) handleLatestSnapshot(w http.ResponseWriter, r *http.Request) {
	mode := fmt.Sprintf("serial(max=%d,gap=%ds)", s.cfg.MaxConcurrency, int(s.cfg.GapBetweenJobs.Seconds()))
	meta, err := s.store.GetMeta(r.Context(), mode)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	byCat := map[string][]model.Offer{}
	for _, cat := range []string{model.CategoryVPS, model.CategoryAI, model.CategoryESIM, model.CategoryCloud} {
		items, _, err := s.store.QueryOffers(r.Context(), db.OfferFilter{
			Category: cat,
			Stock:    "in_stock",
			Sort:     "price_asc",
			Limit:    25,
		})
		if err == nil {
			byCat[cat] = items
		}
	}
	w.Header().Set("Cache-Control", "public, max-age=120")
	writeJSON(w, http.StatusOK, map[string]any{
		"schema_version": "cloudtape-snapshot-v1",
		"disclaimer":     "Read-only public price telemetry aggregated from official catalogs. Verify final pricing and availability on provider site.",
		"meta":           meta,
		"top_in_stock":   byCat,
	})
}

func (s *Server) handleCompare(w http.ResponseWriter, r *http.Request) {
	raw := strings.TrimSpace(r.URL.Query().Get("ids"))
	if raw == "" {
		writeJSON(w, http.StatusOK, map[string]any{"items": []model.Offer{}, "missing_ids": []int64{}})
		return
	}
	parts := strings.Split(raw, ",")
	ids := make([]int64, 0, 4)
	seen := map[int64]bool{}
	for _, p := range parts {
		id, err := strconv.ParseInt(strings.TrimSpace(p), 10, 64)
		if err != nil || id <= 0 || seen[id] {
			continue
		}
		seen[id] = true
		ids = append(ids, id)
		if len(ids) >= 4 {
			break
		}
	}
	if len(ids) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid offer ids"})
		return
	}
	items, err := s.store.GetOffersByIDs(r.Context(), ids)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}
	s.enrichOffers(items)
	found := map[int64]bool{}
	for _, it := range items {
		found[it.ID] = true
	}
	missing := []int64{}
	for _, id := range ids {
		if !found[id] {
			missing = append(missing, id)
		}
	}
	historyStats, hErr := s.store.GetOfferHistoryStats(r.Context(), ids)
	if hErr != nil || historyStats == nil {
		historyStats = map[int64]db.OfferHistoryStat{}
	}
	w.Header().Set("Cache-Control", "public, max-age=30")
	writeJSON(w, http.StatusOK, map[string]any{
		"items":         items,
		"missing_ids":   missing,
		"history_stats": historyStats,
	})
}

func (s *Server) handleIndexNowKey(w http.ResponseWriter, r *http.Request) {
	key := strings.TrimSpace(s.cfg.IndexNowKey)
	if key == "" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	_, _ = w.Write([]byte(key + "\n"))
}

var canonicalCollectionSlugs = []string{
	"budget-vps-under-5",
	"bandwagonhost-cn2-gia",
	"japan-singapore-vps",
	"nvme-ecc-auctions",
	"low-cost-llm-apis",
	"spot-gpu-under-1",
	"asia-travel-esim",
	"cheap-domain-renewals",
}

func (s *Server) handleSitemapIndex(w http.ResponseWriter, r *http.Request) {
	base := strings.TrimRight(s.publicOrigin(r), "/")
	nowStr := time.Now().UTC().Format("2006-01-02")
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	b.WriteString(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` + "\n")
	for _, loc := range []string{"en", "zh", "ja", "ko", "es", "de"} {
		b.WriteString(fmt.Sprintf("  <sitemap><loc>%s/sitemap-%s.xml</loc><lastmod>%s</lastmod></sitemap>\n", base, loc, nowStr))
	}
	b.WriteString(`</sitemapindex>`)

	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write([]byte(b.String()))
}

func (s *Server) handleLocaleSitemap(w http.ResponseWriter, r *http.Request, locale string) {
	base := strings.TrimRight(s.publicOrigin(r), "/")
	prefix := ""
	if locale != "en" {
		prefix = "/" + locale
	}
	staticPaths := []string{
		"/", "/radar/", "/auctions/", "/alerts/", "/providers/",
		"/collections/", "/compare/", "/about/", "/mcp-guide/",
		"/regions/us-west/", "/regions/us-east/", "/regions/eu/", "/regions/jp/", "/regions/sg/", "/regions/hk/", "/regions/au/",
	}

	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	b.WriteString(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` + "\n")
	nowStr := time.Now().UTC().Format("2006-01-02")

	for _, p := range staticPaths {
		full := base + prefix + p
		b.WriteString(fmt.Sprintf("  <url><loc>%s</loc><lastmod>%s</lastmod></url>\n", full, nowStr))
	}
	for _, slug := range canonicalCollectionSlugs {
		b.WriteString(fmt.Sprintf("  <url><loc>%s%s/collections/%s/</loc><lastmod>%s</lastmod></url>\n", base, prefix, slug, nowStr))
	}

	providers, _, _ := s.store.GetProvidersStatus(r.Context())
	for _, pr := range providers {
		if !pr.Enabled {
			continue
		}
		b.WriteString(fmt.Sprintf("  <url><loc>%s%s/providers/%s/</loc><lastmod>%s</lastmod></url>\n", base, prefix, pr.Slug, nowStr))
	}

	b.WriteString(`</urlset>`)

	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write([]byte(b.String()))
}

func (s *Server) publicOrigin(r *http.Request) string {
	base := strings.TrimRight(strings.TrimSpace(s.cfg.PublicSiteURL), "/")
	host := strings.TrimSpace(r.Host)
	hostname := host
	if h, _, ok := strings.Cut(host, ":"); ok && !strings.HasPrefix(host, "[") {
		hostname = h
	}
	isLocal := hostname == "localhost" || hostname == "127.0.0.1" || hostname == "[::1]"
	if isLocal && host != "" {
		return "http://" + host
	}
	if base != "" {
		return base
	}
	return "http://127.0.0.1:8090"
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func (s *Server) writeErr(w http.ResponseWriter, status int, err error) {
	if s.logger != nil && err != nil {
		s.logger.Error("http handler error", "status", status, "error", err)
	}
	msg := http.StatusText(status)
	if status < 500 && err != nil {
		msg = err.Error()
	}
	writeJSON(w, status, map[string]string{"error": msg})
}

func parseQueryInt(raw string, def int) int {
	if raw == "" {
		return def
	}
	n, err := strconv.Atoi(raw)
	if err != nil {
		return def
	}
	return n
}

func parseQueryFloatPtr(raw string) *float64 {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	v, err := strconv.ParseFloat(strings.TrimSpace(raw), 64)
	if err != nil {
		return nil
	}
	return &v
}
