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

// HuggingFaceRouterConnector reads multi-provider live open-weight LLM token rates
// from HuggingFace Inference Providers (https://router.huggingface.co/v1/models).
type HuggingFaceRouterConnector struct{ Client *httpfetch.Client }

func (c *HuggingFaceRouterConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("huggingface router HTTP %d", resp.StatusCode)
	}
	offers, err := parseHuggingFaceRouterJSON(src.Slug, resp.Body)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseHuggingFaceRouterJSON(providerSlug string, body []byte) ([]model.RawOffer, error) {
	var payload struct {
		Data []struct {
			ID           string `json:"id"`
			Architecture struct {
				InputModalities  []string `json:"input_modalities"`
				OutputModalities []string `json:"output_modalities"`
			} `json:"architecture"`
			Reasoning *struct {
				Mandatory bool `json:"mandatory"`
			} `json:"reasoning"`
			Providers []struct {
				Provider                 string   `json:"provider"`
				ProviderName             string   `json:"provider_name"`
				Status                   string   `json:"status"`
				ContextLength            int      `json:"context_length"`
				MaxCompletionTokens      int      `json:"max_completion_tokens"`
				IsFree                   bool     `json:"is_free"`
				SupportsTools            bool     `json:"supports_tools"`
				SupportsStructuredOutput bool     `json:"supports_structured_output"`
				FirstTokenLatencyMS      float64  `json:"first_token_latency_ms"`
				Throughput               float64  `json:"throughput"`
				Quantization             string   `json:"quantization"`
				SupportedParameters      []string `json:"supported_parameters"`
				Pricing                  *struct {
					Input           *float64 `json:"input"`
					Output          *float64 `json:"output"`
					InputCacheRead  *float64 `json:"input_cache_read"`
					InputCacheWrite *float64 `json:"input_cache_write"`
				} `json:"pricing"`
			} `json:"providers"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("parse huggingface router json: %w", err)
	}

	offers := make([]model.RawOffer, 0, len(payload.Data)*3)
	seen := make(map[string]bool)
	for _, m := range payload.Data {
		modelID := strings.TrimSpace(m.ID)
		if modelID == "" {
			continue
		}
		if len(m.Architecture.OutputModalities) > 0 {
			hasTextOut := false
			for _, om := range m.Architecture.OutputModalities {
				if strings.EqualFold(om, "text") {
					hasTextOut = true
					break
				}
			}
			if !hasTextOut {
				continue
			}
		}
		for _, p := range m.Providers {
			if !strings.EqualFold(strings.TrimSpace(p.Status), "live") || p.Pricing == nil || p.Pricing.Input == nil || p.Pricing.Output == nil {
				continue
			}
			inPer1M := *p.Pricing.Input
			outPer1M := *p.Pricing.Output
			if inPer1M < 0 || outPer1M < 0 {
				continue
			}
			provSlug := strings.TrimSpace(p.Provider)
			if provSlug == "" {
				continue
			}
			offerKey := fmt.Sprintf("hf:%s:%s", modelID, provSlug)
			if seen[offerKey] {
				continue
			}
			seen[offerKey] = true

			provLabel := strings.TrimSpace(p.ProviderName)
			if provLabel == "" {
				provLabel = provSlug
			}
			blended := (inPer1M*3.0 + outPer1M) / 4.0
			isFree := p.IsFree || (inPer1M == 0 && outPer1M == 0)

			supportsReasoning := m.Reasoning != nil
			for _, sp := range p.SupportedParameters {
				if strings.Contains(strings.ToLower(sp), "reasoning") {
					supportsReasoning = true
					break
				}
			}

			specs := map[string]any{
				"model_id":           modelID,
				"inference_provider": provLabel,
				"context_length":     p.ContextLength,
				"input_per_1m":       inPer1M,
				"output_per_1m":      outPer1M,
				"blended_per_1m":     blended,
				"is_open_weight":     true,
				"is_free":            isFree,
			}
			if p.Pricing.InputCacheRead != nil && *p.Pricing.InputCacheRead > 0 {
				specs["cache_read_1m"] = *p.Pricing.InputCacheRead
			}
			if p.Pricing.InputCacheWrite != nil && *p.Pricing.InputCacheWrite > 0 {
				specs["cache_write_1m"] = *p.Pricing.InputCacheWrite
			}
			if p.MaxCompletionTokens > 0 {
				specs["max_output_tokens"] = p.MaxCompletionTokens
			}
			if strings.TrimSpace(p.Quantization) != "" {
				specs["quantization"] = strings.TrimSpace(p.Quantization)
			}
			if p.Throughput > 0 {
				specs["throughput_tps"] = p.Throughput
			}
			if p.FirstTokenLatencyMS > 0 {
				specs["ttft_ms"] = p.FirstTokenLatencyMS
			}
			if len(m.Architecture.InputModalities) > 0 {
				specs["input_modalities"] = m.Architecture.InputModalities
				specs["modality"] = strings.Join(m.Architecture.InputModalities, "+") + "->text"
			}
			if supportsReasoning {
				specs["supports_reasoning"] = true
			}
			if p.SupportsTools {
				specs["supports_tools"] = true
			}
			if p.SupportsStructuredOutput {
				specs["supports_json"] = true
			}

			tags := []string{"llm-api", "huggingface", slugify(provSlug), "open-weight"}
			if isFree {
				tags = append(tags, "free")
			}

			offers = append(offers, model.RawOffer{
				ProviderSlug:         providerSlug,
				Category:             model.CategoryAI,
				SubCategory:          "llm-api",
				OfferKey:             offerKey,
				Slug:                 slugify(modelID + "-" + provSlug),
				Title:                fmt.Sprintf("%s · %s", modelID, provLabel),
				Region:               "global",
				Datacenter:           provLabel,
				Currency:             "USD",
				PriceAmount:          outPer1M,
				PriceBasis:           "per_1m_tokens",
				BillingCycle:         "per_1m_out",
				NormalizedMonthlyUSD: ptrFloat(blended),
				UnitMetricUSD:        ptrFloat(inPer1M),
				UnitMetricLabel:      "$/1M In",
				StockStatus:          model.StockInStock,
				IsEphemeral:          false,
				SourceURL:            "https://huggingface.co/" + modelID,
				Specs:                specs,
				Tags:                 tags,
			})
		}
	}
	if len(offers) == 0 {
		return nil, fmt.Errorf("huggingface router returned 0 live priced offers")
	}
	return offers, nil
}
