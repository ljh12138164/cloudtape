package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// RoamduneConnector fetches Roamdune's public zero-auth B2C travel eSIM catalog.
type RoamduneConnector struct{ Client vpsClient }

type roamdunePlan struct {
	ID           string             `json:"id"`
	PlanName     string             `json:"planName"`
	PlanTitle    string             `json:"planTitle"`
	Provider     string             `json:"provider"`
	Validity     int                `json:"validity"`
	ValidityUnit string             `json:"validityUnit"`
	DataCap      float64            `json:"dataCap"`
	DataUnit     string             `json:"dataUnit"`
	Unlimited    bool               `json:"unlimited"`
	Prices       map[string]float64 `json:"prices"`
	Currency     string             `json:"currency"`
	Link         string             `json:"link"`
	Coverages    []struct {
		Code     string `json:"code"`
		Name     string `json:"name"`
		Networks []struct {
			Name  string   `json:"name"`
			Types []string `json:"types"`
		} `json:"networks"`
	} `json:"coverages"`
	Telephony *struct {
		SMS struct {
			Inbound  bool `json:"inbound"`
			Outbound bool `json:"outbound"`
		} `json:"sms"`
	} `json:"telephony"`
	CanTopUp  bool `json:"canTopUp"`
	Tethering bool `json:"tethering"`
}

func (c *RoamduneConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	endpoint := strings.TrimSpace(src.SourceURL)
	if endpoint == "" {
		endpoint = "https://roamdune.com/api/products"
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
		return res, fmt.Errorf("roamdune HTTP %d", resp.StatusCode)
	}

	offers, err := parseRoamduneJSON(src.Slug, resp.Body)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseRoamduneJSON(providerSlug string, body []byte) ([]model.RawOffer, error) {
	var plans []roamdunePlan
	if err := json.Unmarshal(body, &plans); err != nil {
		return nil, fmt.Errorf("parse roamdune json: %w", err)
	}

	offers := make([]model.RawOffer, 0, len(plans))
	seen := make(map[string]bool)

	for _, p := range plans {
		if p.ID == "" || seen[p.ID] {
			continue
		}
		usd := p.Prices["USD"]
		if usd <= 0 || p.Validity <= 0 {
			continue
		}

		dataGB := p.DataCap
		if strings.EqualFold(strings.TrimSpace(p.DataUnit), "MB") {
			dataGB = p.DataCap / 1024.0
		}
		// Filter <1GB micro-packs unless unlimited (matches eSIM Access & Airalo discipline)
		if !p.Unlimited && dataGB > 0 && dataGB < 1.0 {
			continue
		}
		seen[p.ID] = true

		days := p.Validity
		unit := strings.ToLower(strings.TrimSpace(p.ValidityUnit))
		if strings.HasPrefix(unit, "month") {
			days = p.Validity * 30
		} else if strings.HasPrefix(unit, "week") {
			days = p.Validity * 7
		}

		subCat := "single-country"
		location := "Global"
		countryCode := ""
		var opNames []string
		opSeen := make(map[string]bool)
		has5G, has4G := false, false

		if len(p.Coverages) == 1 {
			location = strings.TrimSpace(p.Coverages[0].Name)
			countryCode = strings.TrimSpace(p.Coverages[0].Code)
		} else if len(p.Coverages) > 1 {
			subCat = "regional"
			location = fmt.Sprintf("Multi-Country (%d)", len(p.Coverages))
		}
		for _, cov := range p.Coverages {
			for _, net := range cov.Networks {
				n := strings.TrimSpace(net.Name)
				if n != "" && !opSeen[n] && len(opNames) < 4 {
					opSeen[n] = true
					opNames = append(opNames, n)
				}
				for _, t := range net.Types {
					up := strings.ToUpper(t)
					if strings.Contains(up, "5G") {
						has5G = true
					} else if strings.Contains(up, "4G") || strings.Contains(up, "LTE") {
						has4G = true
					}
				}
			}
		}

		var unitUSD *float64
		if !p.Unlimited && dataGB > 0 {
			u := math.Round((usd/dataGB)*10000) / 10000
			unitUSD = &u
		}
		dataLabel := "Unlimited"
		if !p.Unlimited && dataGB > 0 {
			dataLabel = fmt.Sprintf("%g GB", math.Round(dataGB*100)/100)
		}

		title := strings.TrimSpace(p.PlanTitle)
		if title == "" {
			title = strings.TrimSpace(p.PlanName)
		}
		if title == "" {
			title = fmt.Sprintf("Roamdune %s · %s / %dd", location, dataLabel, days)
		}

		sourceURL := strings.TrimSpace(p.Link)
		if !strings.HasPrefix(sourceURL, "https://") {
			sourceURL = "https://roamdune.com/"
		}

		tags := []string{"esim", "roamdune", "b2c-retail"}
		if p.Unlimited {
			tags = append(tags, "unlimited")
		}
		hasSMS := p.Telephony != nil && (p.Telephony.SMS.Inbound || p.Telephony.SMS.Outbound)
		if hasSMS {
			tags = append(tags, "sms")
		}

		specs := map[string]any{
			"location":     location,
			"country_code": countryCode,
			"data_gb":      math.Round(dataGB*100) / 100,
			"data_label":   dataLabel,
			"days":         days,
			"is_unlimited": p.Unlimited,
			"channel_type": "B2C Retail",
			"tethering":    p.Tethering,
		}
		if p.CanTopUp {
			specs["reloadable"] = "Yes"
		} else {
			specs["reloadable"] = "No"
		}
		if hasSMS {
			specs["sms"] = "Yes"
		}
		if len(opNames) > 0 {
			specs["operators"] = strings.Join(opNames, ", ")
		}
		if has5G {
			specs["speed"] = "5G"
		} else if has4G {
			specs["speed"] = "4G/LTE"
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryESIM,
			SubCategory:          subCat,
			OfferKey:             "rd:" + p.ID,
			Slug:                 slugify("roamdune-" + title + "-" + p.ID[:minInt(8, len(p.ID))]),
			Title:                title,
			Region:               normalizeRegion(location + " " + countryCode),
			Datacenter:           location,
			Currency:             "USD",
			PriceAmount:          usd,
			PriceBasis:           "plan",
			BillingCycle:         fmt.Sprintf("%dd", days),
			NormalizedMonthlyUSD: ptrFloat(usd),
			UnitMetricUSD:        unitUSD,
			UnitMetricLabel:      "$/GB",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            sourceURL,
			Specs:                specs,
			Tags:                 tags,
		})
	}
	if len(offers) == 0 {
		return nil, fmt.Errorf("roamdune returned 0 valid >=1GB eSIM offers")
	}
	return offers, nil
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
