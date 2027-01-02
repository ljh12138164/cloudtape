package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// ChutesConnector fetches live open-weight LLM inference pricing from Chutes AI (zero-auth).
type ChutesConnector struct{ Client vpsClient }

func (c *ChutesConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	endpoint := strings.TrimSpace(src.SourceURL)
	if endpoint == "" {
		endpoint = "https://llm.chutes.ai/v1/models"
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
		return res, fmt.Errorf("chutes HTTP %d", resp.StatusCode)
	}

	offers, err := parseChutesJSON(src.Slug, resp.Body)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseChutesJSON(providerSlug string, body []byte) ([]model.RawOffer, error) {
	var payload struct {
		Data []struct {
			ID                  string   `json:"id"`
			Root                string   `json:"root"`
			Quantization        string   `json:"quantization"`
			ContextLength       int      `json:"context_length"`
			MaxOutputLength     int      `json:"max_output_length"`
			InputModalities     []string `json:"input_modalities"`
			OutputModalities    []string `json:"output_modalities"`
			SupportedFeatures   []string `json:"supported_features"`
			ConfidentialCompute bool     `json:"confidential_compute"`
			Pricing             *struct {
				Prompt         *float64 `json:"prompt"`
				Completion     *float64 `json:"completion"`
				InputCacheRead *float64 `json:"input_cache_read"`
			} `json:"pricing"`
			Price *struct {
				Input          *struct{ USD *float64 `json:"usd"` } `json:"input"`
				Output         *struct{ USD *float64 `json:"usd"` } `json:"output"`
				InputCacheRead *struct{ USD *float64 `json:"usd"` } `json:"input_cache_read"`
			} `json:"price"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("parse chutes json: %w", err)
	}

	offers := make([]model.RawOffer, 0, len(payload.Data))
	seen := make(map[string]bool)

	for _, m := range payload.Data {
		modelID := strings.TrimSpace(m.ID)
		if modelID == "" || seen[modelID] {
			continue
		}
		if len(m.OutputModalities) > 0 {
			hasText := false
			for _, om := range m.OutputModalities {
				if strings.EqualFold(om, "text") {
					hasText = true
					break
				}
			}
			if !hasText {
				continue
			}
		}

		var inPtr, outPtr, cachePtr *float64
		if m.Pricing != nil {
			inPtr = m.Pricing.Prompt
			outPtr = m.Pricing.Completion
			cachePtr = m.Pricing.InputCacheRead
		}
		if inPtr == nil && m.Price != nil && m.Price.Input != nil {
			inPtr = m.Price.Input.USD
		}
		if outPtr == nil && m.Price != nil && m.Price.Output != nil {
			outPtr = m.Price.Output.USD
		}
		if cachePtr == nil && m.Price != nil && m.Price.InputCacheRead != nil {
			cachePtr = m.Price.InputCacheRead.USD
		}
		if inPtr == nil || outPtr == nil || *inPtr < 0 || *outPtr < 0 {
			continue
		}
		seen[modelID] = true

		inPer1M := *inPtr
		outPer1M := *outPtr
		blended := (inPer1M*3.0 + outPer1M) / 4.0
		isFree := inPer1M == 0 && outPer1M == 0

		specs := map[string]any{
			"model_id":       modelID,
			"context_length": m.ContextLength,
			"input_per_1m":   inPer1M,
			"output_per_1m":  outPer1M,
			"blended_per_1m": blended,
			"is_open_weight": true,
			"is_free":        isFree,
		}
		if cachePtr != nil && *cachePtr > 0 {
			specs["cache_read_1m"] = *cachePtr
		}
		if m.MaxOutputLength > 0 {
			specs["max_output_tokens"] = m.MaxOutputLength
		}
		if q := strings.TrimSpace(m.Quantization); q != "" {
			specs["quantization"] = strings.ToUpper(q)
		}
		if len(m.InputModalities) > 0 {
			specs["modality"] = strings.Join(m.InputModalities, "+") + "->text"
		}
		if m.ConfidentialCompute {
			specs["tee"] = true
		}
		for _, feat := range m.SupportedFeatures {
			switch strings.ToLower(strings.TrimSpace(feat)) {
			case "reasoning":
				specs["supports_reasoning"] = true
			case "tools":
				specs["supports_tools"] = true
			case "json_mode", "structured_outputs":
				specs["supports_json"] = true
			}
		}

		tags := []string{"llm-api", "chutes", "open-weight"}
		if isFree {
			tags = append(tags, "free")
		}
		if m.ConfidentialCompute {
			tags = append(tags, "tee")
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryAI,
			SubCategory:          "llm-api",
			OfferKey:             "chutes:" + modelID,
			Slug:                 slugify("chutes-" + modelID),
			Title:                modelID,
			Region:               "global",
			Datacenter:           "Chutes Decentralized GPU",
			Currency:             "USD",
			PriceAmount:          outPer1M,
			PriceBasis:           "per_1m_tokens",
			BillingCycle:         "per_1m_out",
			NormalizedMonthlyUSD: ptrFloat(blended),
			UnitMetricUSD:        ptrFloat(inPer1M),
			UnitMetricLabel:      "$/1M In",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://chutes.ai/",
			Specs:                specs,
			Tags:                 tags,
		})
	}
	if len(offers) == 0 {
		return nil, fmt.Errorf("chutes returned 0 priced text LLM offers")
	}
	return offers, nil
}
