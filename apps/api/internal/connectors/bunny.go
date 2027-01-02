package connectors

import (
	"context"
	"fmt"
	"regexp"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// BunnyNetConnector parses official Markdown pricing docs for Bunny CDN and Bunny Edge Storage.
type BunnyNetConnector struct{ Client vpsClient }

func extractMarkdownDollar(text, pattern string, fallback float64) float64 {
	re, err := regexp.Compile(pattern)
	if err != nil {
		return fallback
	}
	if m := re.FindStringSubmatch(text); len(m) > 1 {
		if v := parseFloatAny(m[1]); v > 0 {
			return v
		}
	}
	return fallback
}

func (c *BunnyNetConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	cdnResp, err := c.Client.Get(ctx, "https://bunny.net/docs/cdn/pricing.md", src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{
		HTTPStatus:    cdnResp.StatusCode,
		SourceVersion: cdnResp.LastModified,
		RawSnippet:    httpfetch.Snippet(cdnResp.Body, 400),
	}
	if cdnResp.StatusCode != 200 {
		return res, fmt.Errorf("bunny cdn pricing HTTP %d", cdnResp.StatusCode)
	}

	cdnText := string(cdnResp.Body)
	euNaRate := extractMarkdownDollar(cdnText, `(?i)Europe\s*&\s*North\s*America[^|\n]*\|[^|\n]*\\?\$(\d+(?:\.\d+)?)`, 0.01)
	asiaRate := extractMarkdownDollar(cdnText, `(?i)Asia\s*&\s*Oceania[^|\n]*\|[^|\n]*\\?\$(\d+(?:\.\d+)?)`, 0.03)
	volRate := extractMarkdownDollar(cdnText, `(?i)First\s*500\s*TB[^|\n]*\|[^|\n]*\\?\$(\d+(?:\.\d+)?)`, 0.005)

	offers := []model.RawOffer{
		{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "cdn",
			OfferKey:             "bunny:cdn-standard-eu-na",
			Slug:                 "bunny-cdn-standard-eu-na",
			Title:                "Bunny CDN Standard (EU & North America · 119 PoPs)",
			Region:               "eu",
			Datacenter:           "119 Global PoPs (EU & NA)",
			Currency:             "USD",
			PriceAmount:          euNaRate,
			PriceBasis:           "gb",
			BillingCycle:         "per_gb",
			NormalizedMonthlyUSD: ptrFloat(euNaRate * 1000.0), // 1TB/mo baseline
			UnitMetricUSD:        ptrFloat(euNaRate),
			UnitMetricLabel:      "$/GB",
			StockStatus:          model.StockInStock,
			SourceURL:            "https://bunny.net/pricing/",
			Specs: map[string]any{
				"engine":         "CDN Standard (119 PoPs)",
				"egress_fee":     fmt.Sprintf("$%g/GB", euNaRate),
				"free_tier":      "$1/mo minimum · Pay-as-you-go",
				"per_tb_monthly": euNaRate * 1000.0,
			},
			Tags: []string{"cdn", "bunny", "edge"},
		},
		{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "cdn",
			OfferKey:             "bunny:cdn-standard-asia",
			Slug:                 "bunny-cdn-standard-asia",
			Title:                "Bunny CDN Standard (Asia & Oceania · 119 PoPs)",
			Region:               "sg",
			Datacenter:           "119 Global PoPs (Asia & Oceania)",
			Currency:             "USD",
			PriceAmount:          asiaRate,
			PriceBasis:           "gb",
			BillingCycle:         "per_gb",
			NormalizedMonthlyUSD: ptrFloat(asiaRate * 1000.0),
			UnitMetricUSD:        ptrFloat(asiaRate),
			UnitMetricLabel:      "$/GB",
			StockStatus:          model.StockInStock,
			SourceURL:            "https://bunny.net/pricing/",
			Specs: map[string]any{
				"engine":         "CDN Standard (119 PoPs)",
				"egress_fee":     fmt.Sprintf("$%g/GB", asiaRate),
				"free_tier":      "$1/mo minimum · Pay-as-you-go",
				"per_tb_monthly": asiaRate * 1000.0,
			},
			Tags: []string{"cdn", "bunny", "edge", "asia"},
		},
		{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "cdn",
			OfferKey:             "bunny:cdn-volume",
			Slug:                 "bunny-cdn-volume",
			Title:                "Bunny CDN Volume Tier (High Bandwidth · 10 PoPs)",
			Region:               "global",
			Datacenter:           "10 High-BW PoPs (Global Flat)",
			Currency:             "USD",
			PriceAmount:          volRate,
			PriceBasis:           "gb",
			BillingCycle:         "per_gb",
			NormalizedMonthlyUSD: ptrFloat(volRate * 1000.0),
			UnitMetricUSD:        ptrFloat(volRate),
			UnitMetricLabel:      "$/GB",
			StockStatus:          model.StockInStock,
			SourceURL:            "https://bunny.net/pricing/",
			Specs: map[string]any{
				"engine":         "CDN Volume (10 PoPs)",
				"egress_fee":     fmt.Sprintf("$%g/GB (First 500 TB)", volRate),
				"free_tier":      "$1/mo minimum · Flat global rate",
				"per_tb_monthly": volRate * 1000.0,
			},
			Tags: []string{"cdn", "bunny", "volume"},
		},
	}

	_ = politePause(ctx, 150*time.Millisecond)
	if stResp, err := c.Client.Get(ctx, "https://bunny.net/docs/storage/pricing.md", src.Relay, nil); err == nil && stResp.StatusCode == 200 {
		stText := string(stResp.Body)
		hddRate := extractMarkdownDollar(stText, `(?is)Standard\s*\(HDD\)[\s\S]{0,240}Single\s*region[^0-9$]*\\?\$(\d+(?:\.\d+)?)`, 0.01)
		ssdRate := extractMarkdownDollar(stText, `(?is)Edge\s*\(SSD\)[\s\S]{0,240}Single\s*region[^0-9$]*\\?\$(\d+(?:\.\d+)?)`, 0.02)

		offers = append(offers,
			model.RawOffer{
				ProviderSlug:         src.Slug,
				Category:             model.CategoryCloud,
				SubCategory:          "object-storage",
				OfferKey:             "bunny:storage-standard",
				Slug:                 "bunny-edge-storage-hdd",
				Title:                "Bunny Edge Storage Standard HDD (1 Region · Free CDN Egress)",
				Region:               "global",
				Datacenter:           "Up to 9 Regions (RAID 6)",
				Currency:             "USD",
				PriceAmount:          hddRate,
				PriceBasis:           "gb_month",
				BillingCycle:         "per_gb_mo",
				NormalizedMonthlyUSD: ptrFloat(hddRate * 1000.0),
				UnitMetricUSD:        ptrFloat(hddRate),
				UnitMetricLabel:      "$/GB·mo",
				StockStatus:          model.StockInStock,
				SourceURL:            "https://bunny.net/pricing/",
				Specs: map[string]any{
					"engine":         "Edge Storage (HDD)",
					"egress_fee":     "$0 to CDN / Free API",
					"free_tier":      "$1/mo min · No API fees",
					"per_tb_monthly": hddRate * 1000.0,
				},
				Tags: []string{"object-storage", "bunny", "zero-egress"},
			},
			model.RawOffer{
				ProviderSlug:         src.Slug,
				Category:             model.CategoryCloud,
				SubCategory:          "object-storage",
				OfferKey:             "bunny:storage-edge",
				Slug:                 "bunny-edge-storage-ssd",
				Title:                "Bunny Edge Storage Edge SSD (1 Region · Free CDN Egress)",
				Region:               "global",
				Datacenter:           "Up to 15 NVMe/SSD Regions",
				Currency:             "USD",
				PriceAmount:          ssdRate,
				PriceBasis:           "gb_month",
				BillingCycle:         "per_gb_mo",
				NormalizedMonthlyUSD: ptrFloat(ssdRate * 1000.0),
				UnitMetricUSD:        ptrFloat(ssdRate),
				UnitMetricLabel:      "$/GB·mo",
				StockStatus:          model.StockInStock,
				SourceURL:            "https://bunny.net/pricing/",
				Specs: map[string]any{
					"engine":         "Edge Storage (SSD)",
					"egress_fee":     "$0 to CDN / Free API",
					"free_tier":      "$1/mo min · No API fees",
					"per_tb_monthly": ssdRate * 1000.0,
				},
				Tags: []string{"object-storage", "bunny", "ssd", "zero-egress"},
			},
		)
	}

	res.Offers = offers
	return res, nil
}
