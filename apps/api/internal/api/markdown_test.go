package api

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/model"
)

func TestCloudTapeMarkdownEndpointsAndNegotiation(t *testing.T) {
	monthly := 4.99
	st := &fakeStore{
		offers: []model.Offer{
			{
				ID:                   101,
				ProviderSlug:         "hetzner",
				ProviderName:         "Hetzner",
				Category:             model.CategoryVPS,
				SubCategory:          "vps",
				Slug:                 "cx22",
				Title:                "CX22 | 2 vCPU 4GB",
				Region:               "eu",
				Datacenter:           "FSN1",
				Currency:             "EUR",
				PriceAmount:          4.59,
				BillingCycle:         "monthly",
				NormalizedMonthlyUSD: &monthly,
				StockStatus:          model.StockInStock,
				SourceURL:            "https://www.hetzner.com/cloud",
				LastSeenAt:           time.Now().UTC(),
			},
			{
				ID:           102,
				ProviderSlug: "hetzner_auction",
				ProviderName: "Hetzner Auction",
				Category:     model.CategoryVPS,
				Slug:         "sb-999",
				Title:        "AX41-NVMe",
				Region:       "eu",
				Datacenter:   "HEL1",
				Currency:     "EUR",
				PriceAmount:  39.0,
				BillingCycle: "monthly",
				StockStatus:  model.StockInStock,
				IsEphemeral:  true,
				SourceURL:    "https://www.hetzner.com/sb",
				LastSeenAt:   time.Now().UTC(),
			},
		},
		providers: []model.ProviderStatus{
			{
				Slug:         "hetzner",
				Name:         "Hetzner",
				Category:     model.CategoryVPS,
				WebsiteURL:   "https://www.hetzner.com",
				Enabled:      true,
				ActiveCount:  10,
				InStockCount: 9,
				LastError:    "SECRET_INTERNAL_DIAGNOSTIC",
				RelayMode:    "cf_worker_secret",
			},
		},
	}
	cfg := &config.Config{
		PublicSiteURL:   "https://cloud.ljhboard.cn",
		CORSAllowOrigin: "*",
		MaxConcurrency:  1,
		GapBetweenJobs:  3 * time.Second,
	}
	h := New(cfg, st, slog.New(slog.NewTextHandler(io.Discard, nil))).Handler()

	// 1. Negotiated localized home (/zh/ + Accept: text/markdown)
	req := httptest.NewRequest(http.MethodGet, "/zh/", nil)
	req.Header.Set("Accept", "text/markdown, text/html;q=0.9")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /zh/ markdown status=%d body=%s", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); !strings.Contains(ct, "text/markdown") {
		t.Fatalf("expected text/markdown, got %q", ct)
	}
	if vary := rec.Header().Get("Vary"); !strings.Contains(vary, "Accept") {
		t.Fatalf("expected Vary: Accept, got %q", vary)
	}
	if loc := rec.Header().Get("Content-Location"); loc != "https://cloud.ljhboard.cn/zh/index.md" {
		t.Fatalf("unexpected Content-Location: %q", loc)
	}
	if !strings.Contains(rec.Body.String(), "CloudTape 云价带") || !strings.Contains(rec.Body.String(), `CX22 \| 2 vCPU 4GB`) {
		t.Fatalf("unexpected home markdown body: %s", rec.Body.String())
	}

	// 2. Provider detail .md sanitizes internal fields and renders offers
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/providers/hetzner.md", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /providers/hetzner.md status=%d", rec.Code)
	}
	body := rec.Body.String()
	if strings.Contains(body, "SECRET_INTERNAL_DIAGNOSTIC") || strings.Contains(body, "cf_worker_secret") {
		t.Fatalf("provider markdown leaked internal status fields")
	}
	if !strings.Contains(body, "# Hetzner") || !strings.Contains(body, "FSN1") {
		t.Fatalf("provider markdown missing expected content: %s", body)
	}

	// 3. Auctions & Plan detail .md
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/auctions.md", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "AX41-NVMe") {
		t.Fatalf("GET /auctions.md status=%d body=%s", rec.Code, rec.Body.String())
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/plans/hetzner/cx22.md", nil))
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "# CX22 | 2 vCPU 4GB (Hetzner)") {
		t.Fatalf("GET /plans/hetzner/cx22.md status=%d body=%s", rec.Code, rec.Body.String())
	}

	// 4. Internal /status and unknown paths must return 404 even with Accept: text/markdown
	for _, p := range []string{"/status", "/status.md", "/zh/status", "/providers/nope.md", "/regions/mars.md"} {
		req := httptest.NewRequest(http.MethodGet, p, nil)
		req.Header.Set("Accept", "text/markdown")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("%s status=%d, want 404", p, rec.Code)
		}
	}

	// 5. Existing JSON API remains JSON even when Accept mentions text/markdown
	req = httptest.NewRequest(http.MethodGet, "/api/v1/meta", nil)
	req.Header.Set("Accept", "text/markdown, application/json")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("/api/v1/meta should stay JSON, got status=%d ct=%s", rec.Code, rec.Header().Get("Content-Type"))
	}

	// 6. /llms.txt documents Markdown endpoints
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/llms.txt", nil))
	if !strings.Contains(rec.Body.String(), "Accept: text/markdown") || !strings.Contains(rec.Body.String(), "/index.md") {
		t.Fatalf("/llms.txt missing markdown section: %s", rec.Body.String())
	}
}
