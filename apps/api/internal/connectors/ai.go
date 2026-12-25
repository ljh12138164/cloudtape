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

// ==================== 1. OpenRouter Models API ====================

type OpenRouterConnector struct{ Client *httpfetch.Client }

func (c *OpenRouterConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("openrouter HTTP %d", resp.StatusCode)
	}

	offers, err := parseOpenRouterJSON(src.Slug, resp.Body)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseOpenRouterJSON(providerSlug string, body []byte) ([]model.RawOffer, error) {
	var payload struct {
		Data []struct {
			ID            string `json:"id"`
			Name          string `json:"name"`
			ContextLength int    `json:"context_length"`
			IsOpenWeight  bool   `json:"is_open_weight"`
			Architecture  struct {
				Modality         string   `json:"modality"`
				InputModalities  []string `json:"input_modalities"`
				OutputModalities []string `json:"output_modalities"`
			} `json:"architecture"`
			TopProvider struct {
				MaxCompletionTokens int `json:"max_completion_tokens"`
			} `json:"top_provider"`
			SupportedParameters []string `json:"supported_parameters"`
			Pricing             struct {
				Prompt          string `json:"prompt"`
				Completion      string `json:"completion"`
				InputCacheRead  string `json:"input_cache_read"`
				InputCacheWrite string `json:"input_cache_write"`
				Request         string `json:"request"`
				Image           string `json:"image"`
				Audio           string `json:"audio"`
			} `json:"pricing"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("parse openrouter json: %w", err)
	}

	offers := make([]model.RawOffer, 0, len(payload.Data))
	for _, m := range payload.Data {
		inPer1M := parseFloatAny(m.Pricing.Prompt) * 1_000_000
		outPer1M := parseFloatAny(m.Pricing.Completion) * 1_000_000
		cachePer1M := parseFloatAny(m.Pricing.InputCacheRead) * 1_000_000
		cacheWritePer1M := parseFloatAny(m.Pricing.InputCacheWrite) * 1_000_000
		reqPrice := parseFloatAny(m.Pricing.Request)
		imgPrice := parseFloatAny(m.Pricing.Image)
		audPrice := parseFloatAny(m.Pricing.Audio)
		if inPer1M < 0 || outPer1M < 0 {
			continue
		}
		// Skip non-text-output models (pure image/audio generators)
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
		// Skip per-request / per-song / per-image paid models (e.g. Google Lyria) whose token prices are 0
		if inPer1M == 0 && outPer1M == 0 && (reqPrice > 0 || imgPrice > 0 || audPrice > 0) {
			continue
		}
		blended := (inPer1M*3.0 + outPer1M) / 4.0
		isFree := inPer1M == 0 && outPer1M == 0

		tags := []string{"llm-api", "openrouter"}
		if m.IsOpenWeight {
			tags = append(tags, "open-weight")
		}
		if isFree {
			tags = append(tags, "free")
		}

		supportsReasoning, supportsTools, supportsJSON := false, false, false
		for _, sp := range m.SupportedParameters {
			switch strings.ToLower(sp) {
			case "reasoning", "include_reasoning", "reasoning_effort":
				supportsReasoning = true
			case "tools", "tool_choice":
				supportsTools = true
			case "structured_outputs", "response_format":
				supportsJSON = true
			}
		}

		specs := map[string]any{
			"model_id":       m.ID,
			"context_length": m.ContextLength,
			"input_per_1m":   inPer1M,
			"output_per_1m":  outPer1M,
			"cache_read_1m":  cachePer1M,
			"is_open_weight": m.IsOpenWeight,
			"is_free":        isFree,
			"blended_per_1m": blended,
		}
		if cacheWritePer1M > 0 {
			specs["cache_write_1m"] = cacheWritePer1M
		}
		if m.Architecture.Modality != "" {
			specs["modality"] = m.Architecture.Modality
		}
		if len(m.Architecture.InputModalities) > 0 {
			specs["input_modalities"] = m.Architecture.InputModalities
		}
		if m.TopProvider.MaxCompletionTokens > 0 {
			specs["max_output_tokens"] = m.TopProvider.MaxCompletionTokens
		}
		if supportsReasoning {
			specs["supports_reasoning"] = true
		}
		if supportsTools {
			specs["supports_tools"] = true
		}
		if supportsJSON {
			specs["supports_json"] = true
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryAI,
			SubCategory:          "llm-api",
			OfferKey:             "or:" + m.ID,
			Slug:                 slugify(m.ID),
			Title:                m.Name,
			Region:               "global",
			Datacenter:           "Multi-Region",
			Currency:             "USD",
			PriceAmount:          outPer1M,
			PriceBasis:           "per_1m_tokens",
			BillingCycle:         "per_1m_out",
			NormalizedMonthlyUSD: ptrFloat(blended),
			UnitMetricUSD:        ptrFloat(inPer1M),
			UnitMetricLabel:      "$/1M In",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://openrouter.ai/" + m.ID,
			Specs:                specs,
			Tags:                 tags,
		})
	}
	return offers, nil
}

// ==================== 2. DeepInfra Models API ====================

type DeepInfraConnector struct{ Client *httpfetch.Client }

func (c *DeepInfraConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("deepinfra HTTP %d", resp.StatusCode)
	}

	var rows []struct {
		ModelName    string `json:"model_name"`
		Type         string `json:"type"`
		MaxTokens    int    `json:"max_tokens"`
		Quantization string `json:"quantization"`
		Pricing      struct {
			Type               string  `json:"type"`
			CentsPerInputToken float64 `json:"cents_per_input_token"`
			CentsPerOutputTok  float64 `json:"cents_per_output_token"`
		} `json:"pricing"`
	}
	if err := json.Unmarshal(resp.Body, &rows); err != nil {
		return res, fmt.Errorf("parse deepinfra json: %w", err)
	}

	var offers []model.RawOffer
	for _, m := range rows {
		if m.Pricing.Type != "tokens" {
			continue
		}
		// cents_per_token * 1,000,000 / 100 = USD per 1M tokens
		inPer1M := m.Pricing.CentsPerInputToken * 10_000.0
		outPer1M := m.Pricing.CentsPerOutputTok * 10_000.0
		if inPer1M <= 0 && outPer1M <= 0 {
			continue
		}
		blended := (inPer1M*3.0 + outPer1M) / 4.0

		offers = append(offers, model.RawOffer{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryAI,
			SubCategory:          "llm-api",
			OfferKey:             "di:" + m.ModelName,
			Slug:                 slugify(m.ModelName),
			Title:                "DeepInfra · " + m.ModelName,
			Region:               "global",
			Datacenter:           "US/EU",
			Currency:             "USD",
			PriceAmount:          outPer1M,
			PriceBasis:           "per_1m_tokens",
			BillingCycle:         "per_1m_out",
			NormalizedMonthlyUSD: ptrFloat(blended),
			UnitMetricUSD:        ptrFloat(inPer1M),
			UnitMetricLabel:      "$/1M In",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://deepinfra.com/" + m.ModelName,
			Specs: map[string]any{
				"model_id":       m.ModelName,
				"context_length": m.MaxTokens,
				"input_per_1m":   inPer1M,
				"output_per_1m":  outPer1M,
				"quantization":   m.Quantization,
				"blended_per_1m": blended,
			},
			Tags: []string{"llm-api", "deepinfra"},
		})
	}
	res.Offers = offers
	return res, nil
}

// ==================== 3. Shadeform Multi-Cloud GPU (13 Clouds) ====================

type ShadeformConnector struct{ Client *httpfetch.Client }

func (c *ShadeformConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("shadeform HTTP %d", resp.StatusCode)
	}

	offers, err := parseShadeformJSON(src.Slug, resp.Body)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseShadeformJSON(providerSlug string, body []byte) ([]model.RawOffer, error) {
	var payload struct {
		InstanceTypes []struct {
			Cloud             string `json:"cloud"`
			ShadeInstanceType string `json:"shade_instance_type"`
			HourlyPriceCents  int    `json:"hourly_price"`
			Configuration     struct {
				MemoryInGB   int    `json:"memory_in_gb"`
				StorageInGB  int    `json:"storage_in_gb"`
				VCPUs        int    `json:"vcpus"`
				NumGPUs      int    `json:"num_gpus"`
				GPUType      string `json:"gpu_type"`
				VRAMPerGPU   int    `json:"vram_per_gpu_in_gb"`
				Interconnect string `json:"interconnect"`
			} `json:"configuration"`
			Availability []struct {
				Region      string `json:"region"`
				Available   bool   `json:"available"`
				DisplayName string `json:"display_name"`
			} `json:"availability"`
		} `json:"instance_types"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("parse shadeform json: %w", err)
	}

	offers := make([]model.RawOffer, 0, len(payload.InstanceTypes))
	for _, it := range payload.InstanceTypes {
		if it.HourlyPriceCents <= 0 {
			continue
		}
		// Skip CPU-only instances returned by Shadeform so GPU listings stay pure
		if it.Configuration.NumGPUs <= 0 || it.Configuration.VRAMPerGPU <= 0 || strings.EqualFold(strings.TrimSpace(it.Configuration.GPUType), "CPU") {
			continue
		}
		hourlyUSD := float64(it.HourlyPriceCents) / 100.0
		availRegions := []string{}
		firstRegion := "global"
		for _, a := range it.Availability {
			if firstRegion == "global" && a.DisplayName != "" {
				firstRegion = normalizeRegion(a.DisplayName)
			}
			if a.Available {
				availRegions = append(availRegions, a.Region)
			}
		}
		stock := model.StockOutOfStock
		if len(availRegions) > 0 {
			stock = model.StockInStock
		}

		numGPUs := maxInt1(it.Configuration.NumGPUs)
		perGPU := hourlyUSD / float64(numGPUs)
		dcSummary := fmt.Sprintf("%d/%d regions", len(availRegions), len(it.Availability))

		shadeSpecs := map[string]any{
			"cloud":         it.Cloud,
			"gpu_type":      it.Configuration.GPUType,
			"num_gpus":      numGPUs,
			"vram_gb":       it.Configuration.VRAMPerGPU * numGPUs,
			"vcpu":          it.Configuration.VCPUs,
			"ram_gb":        it.Configuration.MemoryInGB,
			"disk_gb":       it.Configuration.StorageInGB,
			"interconnect":  it.Configuration.Interconnect,
			"avail_regions": availRegions,
		}
		shadeTags := []string{"gpu", it.Cloud, strings.ToLower(it.Configuration.GPUType)}
		if strings.EqualFold(it.Cloud, "runpod") {
			shadeSpecs["direct_source"] = "runpod"
			shadeTags = append(shadeTags, "overlap-direct")
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryAI,
			SubCategory:          "gpu-cloud",
			OfferKey:             fmt.Sprintf("%s:%s", it.Cloud, it.ShadeInstanceType),
			Slug:                 slugify(it.Cloud + "-" + it.ShadeInstanceType),
			Title:                fmt.Sprintf("%s · %dx %s", strings.ToUpper(it.Cloud), numGPUs, it.Configuration.GPUType),
			Region:               firstRegion,
			Datacenter:           dcSummary,
			Currency:             "USD",
			PriceAmount:          hourlyUSD,
			PriceBasis:           "hour",
			BillingCycle:         "hourly",
			NormalizedMonthlyUSD: ptrFloat(hourlyUSD),
			UnitMetricUSD:        ptrFloat(perGPU),
			UnitMetricLabel:      "$/GPU·hr",
			StockStatus:          stock,
			IsEphemeral:          false,
			SourceURL:            "https://www.shadeform.ai/",
			Specs:                shadeSpecs,
			Tags:                 shadeTags,
		})
	}
	return offers, nil
}

