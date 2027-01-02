package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"os"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// NameSiloConnector fetches ICANN TLD pricing via NameSilo's getPrices API.
// Requires a free zero-spend NAMESILO_API_KEY env var (disabled by default in providers.yaml).
type NameSiloConnector struct {
	Client vpsClient
	APIKey string
}

func (c *NameSiloConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	apiKey := strings.TrimSpace(c.APIKey)
	if apiKey == "" {
		apiKey = strings.TrimSpace(os.Getenv("NAMESILO_API_KEY"))
	}
	if apiKey == "" {
		return nil, fmt.Errorf("NAMESILO_API_KEY not configured (free NameSilo account key required)")
	}

	baseURL := strings.TrimSpace(src.SourceURL)
	if baseURL == "" {
		baseURL = "https://www.namesilo.com/api/getPrices?version=1&type=json"
	}
	u, err := url.Parse(baseURL)
	if err != nil {
		return nil, err
	}
	q := u.Query()
	q.Set("key", apiKey)
	u.RawQuery = q.Encode()

	resp, err := c.Client.Get(ctx, u.String(), src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{
		HTTPStatus:    resp.StatusCode,
		SourceVersion: resp.LastModified,
		RawSnippet:    httpfetch.Snippet(resp.Body, 400),
	}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("namesilo HTTP %d", resp.StatusCode)
	}

	offers, err := parseNameSiloJSON(src.Slug, resp.Body)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseNameSiloJSON(providerSlug string, body []byte) ([]model.RawOffer, error) {
	var raw struct {
		Reply map[string]json.RawMessage `json:"reply"`
	}
	if err := json.Unmarshal(body, &raw); err != nil {
		return nil, fmt.Errorf("parse namesilo json: %w", err)
	}
	if codeRaw, ok := raw.Reply["code"]; ok {
		var code int
		if json.Unmarshal(codeRaw, &code) == nil && code != 300 {
			var detail string
			_ = json.Unmarshal(raw.Reply["detail"], &detail)
			return nil, fmt.Errorf("namesilo reply code=%d detail=%s", code, detail)
		}
	}

	offers := make([]model.RawOffer, 0, len(raw.Reply))
	for tldKey, val := range raw.Reply {
		if tldKey == "code" || tldKey == "detail" {
			continue
		}
		var item struct {
			Registration any `json:"registration"`
			Renew        any `json:"renew"`
			Transfer     any `json:"transfer"`
		}
		if err := json.Unmarshal(val, &item); err != nil {
			continue
		}
		reg := parseFloatAny(item.Registration)
		ren := parseFloatAny(item.Renew)
		trn := parseFloatAny(item.Transfer)
		if reg <= 0 && ren <= 0 {
			continue
		}
		if ren <= 0 {
			ren = reg
		}
		if reg <= 0 {
			reg = ren
		}
		tld := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(tldKey), "."))
		tco3Yr := math.Round((reg+ren*2.0)*100) / 100

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryCloud,
			SubCategory:          "domain",
			OfferKey:             "ns-tld:" + tld,
			Slug:                 "ns-tld-" + slugify(tld),
			Title:                fmt.Sprintf(".%s Domain (NameSilo)", tld),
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
			SourceURL:            "https://www.namesilo.com/pricing",
			Specs: map[string]any{
				"tld":          "." + tld,
				"registration": reg,
				"renewal":      ren,
				"transfer":     trn,
				"tco_3yr":      tco3Yr,
			},
			Tags: []string{"domain", "icann", "namesilo"},
		})
	}
	if len(offers) == 0 {
		return nil, fmt.Errorf("namesilo returned 0 valid TLD offers")
	}
	return offers, nil
}
