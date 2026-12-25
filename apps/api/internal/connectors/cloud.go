package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// ==================== 1. Porkbun Domain Pricing (Isolating Handshake TLDs) ====================

type PorkbunConnector struct{ Client *httpfetch.Client }

func (c *PorkbunConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("porkbun HTTP %d", resp.StatusCode)
	}

	var payload struct {
		Status  string `json:"status"`
		Pricing map[string]struct {
			Registration string `json:"registration"`
			Renewal      string `json:"renewal"`
			Transfer     string `json:"transfer"`
			SpecialType  string `json:"specialType"`
		} `json:"pricing"`
	}
	if err := json.Unmarshal(resp.Body, &payload); err != nil {
		return res, fmt.Errorf("parse porkbun json: %w", err)
	}
	if strings.ToUpper(payload.Status) != "SUCCESS" {
		return res, fmt.Errorf("porkbun status=%s", payload.Status)
	}

	offers := make([]model.RawOffer, 0, len(payload.Pricing))
	for tld, p := range payload.Pricing {
		// Isolate Handshake non-ICANN TLDs so standard domain comparisons stay clean
		if strings.EqualFold(p.SpecialType, "handshake") {
			continue
		}
		reg := parseFloatAny(p.Registration)
		ren := parseFloatAny(p.Renewal)
		trn := parseFloatAny(p.Transfer)
		if reg <= 0 && ren <= 0 {
			continue
		}
		// 3-year total cost of ownership (1st yr reg + 2 yrs renew) exposes low-first-year traps
		tco3Yr := math.Round((reg+ren*2.0)*100) / 100
		tags := []string{"domain", "icann"}
		if p.SpecialType != "" {
			tags = append(tags, slugify(p.SpecialType))
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "domain",
			OfferKey:             "tld:" + strings.ToLower(tld),
			Slug:                 "tld-" + slugify(tld),
			Title:                fmt.Sprintf(".%s Domain (Porkbun)", tld),
			Region:               "global",
			Datacenter:           "ICANN",
			Currency:             "USD",
			PriceAmount:          reg,
			PriceBasis:           "year",
			BillingCycle:         "annual",
			NormalizedMonthlyUSD: ptrFloat(reg), // annual USD for domain sorting
			UnitMetricUSD:        ptrFloat(ren),
			UnitMetricLabel:      "Renew $/yr",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            fmt.Sprintf("https://porkbun.com/tld/%s", tld),
			Specs: map[string]any{
				"tld":          "." + tld,
				"registration": reg,
				"renewal":      ren,
				"transfer":     trn,
				"tco_3yr":      tco3Yr,
				"special_type": p.SpecialType,
			},
			Tags: tags,
		})
	}
	res.Offers = offers
	return res, nil
}

// ==================== 2. Akamai Linode Managed DB / Object Storage / Volumes ====================

type LinodeInfraConnector struct{ Client *httpfetch.Client }

