package api

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/db"
	"cloudtape/internal/model"

	"github.com/jackc/pgx/v5"
)

type fakeStore struct {
	offers           []model.Offer
	alerts           []model.OfferHistory
	providers        []model.ProviderStatus
	lastFlt          db.OfferFilter
	lastIncAuctions  bool
	lastEventType    string
	lastAlertOffset  int
	metaCalls        int
	providerCalls    int
}

func (f *fakeStore) Ping(context.Context) error { return nil }

func (f *fakeStore) GetMeta(_ context.Context, mode string) (*model.MetaResponse, error) {
	f.metaCalls++
	return &model.MetaResponse{
		Service:       "CloudTape",
		GeneratedAt:   time.Now().UTC(),
		TotalOffers:   len(f.offers),
		InStockOffers: len(f.offers),
		LiveAuctions:  1,
		RecentChanges: len(f.alerts),
		FXRates:       map[string]float64{"USD": 1, "EUR": 1.08},
		Categories: []model.CategorySummary{
			{Category: "vps", TotalOffers: 2, InStockCount: 2, Providers: 2},
		},
		SchedulerMode: mode,
	}, nil
}

func (f *fakeStore) QueryOffers(_ context.Context, flt db.OfferFilter) ([]model.Offer, int, error) {
	f.lastFlt = flt
	out := []model.Offer{}
	for _, o := range f.offers {
		if flt.Category != "" && o.Category != flt.Category {
			continue
		}
		if flt.SubCategory != "" && o.SubCategory != flt.SubCategory {
			continue
		}
		if flt.Region != "" && o.Region != flt.Region {
			continue
		}
		out = append(out, o)
	}
	if flt.Limit > 0 && len(out) > flt.Limit {
		out = out[:flt.Limit]
	}
	return out, len(out), nil
}

func (f *fakeStore) GetOffersByIDs(_ context.Context, ids []int64) ([]model.Offer, error) {
	byID := map[int64]model.Offer{}
	for _, o := range f.offers {
		byID[o.ID] = o
	}
	out := []model.Offer{}
	for _, id := range ids {
		if o, ok := byID[id]; ok {
			out = append(out, o)
		}
	}
	return out, nil
}

func (f *fakeStore) GetOfferHistoryStats(_ context.Context, _ []int64) (map[int64]db.OfferHistoryStat, error) {
	return map[int64]db.OfferHistoryStat{}, nil
}

func (f *fakeStore) GetOfferByID(_ context.Context, id int64) (*model.Offer, []model.OfferHistory, error) {
	for i := range f.offers {
		if f.offers[i].ID == id {
			return &f.offers[i], f.alerts, nil
		}
	}
	return nil, nil, pgx.ErrNoRows
}

func (f *fakeStore) GetOfferByProviderSlug(_ context.Context, provider, slug string) (*model.Offer, []model.OfferHistory, error) {
	for i := range f.offers {
		if f.offers[i].ProviderSlug == provider && f.offers[i].Slug == slug {
			return &f.offers[i], f.alerts, nil
		}
	}
	return nil, nil, pgx.ErrNoRows
}

func (f *fakeStore) GetOfferVariants(_ context.Context, offer *model.Offer) ([]model.Offer, error) {
	if offer == nil {
		return []model.Offer{}, nil
	}
	return []model.Offer{*offer}, nil
}

func (f *fakeStore) GetAuctions(_ context.Context, _ int) ([]model.Offer, error) {
	out := []model.Offer{}
	for _, o := range f.offers {
		if o.ProviderSlug == "hetzner_auction" {
			out = append(out, o)
		}
	}
	return out, nil
}

func (f *fakeStore) GetRecentAlerts(_ context.Context, _, _, _, eventType string, _ *float64, _, offset int, includeAuctions bool) ([]model.OfferHistory, error) {
	f.lastEventType = eventType
	f.lastAlertOffset = offset
	f.lastIncAuctions = includeAuctions
	return f.alerts, nil
}

func (f *fakeStore) GetProvidersStatus(context.Context) ([]model.ProviderStatus, []model.ScanRun, error) {
	f.providerCalls++
	return f.providers, nil, nil
}

