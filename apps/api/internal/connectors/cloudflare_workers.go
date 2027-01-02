package connectors

import (
	"context"
	"fmt"
	"strings"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// CloudflareWorkersConnector parses official Markdown pricing docs for
// Cloudflare Workers and Workers KV (zero-auth, direct CN-reachable).
type CloudflareWorkersConnector struct{ Client vpsClient }

func (c *CloudflareWorkersConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	wResp, err := c.Client.Get(ctx, "https://developers.cloudflare.com/workers/platform/pricing/index.md", src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{
		HTTPStatus:    wResp.StatusCode,
		SourceVersion: wResp.LastModified,
		RawSnippet:    httpfetch.Snippet(wResp.Body, 400),
	}
	if wResp.StatusCode != 200 {
		return res, fmt.Errorf("cloudflare workers pricing HTTP %d", wResp.StatusCode)
	}

	wText := string(wResp.Body)
	baseMonthly := 5.0
	if strings.Contains(wText, "$5") {
		baseMonthly = 5.0
	}
	reqOverage := 0.30
	if m := cfDollarRe.FindStringSubmatch(extractLineContaining(wText, "additional million")); len(m) > 1 {
		if v := parseFloatAny(m[1]); v > 0 {
			reqOverage = v
		}
	}

	offers := []model.RawOffer{
		{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "serverless",
			OfferKey:             "cf:workers-free",
			Slug:                 "cloudflare-workers-free",
			Title:                "Cloudflare Workers Free (100K req/day)",
			Region:               "global",
			Datacenter:           "Global Edge",
			Currency:             "USD",
			PriceAmount:          0,
			PriceBasis:           "month",
			BillingCycle:         "monthly",
			NormalizedMonthlyUSD: ptrFloat(0),
			UnitMetricUSD:        ptrFloat(0),
			UnitMetricLabel:      "$/mo Free",
			StockStatus:          model.StockInStock,
			SourceURL:            "https://developers.cloudflare.com/workers/platform/pricing/",
			Specs: map[string]any{
				"included_requests": "100,000 / day",
				"cpu_time_limit":    "10 ms / invocation",
				"egress_fee":        "$0 (Free)",
			},
			Tags: []string{"serverless", "edge", "free-tier", "zero-egress"},
		},
		{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "serverless",
			OfferKey:             "cf:workers-paid",
			Slug:                 "cloudflare-workers-paid",
			Title:                "Cloudflare Workers Paid (10M req + 30M CPU-ms included)",
			Region:               "global",
			Datacenter:           "Global Edge",
			Currency:             "USD",
			PriceAmount:          baseMonthly,
			PriceBasis:           "month",
			BillingCycle:         "monthly",
			NormalizedMonthlyUSD: ptrFloat(baseMonthly),
			UnitMetricUSD:        ptrFloat(reqOverage),
			UnitMetricLabel:      "$/1M Extra Req",
			StockStatus:          model.StockInStock,
			SourceURL:            "https://developers.cloudflare.com/workers/platform/pricing/",
			Specs: map[string]any{
				"included_requests": "10M / month",
				"extra_requests":    fmt.Sprintf("$%.2f / 1M", reqOverage),
				"included_cpu_ms":   "30M CPU-ms / month",
				"egress_fee":        "$0 (Free)",
			},
			Tags: []string{"serverless", "edge", "workers", "zero-egress"},
		},
	}

	_ = politePause(ctx, 150*time.Millisecond)
	if kvResp, err := c.Client.Get(ctx, "https://developers.cloudflare.com/kv/platform/pricing/index.md", src.Relay, nil); err == nil && kvResp.StatusCode == 200 {
		kvText := string(kvResp.Body)
		storageGB := 0.50
		if m := cfDollarRe.FindStringSubmatch(extractLineContaining(kvText, "/ GB")); len(m) > 1 {
			if v := parseFloatAny(m[1]); v > 0 {
				storageGB = v
			}
		}
		offers = append(offers, model.RawOffer{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "kv-storage",
			OfferKey:             "cf:kv-paid",
			Slug:                 "cloudflare-workers-kv",
			Title:                "Cloudflare Workers KV Storage (1 GB included on Paid)",
			Region:               "global",
			Datacenter:           "Global Edge",
			Currency:             "USD",
			PriceAmount:          storageGB,
			PriceBasis:           "gb_month",
			BillingCycle:         "monthly",
			NormalizedMonthlyUSD: ptrFloat(storageGB),
			UnitMetricUSD:        ptrFloat(storageGB),
			UnitMetricLabel:      "$/GB-mo",
			StockStatus:          model.StockInStock,
			SourceURL:            "https://developers.cloudflare.com/kv/platform/pricing/",
			Specs: map[string]any{
				"included_storage": "1 GB / month",
				"overage_storage":  fmt.Sprintf("$%.2f / GB-month", storageGB),
			},
			Tags: []string{"kv", "edge", "storage"},
		})
	}

	res.Offers = offers
	return res, nil
}

func extractLineContaining(text, needle string) string {
	lowerNeedle := strings.ToLower(needle)
	for _, line := range strings.Split(text, "\n") {
		if strings.Contains(strings.ToLower(line), lowerNeedle) {
			return line
		}
	}
	return ""
}
