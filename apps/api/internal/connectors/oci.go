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

// OCIConnector reads Oracle Cloud Infrastructure's zero-auth global retail price list
// and emits either comparable Flex VM bundles (Mode="vps") or GPU hourly rates (Mode="gpu").
type OCIConnector struct {
	Client vpsClient
	Mode   string // "vps" | "gpu"
}

type ociProductItem struct {
	PartNumber                string `json:"partNumber"`
	DisplayName               string `json:"displayName"`
	MetricName                string `json:"metricName"`
	ServiceCategory           string `json:"serviceCategory"`
	CurrencyCodeLocalizations []struct {
		CurrencyCode string `json:"currencyCode"`
		Prices       []struct {
			Model    string   `json:"model"`
			Value    float64  `json:"value"`
			RangeMin *float64 `json:"rangeMin"`
			RangeMax *float64 `json:"rangeMax"`
		} `json:"prices"`
	} `json:"currencyCodeLocalizations"`
}

func ociPaidRateUSD(it ociProductItem) (rate float64, hasFreeTier bool) {
	bestRangeMin := -1.0
	for _, loc := range it.CurrencyCodeLocalizations {
		if !strings.EqualFold(loc.CurrencyCode, "USD") {
			continue
		}
		for _, p := range loc.Prices {
			if !strings.EqualFold(p.Model, "PAY_AS_YOU_GO") {
				continue
			}
			if p.Value == 0 && p.RangeMax != nil && *p.RangeMax > 0 {
				hasFreeTier = true
				continue
			}
			if p.Value <= 0 {
				continue
			}
			rMin := 0.0
			if p.RangeMin != nil {
				rMin = *p.RangeMin
			}
			if rMin >= bestRangeMin {
				bestRangeMin = rMin
				rate = p.Value
			}
		}
	}
	return rate, hasFreeTier
}

func (c *OCIConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	endpoint := strings.TrimSpace(src.SourceURL)
	if endpoint == "" {
		endpoint = "https://apexapps.oracle.com/pls/apex/cetools/api/v1/products/?currencyCode=USD"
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
		return res, fmt.Errorf("oci products HTTP %d", resp.StatusCode)
	}

	var payload struct {
		LastUpdated string           `json:"lastUpdated"`
		Items       []ociProductItem `json:"items"`
	}
	if err := json.Unmarshal(resp.Body, &payload); err != nil {
		return res, fmt.Errorf("parse oci products json: %w", err)
	}
	if payload.LastUpdated != "" {
		res.SourceVersion = payload.LastUpdated
	}

	var offers []model.RawOffer
	if c.Mode == "gpu" {
		offers = buildOCIGPUOffers(src.Slug, payload.Items)
	} else {
		offers = buildOCIVPSOffers(src.Slug, payload.Items)
	}
	if len(offers) == 0 {
		return res, fmt.Errorf("oci (%s) returned 0 matching priced offers", c.Mode)
	}
	res.Offers = offers
	return res, nil
}

func buildOCIVPSOffers(providerSlug string, items []ociProductItem) []model.RawOffer {
	byPart := make(map[string]ociProductItem, len(items))
	for _, it := range items {
		byPart[strings.ToUpper(strings.TrimSpace(it.PartNumber))] = it
	}

	findMemByName := func(needle string, fallback float64) float64 {
		low := strings.ToLower(needle)
		for _, it := range items {
			dn := strings.ToLower(it.DisplayName)
			if strings.Contains(dn, low) && strings.Contains(dn, "memory") {
				if r, _ := ociPaidRateUSD(it); r > 0 {
					return r
				}
			}
		}
		return fallback
	}

	type shapeDef struct {
		Slug        string
		Label       string
		Family      string
		OCPUPart    string
		MemPart     string
		MemFallback string
		VCPUPerOCPU int
		FreeTier    string
	}
	shapes := []shapeDef{
		{Slug: "ampere-a1", Label: "Ampere A1 Flex (ARM)", Family: "ARM Ampere", OCPUPart: "B93297", MemPart: "B93298", VCPUPerOCPU: 1, FreeTier: "Always Free: 4 OCPU + 24 GB RAM"},
		{Slug: "ampere-a2", Label: "Ampere A2 Flex (ARM)", Family: "ARM Ampere", OCPUPart: "B109529", MemPart: "B109530", VCPUPerOCPU: 2},
		{Slug: "amd-e4", Label: "AMD E4 Flex", Family: "AMD EPYC", OCPUPart: "B93113", MemPart: "B93114", VCPUPerOCPU: 2},
		{Slug: "amd-e5", Label: "AMD E5 Flex", Family: "AMD EPYC", OCPUPart: "B97384", MemPart: "B97385", VCPUPerOCPU: 2},
		{Slug: "amd-e6", Label: "AMD E6 Flex", Family: "AMD EPYC", OCPUPart: "B111129", MemFallback: "standard - e6", VCPUPerOCPU: 2},
		{Slug: "intel-x9", Label: "Intel X9 Flex", Family: "Intel Xeon", OCPUPart: "B94176", MemPart: "B94177", VCPUPerOCPU: 2},
	}

	presets := []struct {
		OCPU  int
		RAMGB float64
	}{
		{OCPU: 1, RAMGB: 4},
		{OCPU: 2, RAMGB: 8},
		{OCPU: 4, RAMGB: 16},
	}

	offers := make([]model.RawOffer, 0, len(shapes)*len(presets))
	for _, sh := range shapes {
		ocpuItem, ok := byPart[sh.OCPUPart]
		if !ok {
			continue
		}
		ocpuRate, _ := ociPaidRateUSD(ocpuItem)
		if ocpuRate <= 0 {
			continue
		}
		memRate := 0.0
		if sh.MemPart != "" {
			if memItem, ok := byPart[sh.MemPart]; ok {
				memRate, _ = ociPaidRateUSD(memItem)
			}
		}
		if memRate <= 0 && sh.MemFallback != "" {
			memRate = findMemByName(sh.MemFallback, 0.002)
		}
		if memRate <= 0 {
			continue
		}

		for _, pr := range presets {
			vcpu := pr.OCPU * sh.VCPUPerOCPU
			hourly := math.Round((ocpuRate*float64(pr.OCPU)+memRate*pr.RAMGB)*100000) / 100000
			monthly := math.Round(hourly*730.0*100) / 100
			unitUSD := math.Round((monthly/pr.RAMGB)*1000) / 1000

			key := fmt.Sprintf("oci:%s:%docpu:%ggb", sh.Slug, pr.OCPU, pr.RAMGB)
			specs := map[string]any{
				"vcpu":            vcpu,
				"ocpu":            pr.OCPU,
				"ram_gb":          pr.RAMGB,
				"hourly_usd":      hourly,
				"ocpu_hourly_usd": ocpuRate,
				"ram_hourly_usd":  memRate,
				"family":          sh.Family,
				"part_number":     sh.OCPUPart,
				"egress_fee":      "10 TB/mo Free Outbound",
			}
			tags := []string{"oci", "oracle-cloud", "cloud-vm", slugify(sh.Family)}
			if sh.FreeTier != "" {
				specs["free_tier"] = sh.FreeTier
				tags = append(tags, "always-free")
			}

			offers = append(offers, model.RawOffer{
				ProviderSlug:         providerSlug,
				Category:             model.CategoryVPS,
				SubCategory:          "cloud-vm",
				OfferKey:             key,
				Slug:                 slugify(key),
				Title:                fmt.Sprintf("OCI %s (%d vCPU / %g GB)", sh.Label, vcpu, pr.RAMGB),
				Region:               "global",
				Datacenter:           "Global OCI Regions (Same Rate)",
				Currency:             "USD",
				PriceAmount:          monthly,
				PriceBasis:           "month",
				BillingCycle:         "monthly",
				NormalizedMonthlyUSD: ptrFloat(monthly),
				UnitMetricUSD:        ptrFloat(unitUSD),
				UnitMetricLabel:      "$/GB RAM",
				StockStatus:          model.StockUnknown,
				IsEphemeral:          false,
				SourceURL:            "https://www.oracle.com/cloud/compute/pricing/",
				Specs:                specs,
				Tags:                 tags,
			})
		}
	}
	return offers
}

