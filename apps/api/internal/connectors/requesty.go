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

func round6(v float64) float64 {
	return math.Round(v*1e6) / 1e6
}

// RequestyConnector fetches live LLM router pricing from Requesty (zero-auth).
type RequestyConnector struct{ Client vpsClient }

func (c *RequestyConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	endpoint := strings.TrimSpace(src.SourceURL)
	if endpoint == "" {
		endpoint = "https://router.requesty.ai/v1/models"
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
		return res, fmt.Errorf("requesty HTTP %d", resp.StatusCode)
	}

	offers, err := parseRequestyJSON(src.Slug, resp.Body)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseRequestyJSON(providerSlug string, body []byte) ([]model.RawOffer, error) {
	var payload struct {
		Data []struct {
			API                     string   `json:"api"`
			ID                      string   `json:"id"`
			InputPrice              *float64 `json:"input_price"`
			OutputPrice             *float64 `json:"output_price"`
			CachedPrice             *float64 `json:"cached_price"`
			CachingPrice            *float64 `json:"caching_price"`
			ContextWindow           int      `json:"context_window"`
			MaxOutputTokens         int      `json:"max_output_tokens"`
			SupportsCaching         bool     `json:"supports_caching"`
			SupportsVision          bool     `json:"supports_vision"`
			SupportsReasoning       bool     `json:"supports_reasoning"`
			SupportsToolCalling     bool     `json:"supports_tool_calling"`
			SupportsOutputJSONObj   bool     `json:"supports_output_json_object"`
			SupportsOutputJSONSch   bool     `json:"supports_output_json_schema"`
			OpenWeights             bool     `json:"open_weights"`
			DataRetentionPolicy     string   `json:"data_retention_policy"`
			Geolocation             string   `json:"geolocation"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("parse requesty json: %w", err)
	}

	offers := make([]model.RawOffer, 0, len(payload.Data))
	seen := make(map[string]bool)

	for _, m := range payload.Data {
		modelID := strings.TrimSpace(m.ID)
		if modelID == "" || seen[modelID] {
			continue
		}
		if m.API != "" && !strings.EqualFold(m.API, "chat") {
			continue
		}
		if m.InputPrice == nil || m.OutputPrice == nil || *m.InputPrice < 0 || *m.OutputPrice < 0 {
			continue
		}
		seen[modelID] = true

		// Requesty publishes USD per single token; normalize to USD per 1M tokens.
		inPer1M := round6(*m.InputPrice * 1e6)
		outPer1M := round6(*m.OutputPrice * 1e6)
		blended := round6((inPer1M*3.0 + outPer1M) / 4.0)
		isFree := inPer1M == 0 && outPer1M == 0
		isZDR := strings.EqualFold(strings.TrimSpace(m.DataRetentionPolicy), "zdr")

		specs := map[string]any{
			"model_id":       modelID,
			"context_length": m.ContextWindow,
			"input_per_1m":   inPer1M,
			"output_per_1m":  outPer1M,
			"blended_per_1m": blended,
			"is_open_weight": m.OpenWeights,
			"is_free":        isFree,
		}
		if m.CachedPrice != nil && *m.CachedPrice > 0 {
			specs["cache_read_1m"] = round6(*m.CachedPrice * 1e6)
		}
		if m.CachingPrice != nil && *m.CachingPrice > 0 {
			specs["cache_write_1m"] = round6(*m.CachingPrice * 1e6)
		}
		if m.MaxOutputTokens > 0 {
			specs["max_output_tokens"] = m.MaxOutputTokens
		}
		if m.SupportsReasoning {
			specs["supports_reasoning"] = true
		}
		if m.SupportsToolCalling {
			specs["supports_tools"] = true
		}
		if m.SupportsVision {
			specs["supports_vision"] = true
		}
		if m.SupportsOutputJSONObj || m.SupportsOutputJSONSch {
			specs["supports_json"] = true
		}
		if isZDR {
			specs["zdr"] = true
		}
		if geo := strings.TrimSpace(m.Geolocation); geo != "" {
			specs["geolocation"] = geo
		}

		tags := []string{"llm-api", "requesty"}
		if m.OpenWeights {
			tags = append(tags, "open-weight")
		}
		if isFree {
			tags = append(tags, "free")
		}
		if isZDR {
			tags = append(tags, "zdr")
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryAI,
			SubCategory:          "llm-api",
			OfferKey:             "requesty:" + modelID,
			Slug:                 slugify("requesty-" + modelID),
			Title:                modelID,
			Region:               "global",
			Datacenter:           "Requesty LLM Router",
			Currency:             "USD",
			PriceAmount:          outPer1M,
			PriceBasis:           "per_1m_tokens",
			BillingCycle:         "per_1m_out",
			NormalizedMonthlyUSD: ptrFloat(blended),
			UnitMetricUSD:        ptrFloat(inPer1M),
			UnitMetricLabel:      "$/1M In",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://www.requesty.ai/models",
			Specs:                specs,
			Tags:                 tags,
		})
	}
	if len(offers) == 0 {
		return nil, fmt.Errorf("requesty returned 0 priced chat LLM offers")
	}
	return offers, nil
}