func newTestServer() *Server {
	now := time.Now().UTC()
	monthly := 5.0
	store := &fakeStore{
		offers: []model.Offer{
			{
				ID:                   101,
				ProviderSlug:         "vultr",
				ProviderName:         "Vultr",
				Category:             "vps",
				SubCategory:          "cloud-vps",
				Slug:                 "vc2-1c-1gb",
				Title:                "Vultr 1 vCPU 1GB",
				Region:               "jp",
				Datacenter:           "NRT",
				Currency:             "USD",
				PriceAmount:          5.0,
				PriceBasis:           "month",
				BillingCycle:         "monthly",
				NormalizedMonthlyUSD: &monthly,
				StockStatus:          "in_stock",
				SourceURL:            "https://www.vultr.com/pricing/",
				Specs:                map[string]any{"vcpu": 1, "ram_gb": 1},
				LastSeenAt:           now,
			},
			{
				ID:           102,
				ProviderSlug: "hetzner_auction",
				ProviderName: "Hetzner Server Auction",
				Category:     "vps",
				SubCategory:  "auction",
				Slug:         "sb-999",
				Title:        "AMD Ryzen 5 3600 · 64GB",
				Region:       "eu",
				Datacenter:   "FSN1",
				Currency:     "EUR",
				PriceAmount:  34.0,
				PriceBasis:   "monthly_cap",
				BillingCycle: "monthly",
				StockStatus:  "in_stock",
				IsEphemeral:  true,
				SourceURL:    "https://www.hetzner.com/sb/#999",
				Specs:        map[string]any{"has_nvme": true, "ecc": true, "disk_summary": "2x512GB NVMe"},
				LastSeenAt:   now,
			},
		},
		providers: []model.ProviderStatus{
			{Slug: "vultr", Name: "Vultr", Category: "vps", Enabled: true, ActiveCount: 10, InStockCount: 10, WebsiteURL: "https://www.vultr.com/pricing/"},
		},
	}
	cfg := &config.Config{
		PublicSiteURL:   "https://cloud.ljhboard.cn",
		CORSAllowOrigin: "*",
		IndexNowKey:     "test-indexnow-key-1234",
		MaxConcurrency:  1,
		GapBetweenJobs:  3 * time.Second,
	}
	return New(cfg, store, slog.New(slog.NewTextHandler(io.Discard, nil)))
}

func TestMCPEndpoints(t *testing.T) {
	srv := newTestServer()

	// GET /mcp must return 405 Allow: POST
	rec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/mcp", nil))
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for GET /mcp, got %d", rec.Code)
	}

	// GET /mcp/server-card
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/mcp/server-card", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "streamable-http") {
		t.Fatalf("unexpected server-card response: %d %s", rec.Code, rec.Body.String())
	}

	// POST /mcp initialize
	initBody := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25"}}`
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/mcp", bytes.NewBufferString(initBody)))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"protocolVersion":"2025-11-25"`) {
		t.Fatalf("unexpected initialize response: %d %s", rec.Code, rec.Body.String())
	}

	// POST /mcp tools/list
	listBody := `{"jsonrpc":"2.0","id":2,"method":"tools/list"}`
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/mcp", bytes.NewBufferString(listBody)))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "search_offers") || !strings.Contains(rec.Body.String(), "list_auctions") {
		t.Fatalf("unexpected tools/list response: %d %s", rec.Code, rec.Body.String())
	}

	// POST /mcp tools/call search_offers with extended filters
	callBody := `{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_offers","arguments":{"category":"vps","region":"jp","exclude_ipv6":true,"group_sku":true,"min_ram_gb":1,"sort":"ram_desc"}}}`
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/mcp", bytes.NewBufferString(callBody)))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for tools/call, got %d", rec.Code)
	}
	var parsed map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("invalid json: %v", err)
	}
	if !strings.Contains(rec.Body.String(), "Vultr 1 vCPU 1GB") {
		t.Fatalf("expected Vultr offer in search_offers result: %s", rec.Body.String())
	}
	fs := srv.store.(*fakeStore)
	if !fs.lastFlt.ExcludeIPv6Only || !fs.lastFlt.GroupSKU || fs.lastFlt.MinRAMGB == nil || *fs.lastFlt.MinRAMGB != 1 || fs.lastFlt.Sort != "ram_desc" {
		t.Fatalf("MCP search_offers did not forward extended filters: %+v", fs.lastFlt)
	}

	// POST /mcp tools/call list_alerts with event_type + include_auctions + offset
	alertCall := `{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"list_alerts","arguments":{"event_type":"restock","include_auctions":true,"offset":15}}}`
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/mcp", bytes.NewBufferString(alertCall)))
	if rec.Code != http.StatusOK || fs.lastEventType != "restock" || !fs.lastIncAuctions || fs.lastAlertOffset != 15 {
		t.Fatalf("unexpected MCP list_alerts forwarding: code=%d ev=%q inc=%v off=%d", rec.Code, fs.lastEventType, fs.lastIncAuctions, fs.lastAlertOffset)
	}

	// POST /mcp tools/call list_auctions with nvme_only=true
	aucBody := `{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"list_auctions","arguments":{"nvme_only":true}}}`
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/mcp", bytes.NewBufferString(aucBody)))
	// POST /mcp tools/call compare_offers
	cmpBody := `{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"compare_offers","arguments":{"ids":[101,102]}}}`
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/mcp", bytes.NewBufferString(cmpBody)))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "compare/?ids=101,102") {
		t.Fatalf("unexpected compare_offers response: %d %s", rec.Code, rec.Body.String())
	}
}