func (c *LinodeInfraConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	var offers []model.RawOffer
	lastStatus := 200
	lastSnippet := ""

	// 1. Managed Databases
	dbResp, err := c.Client.Get(ctx, "https://api.linode.com/v4/databases/types?page_size=500", src.Relay, nil)
	if err != nil {
		return nil, err
	}
	lastStatus = dbResp.StatusCode
	lastSnippet = httpfetch.Snippet(dbResp.Body, 400)
	if dbResp.StatusCode != 200 {
		return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, fmt.Errorf("linode db types HTTP %d", dbResp.StatusCode)
	}
	var dbPayload struct {
		Data []struct {
			ID      string `json:"id"`
			Label   string `json:"label"`
			Class   string `json:"class"`
			Disk    int    `json:"disk"`
			Memory  int    `json:"memory"`
			VCPUs   int    `json:"vcpus"`
			Engines map[string][]struct {
				Quantity int `json:"quantity"`
				Price    struct {
					Hourly  float64 `json:"hourly"`
					Monthly float64 `json:"monthly"`
				} `json:"price"`
			} `json:"engines"`
		} `json:"data"`
	}
	if err := json.Unmarshal(dbResp.Body, &dbPayload); err == nil {
		for _, item := range dbPayload.Data {
			for eng, nodes := range item.Engines {
				for _, n := range nodes {
					if n.Price.Monthly <= 0 {
						continue
					}
					ramGB := float64(item.Memory) / 1024.0
					var unitUSD *float64
					if ramGB > 0 {
						unitUSD = ptrFloat(n.Price.Monthly / ramGB)
					}
					offers = append(offers, model.RawOffer{
						ProviderSlug:         src.Slug,
						Category:             model.CategoryCloud,
						SubCategory:          "database",
						OfferKey:             fmt.Sprintf("db:%s:%s:%dn", item.ID, eng, n.Quantity),
						Slug:                 slugify(fmt.Sprintf("linode-%s-%s-%dn", eng, item.ID, n.Quantity)),
						Title:                fmt.Sprintf("Linode Managed %s · %s (%d-node)", strings.ToUpper(eng), item.Label, n.Quantity),
						Region:               "global",
						Datacenter:           "Multi-Region",
						Currency:             "USD",
						PriceAmount:          n.Price.Monthly,
						PriceBasis:           "month",
						BillingCycle:         "monthly",
						NormalizedMonthlyUSD: ptrFloat(n.Price.Monthly),
						UnitMetricUSD:        unitUSD,
						UnitMetricLabel:      "$/GB RAM",
						StockStatus:          model.StockInStock,
						IsEphemeral:          false,
						SourceURL:            "https://www.linode.com/pricing/#databases",
						Specs: map[string]any{
							"engine":     eng,
							"nodes":      n.Quantity,
							"vcpu":       item.VCPUs,
							"ram_gb":     ramGB,
							"disk_gb":    item.Disk / 1024,
							"hourly_usd": n.Price.Hourly,
						},
						Tags: []string{"database", eng, item.Class},
					})
				}
			}
		}
	}

	// 2. Object Storage (polite pause)
	_ = politePause(ctx, 200*time.Millisecond)
	if objResp, err := c.Client.Get(ctx, "https://api.linode.com/v4/object-storage/types", src.Relay, nil); err == nil && objResp.StatusCode == 200 {
		var objPayload struct {
			Data []struct {
				ID    string `json:"id"`
				Label string `json:"label"`
				Price struct {
					Hourly  float64 `json:"hourly"`
					Monthly float64 `json:"monthly"`
				} `json:"price"`
			} `json:"data"`
		}
		if json.Unmarshal(objResp.Body, &objPayload) == nil {
			for _, o := range objPayload.Data {
				if o.Price.Monthly <= 0 {
					continue
				}
				offers = append(offers, model.RawOffer{
					ProviderSlug:         src.Slug,
					Category:             model.CategoryCloud,
					SubCategory:          "object-storage",
					OfferKey:             "obj:" + o.ID,
					Slug:                 slugify("linode-" + o.ID),
					Title:                "Linode " + o.Label,
					Region:               "global",
					Datacenter:           "Multi-Region",
					Currency:             "USD",
					PriceAmount:          o.Price.Monthly,
					PriceBasis:           "month",
					BillingCycle:         "monthly",
					NormalizedMonthlyUSD: ptrFloat(o.Price.Monthly),
					UnitMetricUSD:        ptrFloat(o.Price.Monthly),
					UnitMetricLabel:      "$/mo Base",
					StockStatus:          model.StockInStock,
					IsEphemeral:          false,
					SourceURL:            "https://www.linode.com/pricing/#object-storage",
					Specs: map[string]any{
						"hourly_usd": o.Price.Hourly,
					},
					Tags: []string{"object-storage", "s3-compatible"},
				})
			}
		}
	}

	return &model.FetchResult{
		Offers:     offers,
		HTTPStatus: lastStatus,
		RawSnippet: lastSnippet,
	}, nil
}

// ==================== 3. Cloudflare R2 & D1 Official Markdown Pricing ====================

type CloudflareInfraConnector struct{ Client *httpfetch.Client }

var cfDollarRe = regexp.MustCompile(`\$(\d+(?:\.\d+)?)`)

