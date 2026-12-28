package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// ==================== 1. eSIM Access Global Public JSON (3,298 plans) ====================

type ESIMAccessConnector struct{ Client *httpfetch.Client }

func (c *ESIMAccessConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("esimaccess HTTP %d", resp.StatusCode)
	}

	offers, ts, err := parseESIMAccessJSON(src.Slug, resp.Body)
	if err != nil {
		return res, err
	}
	if ts != "" {
		res.SourceVersion = ts
	}
	res.Offers = offers
	return res, nil
}

func parseESIMAccessJSON(providerSlug string, body []byte) ([]model.RawOffer, string, error) {
	var payload struct {
		Timestamp string `json:"timestamp"`
		Products  []struct {
			Slug         string  `json:"slug"`
			Name         string  `json:"name"`
			PackageCode  string  `json:"packageCode"`
			Code         string  `json:"code"`
			Type         string  `json:"type"`
			LocationName string  `json:"locationName"`
			Price        float64 `json:"price"`
			VolumeGB     float64 `json:"volumeGB"`
			VolumeDisp   string  `json:"volumeDisplay"`
			Days         int     `json:"days"`
			CostPerGB    float64 `json:"costPerGB"`
			SMS          string  `json:"sms"`
			Reloadable   string  `json:"reloadable"`
			IPRoute      string  `json:"ipRoute"`
			Speed        string  `json:"speed"`
			Operators    string  `json:"operators"`
		} `json:"products"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, "", fmt.Errorf("parse esimaccess json: %w", err)
	}

	offers := make([]model.RawOffer, 0, len(payload.Products))
	for _, p := range payload.Products {
		if p.Price <= 0 || p.PackageCode == "" {
			continue
		}
		// Filter <1GB micro-packs (e.g. 100MB/500MB) that distort entry price floors
		if p.VolumeGB > 0 && p.VolumeGB < 1.0 {
			continue
		}
		costGB := p.CostPerGB
		if costGB <= 0 && p.VolumeGB > 0 {
			costGB = p.Price / p.VolumeGB
		}
		var unitUSD *float64
		if costGB > 0 {
			unitUSD = ptrFloat(costGB)
		}
		tags := []string{"esim", "b2b-wholesale", slugify(p.Type)}
		if strings.EqualFold(p.SMS, "yes") {
			tags = append(tags, "sms")
		}
		if p.IPRoute != "" {
			tags = append(tags, "ip-"+strings.ToLower(p.IPRoute))
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryESIM,
			SubCategory:          slugify(p.Type),
			OfferKey:             "ea:" + p.PackageCode,
			Slug:                 slugify(p.Slug + "-" + p.PackageCode),
			Title:                p.Name,
			Region:               normalizeRegion(p.LocationName + " " + p.Code),
			Datacenter:           p.LocationName,
			Currency:             "USD",
			PriceAmount:          p.Price,
			PriceBasis:           "plan",
			BillingCycle:         fmt.Sprintf("%dd", p.Days),
			NormalizedMonthlyUSD: ptrFloat(p.Price),
			UnitMetricUSD:        unitUSD,
			UnitMetricLabel:      "$/GB",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://app.esimaccess.com/public/current-price",
			Specs: map[string]any{
				"package_code": p.PackageCode,
				"country_code": p.Code,
				"location":     p.LocationName,
				"data_gb":      p.VolumeGB,
				"data_label":   p.VolumeDisp,
				"days":         p.Days,
				"cost_per_gb":  costGB,
				"sms":          p.SMS,
				"reloadable":   p.Reloadable,
				"ip_route":     p.IPRoute,
				"speed":        p.Speed,
				"operators":    p.Operators,
				"channel_type": "B2B Wholesale",
			},
			Tags: tags,
		})
	}
	return offers, payload.Timestamp, nil
}

// ==================== 2. Airalo Public v2 API (Popular Destinations, Serial) ====================

type AiraloConnector struct{ Client *httpfetch.Client }

type airaloTarget struct {
	slug        string
	endpoint    string
	subCategory string
}

func airaloTargets() []airaloTarget {
	countries := []string{
		"japan", "united-states", "singapore", "hong-kong", "united-kingdom",
		"germany", "south-korea", "thailand", "taiwan", "australia",
		"france", "italy", "spain", "canada", "vietnam",
		"malaysia", "indonesia", "switzerland",
	}
	regions := []string{"europe", "asia", "eu-plus-uk", "north-america", "oceania"}
	out := make([]airaloTarget, 0, len(countries)+len(regions))
	for _, slug := range countries {
		out = append(out, airaloTarget{
			slug:        slug,
			endpoint:    fmt.Sprintf("https://www.airalo.com/api/v2/countries/%s", slug),
			subCategory: "single-country",
		})
	}
	for _, slug := range regions {
		out = append(out, airaloTarget{
			slug:        slug,
			endpoint:    fmt.Sprintf("https://www.airalo.com/api/v2/regions/%s", slug),
			subCategory: "regional",
		})
	}
	return out
}

func (c *AiraloConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	targets := airaloTargets()
	hdrs := map[string]string{"Accept": "application/json", "Accept-Language": "en"}

	var offers []model.RawOffer
	seenIDs := make(map[int]bool)
	lastStatus := 0
	lastSnippet := ""

	for i, tgt := range targets {
		if i > 0 {
			if err := politePause(ctx, 250*time.Millisecond); err != nil {
				return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, err
			}
		}
		resp, err := c.Client.Get(ctx, tgt.endpoint, src.Relay, hdrs)
		if err != nil {
			if i == 0 {
				return nil, err
			}
			continue
		}
		lastStatus = resp.StatusCode
		lastSnippet = httpfetch.Snippet(resp.Body, 400)
		if resp.StatusCode != 200 {
			if i == 0 {
				return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, fmt.Errorf("airalo %s HTTP %d", tgt.slug, resp.StatusCode)
			}
			continue
		}
		slug := tgt.slug
		subCat := tgt.subCategory

		var payload struct {
			Title    string `json:"title"`
			Packages []struct {
				ID              int     `json:"id"`
				Slug            string  `json:"slug"`
				Title           string  `json:"title"`
				Data            string  `json:"data"`
				Validity        string  `json:"validity"`
				Price           float64 `json:"price"`
				IsUnlimited     bool    `json:"is_unlimited"`
				Text            any     `json:"text"`
				FairUsagePolicy string  `json:"fair_usage_policy"`
				Operator        *struct {
					IsKYCVerify      int    `json:"is_kyc_verify"`
					Rechargeability  bool   `json:"rechargeability"`
					ActivationPolicy string `json:"activation_policy"`
					Networks         []struct {
						Network     string `json:"network"`
						ServiceType string `json:"service_type"`
					} `json:"networks"`
				} `json:"operator"`
			} `json:"packages"`
		}
		if err := json.Unmarshal(resp.Body, &payload); err != nil {
			continue
		}
		for _, pkg := range payload.Packages {
			if pkg.Price <= 0 || seenIDs[pkg.ID] {
				continue
			}
			seenIDs[pkg.ID] = true
			gb := extractFirstFloat(pkg.Data)
			if !pkg.IsUnlimited && gb > 0 && gb < 1.0 {
				continue
			}
			days := int(extractFirstFloat(pkg.Validity))
			var unitUSD *float64
			if gb > 0 && !pkg.IsUnlimited {
				unitUSD = ptrFloat(pkg.Price / gb)
			}
			tags := []string{"esim", "airalo", "b2c-retail"}
			if pkg.IsUnlimited {
				tags = append(tags, "unlimited")
			}

			airSpecs := map[string]any{
				"location":     payload.Title,
				"data_gb":      gb,
				"data_label":   pkg.Data,
				"days":         days,
				"is_unlimited": pkg.IsUnlimited,
				"channel_type": "B2C Retail",
			}
			if pkg.Text != nil && fmt.Sprint(pkg.Text) != "" && fmt.Sprint(pkg.Text) != "0" {
				airSpecs["sms"] = "Yes"
				tags = append(tags, "sms")
			}
			if strings.TrimSpace(pkg.FairUsagePolicy) != "" {
				airSpecs["fup"] = strings.TrimSpace(pkg.FairUsagePolicy)
			}
			if pkg.Operator != nil {
				if pkg.Operator.Rechargeability {
					airSpecs["reloadable"] = "Yes"
				} else {
					airSpecs["reloadable"] = "No"
				}
				airSpecs["kyc_required"] = pkg.Operator.IsKYCVerify > 0
				if pkg.Operator.ActivationPolicy != "" {
					airSpecs["activation_policy"] = pkg.Operator.ActivationPolicy
				}
				if len(pkg.Operator.Networks) > 0 {
					nets := make([]string, 0, len(pkg.Operator.Networks))
					has5G, has4G := false, false
					for _, n := range pkg.Operator.Networks {
						if n.Network != "" {
							nets = append(nets, n.Network)
						}
						st := strings.ToUpper(n.ServiceType)
						if strings.Contains(st, "5G") {
							has5G = true
						} else if strings.Contains(st, "4G") || strings.Contains(st, "LTE") {
							has4G = true
						}
					}
					if len(nets) > 0 {
						airSpecs["operators"] = strings.Join(nets, ", ")
					}
					if has5G {
						airSpecs["speed"] = "5G"
					} else if has4G {
						airSpecs["speed"] = "4G/LTE"
					}
				}
			}

			offers = append(offers, model.RawOffer{
				ProviderSlug:         src.Slug,
				Category:             model.CategoryESIM,
				SubCategory:          subCat,
				OfferKey:             fmt.Sprintf("airalo:%d", pkg.ID),
				Slug:                 slugify(slug + "-" + pkg.Slug),
				Title:                fmt.Sprintf("Airalo %s · %s", payload.Title, pkg.Title),
				Region:               normalizeRegion(payload.Title + " " + slug),
				Datacenter:           payload.Title,
				Currency:             "USD",
				PriceAmount:          pkg.Price,
				PriceBasis:           "plan",
				BillingCycle:         pkg.Validity,
				NormalizedMonthlyUSD: ptrFloat(pkg.Price),
				UnitMetricUSD:        unitUSD,
				UnitMetricLabel:      "$/GB",
				StockStatus:          model.StockInStock,
				IsEphemeral:          false,
				SourceURL:            fmt.Sprintf("https://www.airalo.com/%s-esim", slug),
				Specs:                airSpecs,
				Tags:                 tags,
			})
		}
	}

	return &model.FetchResult{
		Offers:     offers,
		HTTPStatus: lastStatus,
		RawSnippet: lastSnippet,
	}, nil
}
