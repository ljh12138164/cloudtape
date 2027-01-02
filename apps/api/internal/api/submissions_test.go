package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/model"
)

type alertAffStore struct {
	ReadStore
	alerts []model.OfferHistory
}

func (a *alertAffStore) GetRecentAlerts(ctx context.Context, category, provider, region, eventType string, maxUSD *float64, limit, offset int, includeAuctions bool) ([]model.OfferHistory, error) {
	return a.alerts, nil
}

func TestHandleAlertsEnrichesAffiliateBuyURL(t *testing.T) {
	cfg := &config.Config{
		CORSAllowOrigin:     "*",
		AffiliateConfigJSON: `{"bandwagonhost":{"enabled":true,"url_template":"https://bwh81.net/aff.php?aff=87114&pid={pid}"}}`,
	}
	st := &alertAffStore{
		alerts: []model.OfferHistory{
			{
				ID:           1,
				OfferID:      6600,
				ProviderSlug: "bandwagonhost",
				ProviderName: "BandwagonHost",
				OfferTitle:   "40G KVM",
				SourceURL:    "https://bwh81.net/cart.php?a=add&pid=45",
				Category:     "vps",
				EventType:    "restock",
				Currency:     "USD",
				NewPrice:     99.99,
				NewStock:     "in_stock",
				RecordedAt:   time.Now().UTC(),
			},
		},
	}
	srv := New(cfg, st, nil)
	req := httptest.NewRequest(http.MethodGet, "/api/v1/alerts?provider=bandwagonhost", nil)
	w := httptest.NewRecorder()
	srv.Handler().ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", w.Code, w.Body.String())
	}
	var out struct {
		Items []model.OfferHistory `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatalf("decode failed: %v", err)
	}
	if len(out.Items) != 1 || !out.Items[0].IsAffiliate || out.Items[0].BuyURL != "https://bwh81.net/aff.php?aff=87114&pid=45" {
		t.Fatalf("expected rewritten affiliate buy_url, got %+v", out.Items)
	}
}
