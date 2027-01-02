package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// VercelAIGatewayConnector fetches zero-markup LLM pricing from Vercel AI Gateway (via CF Worker relay).
type VercelAIGatewayConnector struct{ Client vpsClient }

func (c *VercelAIGatewayConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	endpoint := strings.TrimSpace(src.SourceURL)
	if endpoint == "" {
		endpoint = "https://ai-gateway.vercel.sh/v1/models"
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
		return res, fmt.Errorf("vercel ai gateway HTTP %d", resp.StatusCode)
	}

	offers, err := parseVercelAIGatewayJSON(src.Slug, resp.Body)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseTokenPriceString(raw string) (float64, bool) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return 0, false
	}
	v, err := strconv.ParseFloat(s, 64)
	if err != nil || v < 0 {
		return 0, false
	}
	return v, true
}

func parseVercelAIGatewayJSON(providerSlug string, body []byte) ([]model.RawOffer, error) {
	var payload struct {
		Data []struct {
			ID            string   `json:"id"`
			Name          string   `json:"name"`
			Type          string   `json:"type"`
			ContextWindow int      `json:"context_window"`
			MaxTokens     int      `json:"max_tokens"`
			ZDR           string   `json:"zdr"`
			Tags          []string `json:"tags"`
			Modalities    *struct {
				Input  []string `json:"input"`
				Output []string `json:"output"`
			} `json:"modalities"`
			Pricing *struct {
				Input           string `json:"input"`
				Output          string `json:"output"`
				InputCacheRead  string `json:"input_cache_read"`
				InputCacheWrite string `json:"input_cache_write"`
			} `json:"pricing"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("parse vercel ai gateway json: %w", err)
	}

	offers := make([]model.RawOffer, 0, len(payload.Data))
	seen := make(map[string]bool)

	for _, m := range payload.Data {
		modelID := strings.TrimSpace(m.ID)
		if modelID == "" || seen[modelID] {
			continue
		}
		if !strings.EqualFold(strings.TrimSpace(m.Type), "language") {
			continue
		}
		if m.Pricing == nil {
			continue
		}
		inRaw, okIn := parseTokenPriceString(m.Pricing.Input)
		outRaw, okOut := parseTokenPriceString(m.Pricing.Output)
		if !okIn || !okOut {
			continue
		}
		seen[modelID] = true

		// Vercel AI Gateway publishes string USD per single token; normalize to USD per 1M tokens.
		inPer1M := round6(inRaw * 1e6)
		outPer1M := round6(outRaw * 1e6)
		blended := round6((inPer1M*3.0 + outPer1M) / 4.0)
		isFree := inPer1M == 0 && outPer1M == 0

		var isOpenWeight, supportsReasoning, supportsTools, supportsVision, supportsJSON bool
		for _, tg := range m.Tags {
			switch strings.ToLower(strings.TrimSpace(tg)) {
			case "open-weights":
				isOpenWeight = true
			case "reasoning":
				supportsReasoning = true
			case "tool-use":
				supportsTools = true
			case "vision":
				supportsVision = true
			case "structured-output":
				supportsJSON = true
			}
		}
		zdrVal := strings.ToLower(strings.TrimSpace(m.ZDR))
		isZDR := zdrVal != "" && zdrVal != "none"

		specs := map[string]any{
			"model_id":       modelID,
			"context_length": m.ContextWindow,
			"input_per_1m":   inPer1M,
			"output_per_1m":  outPer1M,
			"blended_per_1m": blended,
			"is_open_weight": isOpenWeight,
			"is_free":        isFree,
		}
		if name := strings.TrimSpace(m.Name); name != "" {
			specs["display_name"] = name
		}
		if m.MaxTokens > 0 {
			specs["max_output_tokens"] = m.MaxTokens
		}
		if cr, ok := parseTokenPriceString(m.Pricing.InputCacheRead); ok && cr > 0 {
			specs["cache_read_1m"] = round6(cr * 1e6)
		}
		if cw, ok := parseTokenPriceString(m.Pricing.InputCacheWrite); ok && cw > 0 {
			specs["cache_write_1m"] = round6(cw * 1e6)
		}
		if supportsReasoning {
			specs["supports_reasoning"] = true
		}
		if supportsTools {
			specs["supports_tools"] = true
		}
		if supportsVision {
			specs["supports_vision"] = true
		}
		if supportsJSON {
			specs["supports_json"] = true
		}
		if isZDR {
			specs["zdr"] = true
		}
		if m.Modalities != nil && len(m.Modalities.Input) > 0 {
			outMod := "text"
			if len(m.Modalities.Output) > 0 {
				outMod = strings.Join(m.Modalities.Output, "+")
			}
			specs["modality"] = strings.Join(m.Modalities.Input, "+") + "->" + outMod
		}

		tags := []string{"llm-api", "vercel-ai-gateway"}
		if isOpenWeight {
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
			OfferKey:             "vercel-gw:" + modelID,
			Slug:                 slugify("vercel-gw-" + modelID),
			Title:                modelID,
			Region:               "global",
			Datacenter:           "Vercel AI Gateway (Zero Markup)",
			Currency:             "USD",
			PriceAmount:          outPer1M,
			PriceBasis:           "per_1m_tokens",
			BillingCycle:         "per_1m_out",
			NormalizedMonthlyUSD: ptrFloat(blended),
			UnitMetricUSD:        ptrFloat(inPer1M),
			UnitMetricLabel:      "$/1M In",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://vercel.com/ai-gateway/models",
			Specs:                specs,
			Tags:                 tags,
		})
	}
	if len(offers) == 0 {
		return nil, fmt.Errorf("vercel ai gateway returned 0 priced language offers")
	}
	return offers, nil
}