// ==================== 4. RunPod GraphQL GPU Catalog ====================

type RunPodConnector struct{ Client *httpfetch.Client }

func (c *RunPodConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	q := []byte(`{"query":"{ gpuTypes { id displayName memoryInGb communityPrice securePrice communityCloud secureCloud lowestPrice(input: {gpuCount: 1}) { minimumBidPrice uninterruptablePrice stockStatus } } }"}`)
	resp, err := c.Client.PostJSON(ctx, src.SourceURL, q, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("runpod graphql HTTP %d", resp.StatusCode)
	}

	var payload struct {
		Data struct {
			GPUTypes []struct {
				ID             string  `json:"id"`
				DisplayName    string  `json:"displayName"`
				MemoryInGB     int     `json:"memoryInGb"`
				CommunityPrice float64 `json:"communityPrice"`
				SecurePrice    float64 `json:"securePrice"`
				CommunityCloud bool    `json:"communityCloud"`
				SecureCloud    bool    `json:"secureCloud"`
				LowestPrice    *struct {
					MinimumBidPrice      *float64 `json:"minimumBidPrice"`
					UninterruptablePrice *float64 `json:"uninterruptablePrice"`
					StockStatus          *string  `json:"stockStatus"`
				} `json:"lowestPrice"`
			} `json:"gpuTypes"`
		} `json:"data"`
	}
	if err := json.Unmarshal(resp.Body, &payload); err != nil {
		return res, fmt.Errorf("parse runpod graphql: %w", err)
	}

	var offers []model.RawOffer
	for _, g := range payload.Data.GPUTypes {
		price := g.SecurePrice
		if price <= 0 || (g.CommunityPrice > 0 && g.CommunityPrice < price) {
			price = g.CommunityPrice
		}
		if g.LowestPrice != nil && g.LowestPrice.UninterruptablePrice != nil && *g.LowestPrice.UninterruptablePrice > 0 {
			price = *g.LowestPrice.UninterruptablePrice
		}
		if price <= 0 {
			continue
		}

		stock := model.StockOutOfStock
		rawStock := "None"
		if g.LowestPrice != nil && g.LowestPrice.StockStatus != nil && *g.LowestPrice.StockStatus != "" {
			rawStock = *g.LowestPrice.StockStatus
			switch strings.ToLower(rawStock) {
			case "high", "medium":
				stock = model.StockInStock
			case "low":
				stock = model.StockLowStock
			}
		} else if g.SecureCloud || g.CommunityCloud {
			stock = model.StockUnknown
		}

		var unitVRAM *float64
		if g.MemoryInGB > 0 {
			unitVRAM = ptrFloat(price / float64(g.MemoryInGB))
		}

		rpSpecs := map[string]any{
			"gpu_type":        g.DisplayName,
			"vram_gb":         g.MemoryInGB,
			"num_gpus":        1,
			"community_price": g.CommunityPrice,
			"secure_price":    g.SecurePrice,
			"stock_label":     rawStock,
		}
		if g.LowestPrice != nil {
			if g.LowestPrice.MinimumBidPrice != nil && *g.LowestPrice.MinimumBidPrice > 0 {
				rpSpecs["spot_price"] = *g.LowestPrice.MinimumBidPrice
			}
			if g.LowestPrice.UninterruptablePrice != nil && *g.LowestPrice.UninterruptablePrice > 0 {
				rpSpecs["ondemand_price"] = *g.LowestPrice.UninterruptablePrice
			}
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryAI,
			SubCategory:          "gpu-cloud",
			OfferKey:             "rp:" + slugify(g.ID),
			Slug:                 slugify(g.DisplayName),
			Title:                fmt.Sprintf("RunPod · %s (%dGB VRAM)", g.DisplayName, g.MemoryInGB),
			Region:               "global",
			Datacenter:           "Secure/Community",
			Currency:             "USD",
			PriceAmount:          price,
			PriceBasis:           "hour",
			BillingCycle:         "hourly",
			NormalizedMonthlyUSD: ptrFloat(price),
			UnitMetricUSD:        unitVRAM,
			UnitMetricLabel:      "$/GB VRAM·hr",
			StockStatus:          stock,
			IsEphemeral:          false,
			SourceURL:            "https://www.runpod.io/pricing",
			Specs:                rpSpecs,
			Tags:                 []string{"gpu", "runpod"},
		})
	}
	res.Offers = offers
	return res, nil
}