func buildOCIGPUOffers(providerSlug string, items []ociProductItem) []model.RawOffer {
	offers := make([]model.RawOffer, 0, 24)
	seen := make(map[string]bool)

	for _, it := range items {
		if !strings.EqualFold(strings.TrimSpace(it.ServiceCategory), "Compute - GPU") {
			continue
		}
		if !strings.Contains(strings.ToLower(it.MetricName), "gpu per hour") {
			continue
		}
		rate, _ := ociPaidRateUSD(it)
		if rate <= 0 {
			continue
		}
		part := strings.TrimSpace(it.PartNumber)
		if part == "" || seen[part] {
			continue
		}
		seen[part] = true

		gpuName := cleanOCIGPUName(it.DisplayName)
		vramGB := inferOCIGPUVRAM(gpuName)
		hourly := math.Round(rate*10000) / 10000

		specs := map[string]any{
			"gpu_type":    gpuName,
			"num_gpus":    1,
			"part_number": part,
			"metric":      it.MetricName,
		}
		if vramGB > 0 {
			specs["vram_gb"] = vramGB
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryAI,
			SubCategory:          "gpu-cloud",
			OfferKey:             "oci-gpu:" + strings.ToLower(part),
			Slug:                 slugify("oci-gpu-" + gpuName + "-" + part),
			Title:                fmt.Sprintf("OCI · 1x %s", gpuName),
			Region:               "global",
			Datacenter:           "Global OCI GPU Regions",
			Currency:             "USD",
			PriceAmount:          hourly,
			PriceBasis:           "hour",
			BillingCycle:         "hourly",
			NormalizedMonthlyUSD: ptrFloat(hourly),
			UnitMetricUSD:        ptrFloat(hourly),
			UnitMetricLabel:      "$/GPU/hr",
			StockStatus:          model.StockUnknown,
			IsEphemeral:          false,
			SourceURL:            "https://www.oracle.com/cloud/compute/pricing/#compute-gpu",
			Specs:                specs,
			Tags:                 []string{"gpu", "oci", "oracle-cloud", slugify(gpuName)},
		})
	}
	return offers
}

func cleanOCIGPUName(displayName string) string {
	s := strings.TrimSpace(displayName)
	for _, prefix := range []string{
		"Oracle Cloud Infrastructure - Compute - GPU - ",
		"OCI - Compute - GPU - ",
		"Compute - GPU - ",
		"Compute  - GPU - ",
	} {
		s = strings.TrimPrefix(s, prefix)
	}
	return strings.TrimSpace(s)
}

func inferOCIGPUVRAM(name string) int {
	up := strings.ToUpper(name)
	switch {
	case strings.Contains(up, "GB200"), strings.Contains(up, "MI300X"), strings.Contains(up, "MI325"):
		return 192
	case strings.Contains(up, "B200"):
		return 180
	case strings.Contains(up, "H200"):
		return 141
	case strings.Contains(up, "H100"), strings.Contains(up, "A100"):
		return 80
	case strings.Contains(up, "L40S"):
		return 48
	case strings.Contains(up, "A10"):
		return 24
	case strings.Contains(up, "V100"):
		return 16
	default:
		return 0
	}
}