func TestRSSAtomLLMsAndSitemap(t *testing.T) {
	srv := newTestServer()

	// RSS 2.0 (falls back to in-stock offers when alerts empty)
	rec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/rss.xml?lang=zh", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "<rss version=\"2.0\"") || !strings.Contains(rec.Body.String(), "Vultr 1 vCPU 1GB") {
		t.Fatalf("unexpected /rss.xml response: %d %s", rec.Code, rec.Body.String())
	}

	// RSS 2.0 with explicit event_type must NOT backfill unrelated IN STOCK offers
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/rss.xml?lang=zh&event_type=restock", nil))
	if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), "[IN STOCK]") {
		t.Fatalf("expected no IN STOCK backfill when event_type is pinned: %d %s", rec.Code, rec.Body.String())
	}

	// Atom 1.0
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/atom.xml", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "<feed xmlns=\"http://www.w3.org/2005/Atom\"") {
		t.Fatalf("unexpected /atom.xml response: %d %s", rec.Code, rec.Body.String())
	}

	// llms.txt
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/llms.txt", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "/mcp") || !strings.Contains(rec.Body.String(), "/rss.xml") {
		t.Fatalf("unexpected /llms.txt response: %d %s", rec.Code, rec.Body.String())
	}

	// /api/v1/compare
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/compare?ids=102,101", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "Vultr 1 vCPU 1GB") || !strings.Contains(rec.Body.String(), "AMD Ryzen 5 3600") {
		t.Fatalf("unexpected /api/v1/compare response: %d %s", rec.Code, rec.Body.String())
	}

	// /llms-full.txt
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/llms-full.txt?lang=zh", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "budget-vps-under-5") || !strings.Contains(rec.Body.String(), "Vultr 1 vCPU 1GB") {
		t.Fatalf("unexpected /llms-full.txt response: %d %s", rec.Code, rec.Body.String())
	}

	// /api/v1/meta + /llms.txt + /llms-full.txt share the 30s in-memory meta cache
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/meta", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("unexpected /api/v1/meta status: %d", rec.Code)
	}
	if fs := srv.store.(*fakeStore); fs.metaCalls != 1 {
		t.Fatalf("expected shared meta cache (1 store call across llms.txt/llms-full.txt/meta), got %d", fs.metaCalls)
	}
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/providers", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("unexpected /api/v1/providers status: %d", rec.Code)
	}
	if fs := srv.store.(*fakeStore); fs.providerCalls != 1 {
		t.Fatalf("expected shared providers cache (1 store call across llms-full.txt/providers), got %d", fs.providerCalls)
	}

	// /indexnow-key.txt
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/indexnow-key.txt", nil))
	if rec.Code != http.StatusOK || strings.TrimSpace(rec.Body.String()) != "test-indexnow-key-1234" {
		t.Fatalf("unexpected /indexnow-key.txt response: %d %s", rec.Code, rec.Body.String())
	}

	// /sitemap.xml must be a sitemapindex pointing to localized sitemaps
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/sitemap.xml", nil))
	body := rec.Body.String()
	if rec.Code != http.StatusOK || !strings.Contains(body, "<sitemapindex") || !strings.Contains(body, "/sitemap-zh.xml") {
		t.Fatalf("unexpected /sitemap.xml index response: %d %s", rec.Code, body)
	}

	// /sitemap-zh.xml must use trailing-slash canonical URLs and NOT /status or raw /mcp
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/sitemap-zh.xml", nil))
	zhBody := rec.Body.String()
	if rec.Code != http.StatusOK ||
		!strings.Contains(zhBody, "/zh/radar/</loc>") ||
		!strings.Contains(zhBody, "/zh/collections/budget-vps-under-5/</loc>") ||
		!strings.Contains(zhBody, "/zh/collections/bandwagonhost-cn2-gia/</loc>") ||
		!strings.Contains(zhBody, "/zh/collections/cheap-domain-renewals/</loc>") ||
		!strings.Contains(zhBody, "/zh/providers/vultr/</loc>") ||
		!strings.Contains(zhBody, "/zh/regions/au/</loc>") ||
		!strings.Contains(zhBody, "/zh/compare/</loc>") ||
		!strings.Contains(zhBody, "/zh/about/</loc>") ||
		!strings.Contains(zhBody, "/zh/mcp-guide/</loc>") ||
		strings.Contains(zhBody, "/status") ||
		strings.Contains(zhBody, "/mcp</loc>") {
		t.Fatalf("unexpected /sitemap-zh.xml response: %d %s", rec.Code, zhBody)
	}
}

