package connectors

import (
	"context"
	"fmt"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// NeonConnector parses Neon's official Markdown pricing plans page (via CF Worker relay from CN).
type NeonConnector struct{ Client vpsClient }

func (c *NeonConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	endpoint := strings.TrimSpace(src.SourceURL)
	if endpoint == "" {
		endpoint = "https://neon.com/docs/introduction/plans.md"
	}
	resp, err := c.Client.Get(ctx, endpoint, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{
		HTTPStatus:    resp.StatusCode,
		SourceVersion: resp.LastModified,
		RawSnippet:    httpfetch.Snippet(resp.Body, 400),
	}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("neon plans HTTP %d", resp.StatusCode)
	}

	text := string(resp.Body)
	launchCU := extractMarkdownDollar(text, `(?i)Compute[^|\n]*\|[^|\n]*\|[^|\n]*\$(\d+(?:\.\d+)?)\s*/\s*CU-hour`, 0.106)
	scaleCU := extractMarkdownDollar(text, `(?i)Compute[^|\n]*\|[^|\n]*\|[^|\n]*\$\d+(?:\.\d+)?[^|\n]*\|[^|\n]*\$(\d+(?:\.\d+)?)\s*/\s*CU-hour`, 0.222)
	storageGB := extractMarkdownDollar(text, `(?i)Storage[^|\n]*\|[^|\n]*\|[^|\n]*\$(\d+(?:\.\d+)?)\s*/\s*GB-month`, 0.35)
	restoreGB := extractMarkdownDollar(text, `(?i)Instant\s+restore[^|\n]*\|[^|\n]*\|[^|\n]*\$(\d+(?:\.\d+)?)\s*/\s*GB-month`, 0.20)

	launchMonthly := round6(launchCU * 100.0)
	scaleMonthly := round6(scaleCU * 100.0)
	storageMonthly := round6(storageGB * 100.0)

	res.Offers = []model.RawOffer{
		{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "database",
			OfferKey:             "neon:free",
			Slug:                 "neon-postgres-free",
			Title:                "Neon Serverless Postgres Free (100 CU-h + 1 GB/proj)",
			Region:               "global",
			Datacenter:           "AWS & Azure Multi-Region",
			Currency:             "USD",
			PriceAmount:          0,
			PriceBasis:           "month",
			BillingCycle:         "monthly",
			NormalizedMonthlyUSD: ptrFloat(0),
			UnitMetricUSD:        ptrFloat(0),
			UnitMetricLabel:      "$/mo Free",
			StockStatus:          model.StockInStock,
			SourceURL:            "https://neon.com/pricing",
			Specs: map[string]any{
				"engine":    "Serverless PostgreSQL",
				"free_tier": "100 CU-h/proj · 1 GB/proj (20 GB total) · 5 GB egress",
				"max_cu":    2,
			},
			Tags: []string{"database", "postgres", "serverless", "free-tier"},
		},
		{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "database",
			OfferKey:             "neon:launch",
			Slug:                 "neon-postgres-launch",
			Title:                "Neon Serverless Postgres Launch (Pay-as-you-go · Up to 16 CU)",
			Region:               "global",
			Datacenter:           "AWS & Azure Multi-Region",
			Currency:             "USD",
			PriceAmount:          launchCU,
			PriceBasis:           "hour",
			BillingCycle:         "per_cu_hr",
			NormalizedMonthlyUSD: ptrFloat(launchMonthly),
			UnitMetricUSD:        ptrFloat(launchCU),
			UnitMetricLabel:      "$/CU·hr",
			StockStatus:          model.StockInStock,
			SourceURL:            "https://neon.com/pricing",
			Specs: map[string]any{
				"engine":          "Serverless PostgreSQL",
				"storage_rate":    fmt.Sprintf("$%g/GB-mo", storageGB),
				"restore_rate":    fmt.Sprintf("$%g/GB-mo", restoreGB),
				"egress_fee":      "500 GB/proj included",
				"baseline_100cu":  launchMonthly,
				"max_cu":          16,
			},
			Tags: []string{"database", "postgres", "serverless", "neon"},
		},
		{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "database",
			OfferKey:             "neon:scale",
			Slug:                 "neon-postgres-scale",
			Title:                "Neon Serverless Postgres Scale (SOC 2 / SLA · Private Link)",
			Region:               "global",
			Datacenter:           "AWS & Azure Multi-Region",
			Currency:             "USD",
			PriceAmount:          scaleCU,
			PriceBasis:           "hour",
			BillingCycle:         "per_cu_hr",
			NormalizedMonthlyUSD: ptrFloat(scaleMonthly),
			UnitMetricUSD:        ptrFloat(scaleCU),
			UnitMetricLabel:      "$/CU·hr",
			StockStatus:          model.StockInStock,
			SourceURL:            "https://neon.com/pricing",
			Specs: map[string]any{
				"engine":         "Serverless PostgreSQL",
				"storage_rate":   fmt.Sprintf("$%g/GB-mo", storageGB),
				"restore_rate":   fmt.Sprintf("$%g/GB-mo", restoreGB),
				"compliance":     "SOC 2 / ISO / HIPAA / Uptime SLA",
				"baseline_100cu": scaleMonthly,
			},
			Tags: []string{"database", "postgres", "serverless", "enterprise"},
		},
		{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "database",
			OfferKey:             "neon:storage",
			Slug:                 "neon-postgres-storage",
			Title:                "Neon Serverless Postgres Storage (Copy-on-Write Branching)",
			Region:               "global",
			Datacenter:           "AWS & Azure Multi-Region",
			Currency:             "USD",
			PriceAmount:          storageGB,
			PriceBasis:           "gb_month",
			BillingCycle:         "per_gb_mo",
			NormalizedMonthlyUSD: ptrFloat(storageMonthly),
			UnitMetricUSD:        ptrFloat(storageGB),
			UnitMetricLabel:      "$/GB·mo",
			StockStatus:          model.StockInStock,
			SourceURL:            "https://neon.com/pricing",
			Specs: map[string]any{
				"engine":         "Serverless PostgreSQL Storage",
				"baseline_100gb": storageMonthly,
				"restore_rate":   fmt.Sprintf("$%g/GB-mo", restoreGB),
				"free_tier":      "1 GB/proj on Free",
			},
			Tags: []string{"database", "postgres", "storage"},
		},
	}
	return res, nil
}
