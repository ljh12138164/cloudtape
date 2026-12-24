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
	if err := json.Unmarshal(resp.Body, &payload); err != nil {
		return res, fmt.Errorf("parse esimaccess json: %w", err)
	}
	if payload.Timestamp != "" {
		res.SourceVersion = payload.Timestamp
	}

	offers := make([]model.RawOffer, 0, len(payload.Products))
	for _, p := range payload.Products {
		if p.Price <= 0 || p.PackageCode == "" {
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
		tags := []string{"esim", slugify(p.Type)}
		if strings.EqualFold(p.SMS, "yes") {
			tags = append(tags, "sms")
		}
		if p.IPRoute != "" {
			tags = append(tags, "ip-"+strings.ToLower(p.IPRoute))
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         src.Slug,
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
				"ip_route":     p.IPRoute,
				"speed":        p.Speed,
				"operators":    p.Operators,
			},
			Tags: tags,
		})
	}
	res.Offers = offers
	return res, nil
}

// ==================== 2. Airalo Public v2 API (Popular Destinations, Serial) ====================

type AiraloConnector struct{ Client *httpfetch.Client }

func (c *AiraloConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	countries := []string{"japan", "united-states", "singapore", "hong-kong", "united-kingdom", "germany", "south-korea", "thailand", "taiwan", "australia"}
	hdrs := map[string]string{"Accept": "application/json", "Accept-Language": "en"}

	var offers []model.RawOffer
	lastStatus := 0
	lastSnippet := ""

	for i, slug := range countries {
		if i > 0 {
			if err := politePause(ctx, 350*time.Millisecond); err != nil {
				return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, err
			}
		}
		url := fmt.Sprintf("https://www.airalo.com/api/v2/countries/%s", slug)
		resp, err := c.Client.Get(ctx, url, src.Relay, hdrs)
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
				return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, fmt.Errorf("airalo %s HTTP %d", slug, resp.StatusCode)
			}
			continue
		}

		var payload struct {
			Title    string `json:"title"`
			Packages []struct {
				ID          int     `json:"id"`
				Slug        string  `json:"slug"`
				Title       string  `json:"title"`
				Data        string  `json:"data"`
				Validity    string  `json:"validity"`
				Price       float64 `json:"price"`
				IsUnlimited bool    `json:"is_unlimited"`
			} `json:"packages"`
		}
		if err := json.Unmarshal(resp.Body, &payload); err != nil {
			continue
		}
		for _, pkg := range payload.Packages {
			if pkg.Price <= 0 {
				continue
			}
			gb := extractFirstFloat(pkg.Data)
			days := int(extractFirstFloat(pkg.Validity))
			var unitUSD *float64
			if gb > 0 && !pkg.IsUnlimited {
				unitUSD = ptrFloat(pkg.Price / gb)
			}
			tags := []string{"esim", "airalo"}
			if pkg.IsUnlimited {
				tags = append(tags, "unlimited")
			}

			offers = append(offers, model.RawOffer{
				ProviderSlug:         src.Slug,
				Category:             model.CategoryESIM,
				SubCategory:          "single-country",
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
				Specs: map[string]any{
					"location":     payload.Title,
					"data_gb":      gb,
					"data_label":   pkg.Data,
					"days":         days,
					"is_unlimited": pkg.IsUnlimited,
				},
				Tags: tags,
			})
		}
	}

	return &model.FetchResult{
		Offers:     offers,
		HTTPStatus: lastStatus,
		RawSnippet: lastSnippet,
	}, nil
}