func TestOfferMarketFilterQueryParams(t *testing.T) {
	srv := newTestServer()
	fs := srv.store.(*fakeStore)

	rec := httptest.NewRecorder()
	url := "/api/v1/offers?category=cloud&sub_category=domain&billing_cycle=yearly&min_disk_gb=50&nvme_only=1&route_only=1&no_setup=1&min_ctx_k=128&open_weight=1&has_cache=1&min_vram_gb=24&gpu_count=4&min_data_gb=5&min_days=7&channel=b2c&sms_only=1&free_only=1&hide_free=1&exclude_ipv6=1&group_sku=1&sort=disk_desc"
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, url, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if fs.lastFlt.Category != "cloud" || fs.lastFlt.SubCategory != "domain" || fs.lastFlt.BillingCycle != "yearly" || fs.lastFlt.ChannelType != "b2c" {
		t.Fatalf("unexpected string filters: %+v", fs.lastFlt)
	}
	if fs.lastFlt.MinDiskGB == nil || *fs.lastFlt.MinDiskGB != 50 ||
		fs.lastFlt.MinCtxK == nil || *fs.lastFlt.MinCtxK != 128 ||
		fs.lastFlt.GPUCount == nil || *fs.lastFlt.GPUCount != 4 ||
		fs.lastFlt.MinVRAMGB == nil || *fs.lastFlt.MinVRAMGB != 24 ||
		fs.lastFlt.MinDataGB == nil || *fs.lastFlt.MinDataGB != 5 ||
		fs.lastFlt.MinDays == nil || *fs.lastFlt.MinDays != 7 ||
		!fs.lastFlt.NVMeOnly || !fs.lastFlt.RouteOnly || !fs.lastFlt.NoSetupFee ||
		!fs.lastFlt.OpenWeightOnly || !fs.lastFlt.HasCacheOnly || !fs.lastFlt.SMSOnly ||
		!fs.lastFlt.FreeOnly || !fs.lastFlt.HideFree || !fs.lastFlt.ExcludeIPv6Only || !fs.lastFlt.GroupSKU || fs.lastFlt.Sort != "disk_desc" {
		t.Fatalf("unexpected numeric/sort filters: %+v", fs.lastFlt)
	}

	// Verify /api/v1/alerts excludes routine auctions by default and forwards event_type/offset
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/alerts", nil))
	if rec.Code != http.StatusOK || fs.lastIncAuctions {
		t.Fatalf("expected includeAuctions=false by default, got code=%d inc=%v", rec.Code, fs.lastIncAuctions)
	}
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/alerts?include_auctions=1&event_type=price_drop&offset=20", nil))
	if rec.Code != http.StatusOK || !fs.lastIncAuctions || fs.lastEventType != "price_drop" || fs.lastAlertOffset != 20 {
		t.Fatalf("expected forwarded alerts params, got code=%d inc=%v ev=%q off=%d", rec.Code, fs.lastIncAuctions, fs.lastEventType, fs.lastAlertOffset)
	}

	// Verify /api/v1/providers/{slug} forwards search/pagination instead of hard-truncating
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/providers/vultr?q=tokyo&limit=120&offset=60&sort=ram_desc", nil))
	if rec.Code != http.StatusOK || fs.lastFlt.Provider != "vultr" || fs.lastFlt.Query != "tokyo" || fs.lastFlt.Limit != 120 || fs.lastFlt.Offset != 60 || fs.lastFlt.Sort != "ram_desc" {
		t.Fatalf("unexpected provider detail query forwarding: code=%d flt=%+v", rec.Code, fs.lastFlt)
	}

	// Verify /api/v1/offers?ids=101,102 parses ID filter, invalid ids returns empty, and /api/v1/offers/{id} returns variants
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/offers?ids=101,102", nil))
	if rec.Code != http.StatusOK || len(fs.lastFlt.IDs) != 2 || fs.lastFlt.IDs[0] != 101 || fs.lastFlt.IDs[1] != 102 {
		t.Fatalf("expected parsed IDs [101 102], got code=%d ids=%v", rec.Code, fs.lastFlt.IDs)
	}
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/offers?ids=abc,-1", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"total":0`) {
		t.Fatalf("expected empty result for invalid ids, got code=%d body=%s", rec.Code, rec.Body.String())
	}
	rec = httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/offers/101", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"variants"`) {
		t.Fatalf("expected variants in offer detail response: code=%d body=%s", rec.Code, rec.Body.String())
	}
}
