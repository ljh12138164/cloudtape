package db

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/model"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPostgresCatalogOnlyOffers(t *testing.T) {
	dsn := os.Getenv("CLOUDTAPE_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("CLOUDTAPE_TEST_DATABASE_URL not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	cfg.ConnConfig.RuntimeParams["search_path"] = "pg_temp"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	ddl, err := os.ReadFile("../../migrations/001_init.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, strings.ReplaceAll(string(ddl), "CREATE TABLE IF NOT EXISTS", "CREATE TEMP TABLE")); err != nil {
		t.Fatal(err)
	}
	store := &Store{pool: pool}
	src := config.SourceConfig{Slug: "scaleway", Name: "Scaleway", Category: model.CategoryVPS, Relay: "none", IntervalMinutes: 360, Enabled: true}
	if err = store.SyncProviders(ctx, []config.SourceConfig{src}); err != nil {
		t.Fatal(err)
	}
	var offers []model.RawOffer
	for _, zone := range []string{"fr-par-1", "fr-par-2"} {
		offers = append(offers, model.RawOffer{
			ProviderSlug: src.Slug, Category: src.Category, SubCategory: "instance", OfferKey: "vm:" + zone, Slug: "vm-" + zone, Title: "VM", Datacenter: zone,
			Currency: "EUR", PriceAmount: 0.0006, PriceBasis: "hour", BillingCycle: "hourly", StockStatus: model.StockUnknown,
			Specs: map[string]any{"plan_id": "vm"},
		})
	}
	offers = append(offers, model.RawOffer{
		ProviderSlug: src.Slug, Category: src.Category, SubCategory: "dedicated", OfferKey: "server", Slug: "server", Title: "Metal",
		Currency: "EUR", PriceAmount: 12, PriceBasis: "month", BillingCycle: "monthly", StockStatus: model.StockUnknown,
		Specs: map[string]any{"plan_id": "server", "setup_fee_unknown": true},
	})
	for _, rate := range []float64{1.08, 1.15} {
		summary, err := store.ReconcileSnapshot(ctx, src, offers, "", map[string]float64{"EUR": rate})
		if err != nil || summary.Guarded || summary.InStockCount != 0 || summary.PendingRestockCount != 0 || summary.ChangesCount != 0 {
			t.Fatalf("unexpected stock or FX event: %+v, %v", summary, err)
		}
	}
	maxUSD := 1.0
	for _, tc := range []struct {
		filter OfferFilter
		want   int
	}{
		{OfferFilter{Stock: "in_stock"}, 0},
		{OfferFilter{GroupSKU: true}, 2},
		{OfferFilter{NoSetupFee: true}, 2},
		{OfferFilter{MaxUSD: &maxUSD}, 0},
		{OfferFilter{BillingCycle: "hourly"}, 2},
	} {
		rows, n, err := store.QueryOffers(ctx, tc.filter)
		if err != nil || n != tc.want || len(rows) != tc.want {
			t.Fatalf("filter %+v got %d want %d, %v", tc.filter, n, tc.want, err)
		}
		for _, o := range rows {
			if o.StockStatus != model.StockUnknown || (o.PriceBasis == "hour" && o.NormalizedMonthlyUSD != nil) {
				t.Fatalf("unexpected monthly price or availability: %+v", o)
			}
		}
	}
}