func (c *CloudflareInfraConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	var offers []model.RawOffer
	lastStatus := 0
	lastSnippet := ""

	// R2 Official Markdown
	r2Resp, err := c.Client.Get(ctx, "https://developers.cloudflare.com/r2/pricing/index.md", src.Relay, nil)
	if err != nil {
		return nil, err
	}
	lastStatus = r2Resp.StatusCode
	lastSnippet = httpfetch.Snippet(r2Resp.Body, 400)
	if r2Resp.StatusCode != 200 {
		return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, fmt.Errorf("cf r2 md HTTP %d", r2Resp.StatusCode)
	}
	r2Text := string(r2Resp.Body)
	r2Price := extractPatternDollar(r2Text, `Standard\s+Storage[^|\n]*\|[^|\n]*\$(\d+(?:\.\d+)?)`, 0.015)
	offers = append(offers, model.RawOffer{
		ProviderSlug:         src.Slug,
		Category:             model.CategoryCloud,
		SubCategory:          "object-storage",
		OfferKey:             "cf:r2-standard",
		Slug:                 "cloudflare-r2-standard",
		Title:                "Cloudflare R2 Standard Storage (Zero Egress)",
		Region:               "global",
		Datacenter:           "Global Edge",
		Currency:             "USD",
		PriceAmount:          r2Price,
		PriceBasis:           "gb_month",
		BillingCycle:         "per_gb_mo",
		NormalizedMonthlyUSD: ptrFloat(r2Price * 1000.0), // 1TB/mo comparison baseline
		UnitMetricUSD:        ptrFloat(r2Price),
		UnitMetricLabel:      "$/GB·mo",
		StockStatus:          model.StockInStock,
		IsEphemeral:          false,
		SourceURL:            "https://developers.cloudflare.com/r2/pricing/",
		Specs: map[string]any{
			"egress_fee":      "$0 (Free)",
			"free_tier":       "10 GB/mo · 1M Class A · 10M Class B",
			"per_tb_monthly":  r2Price * 1000.0,
		},
		Tags: []string{"object-storage", "zero-egress", "free-tier"},
	})

	// D1 Official Markdown (polite pause)
	_ = politePause(ctx, 200*time.Millisecond)
	if d1Resp, err := c.Client.Get(ctx, "https://developers.cloudflare.com/d1/platform/pricing/index.md", src.Relay, nil); err == nil && d1Resp.StatusCode == 200 {
		d1Text := string(d1Resp.Body)
		d1Storage := extractPatternDollar(d1Text, `Storage[^|\n]*\|[^|\n]*\$(\d+(?:\.\d+)?)`, 0.75)
		offers = append(offers, model.RawOffer{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryCloud,
			SubCategory:          "database",
			OfferKey:             "cf:d1-sqlite",
			Slug:                 "cloudflare-d1-sqlite",
			Title:                "Cloudflare D1 Serverless SQLite",
			Region:               "global",
			Datacenter:           "Global Edge",
			Currency:             "USD",
			PriceAmount:          d1Storage,
			PriceBasis:           "gb_month",
			BillingCycle:         "per_gb_mo",
			NormalizedMonthlyUSD: ptrFloat(5.0), // Workers Paid base $5/mo
			UnitMetricUSD:        ptrFloat(d1Storage),
			UnitMetricLabel:      "$/GB·mo",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://developers.cloudflare.com/d1/platform/pricing/",
			Specs: map[string]any{
				"engine":    "SQLite",
				"free_tier": "5 GB storage · 5M reads/day · 100k writes/day",
			},
			Tags: []string{"database", "serverless", "free-tier"},
		})
	}

	return &model.FetchResult{
		Offers:        offers,
		HTTPStatus:    lastStatus,
		SourceVersion: r2Resp.LastModified,
		RawSnippet:    lastSnippet,
	}, nil
}

func extractPatternDollar(text, pattern string, fallback float64) float64 {
	re := regexp.MustCompile(`(?i)` + pattern)
	if m := re.FindStringSubmatch(text); len(m) >= 2 {
		if v := parseFloatAny(m[1]); v > 0 {
			return v
		}
	}
	if m := cfDollarRe.FindStringSubmatch(text); len(m) >= 2 {
		if v := parseFloatAny(m[1]); v > 0 {
			return v
		}
	}
	return fallback
}

// ==================== 4. Cloudflare Registrar Wholesale Domain Pricing ====================

type CloudflareRegistrarConnector struct{ Client *httpfetch.Client }

func (c *CloudflareRegistrarConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("cloudflare registrar HTTP %d", resp.StatusCode)
	}
	offers, err := parseCloudflareRegistrarJSON(src.Slug, resp.Body)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseCloudflareRegistrarJSON(providerSlug string, body []byte) ([]model.RawOffer, error) {
	var payload map[string]struct {
		Registration float64 `json:"registration"`
		Renewal      float64 `json:"renewal"`
		UpdatedAt    string  `json:"updatedAt"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("parse cloudflare registrar json: %w", err)
	}
	offers := make([]model.RawOffer, 0, len(payload))
	for rawTLD, p := range payload {
		tld := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(rawTLD), "."))
		if tld == "" || (p.Registration <= 0 && p.Renewal <= 0) {
			continue
		}
		reg := p.Registration
		ren := p.Renewal
		if ren <= 0 {
			ren = reg
		}
		if reg <= 0 {
			reg = ren
		}
		tco3Yr := math.Round((reg+ren*2.0)*100) / 100
		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryCloud,
			SubCategory:          "domain",
			OfferKey:             "cf-tld:" + tld,
			Slug:                 "cf-tld-" + slugify(tld),
			Title:                fmt.Sprintf(".%s Domain (Cloudflare Registrar)", tld),
			Region:               "global",
			Datacenter:           "ICANN",
			Currency:             "USD",
			PriceAmount:          reg,
			PriceBasis:           "year",
			BillingCycle:         "annual",
			NormalizedMonthlyUSD: ptrFloat(reg),
			UnitMetricUSD:        ptrFloat(ren),
			UnitMetricLabel:      "Renew $/yr",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://www.cloudflare.com/products/registrar/",
			Specs: map[string]any{
				"tld":          "." + tld,
				"registration": reg,
				"renewal":      ren,
				"transfer":     ren,
				"tco_3yr":      tco3Yr,
				"updated_at":   p.UpdatedAt,
			},
			Tags: []string{"domain", "icann", "at-cost"},
		})
	}
	return offers, nil
}
