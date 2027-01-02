package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// AquanodeConnector polls Aquanode's zero-auth multi-cloud GPU marketplace
// and aggregates the lowest live hourly floor per (GPU model, GPU count, country, provider).
type AquanodeConnector struct{ Client vpsClient }

type aquanodeItem struct {
	Address           string  `json:"address"`
	Type              string  `json:"type"`
	LocationID        string  `json:"location_id"`
	CloudType         string  `json:"cloud_type"`
	Available         int     `json:"available"`
	GPUCount          int     `json:"gpuCount"`
	GPUShortName      string  `json:"gpuShortName"`
	GPUVendor         string  `json:"gpuVendor"`
	GPUArchitecture   string  `json:"gpuArchitecture"`
	GPUMemory         string  `json:"gpuMemory"`
	AvailableCPU      float64 `json:"availableCpu"`
	AvailableMemory   *struct {
		Value float64 `json:"value"`
		Unit  string  `json:"unit"`
	} `json:"availableMemory"`
	AvailableStorage *struct {
		Value float64 `json:"value"`
		Unit  string  `json:"unit"`
	} `json:"availableStorage"`
	Interface         string  `json:"interface"`
	Price             float64 `json:"price"`
	Region            string  `json:"region"`
	CountryCode       string  `json:"countryCode"`
	Provider          string  `json:"provider"`
	ProviderName      string  `json:"providerName"`
	ConnectorVerified bool    `json:"connectorVerified"`
}

func (c *AquanodeConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	endpoint := strings.TrimSpace(src.SourceURL)
	if endpoint == "" {
		endpoint = "https://server.aquanode.io/api/v1/marketplace"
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
		return res, fmt.Errorf("aquanode HTTP %d", resp.StatusCode)
	}

	var payload struct {
		Success bool           `json:"success"`
		Data    []aquanodeItem `json:"data"`
	}
	if err := json.Unmarshal(resp.Body, &payload); err != nil {
		return res, fmt.Errorf("parse aquanode json: %w", err)
	}

	offers, err := aggregateAquanodeOffers(src.Slug, payload.Data)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func aggregateAquanodeOffers(providerSlug string, rows []aquanodeItem) ([]model.RawOffer, error) {
	verifiedCount := 0
	for _, r := range rows {
		if r.ConnectorVerified && r.Available > 0 && r.Price > 0 && r.GPUCount > 0 && strings.TrimSpace(r.GPUShortName) != "" {
			verifiedCount++
		}
	}
	requireVerified := verifiedCount >= 20

	type bucket struct {
		best  aquanodeItem
		count int
	}
	grouped := make(map[string]*bucket)

	for _, r := range rows {
		gpu := strings.TrimSpace(r.GPUShortName)
		if gpu == "" || r.Available <= 0 || r.GPUCount <= 0 || r.Price <= 0 || math.IsNaN(r.Price) || math.IsInf(r.Price, 0) {
			continue
		}
		if requireVerified && !r.ConnectorVerified {
			continue
		}
		cc := strings.ToUpper(strings.TrimSpace(r.CountryCode))
		if cc == "" {
			cc = "GLOBAL"
		}
		prov := strings.TrimSpace(r.ProviderName)
		if prov == "" {
			prov = strings.TrimSpace(r.Provider)
		}
		if prov == "" {
			prov = "marketplace"
		}
		key := fmt.Sprintf("aq:%s:%dx:%s:%s", slugify(gpu), r.GPUCount, strings.ToLower(cc), slugify(prov))
		b := grouped[key]
		if b == nil {
			grouped[key] = &bucket{best: r, count: r.Available}
		} else {
			b.count += r.Available
			if r.Price < b.best.Price {
				b.best = r
			}
		}
	}
	if len(grouped) == 0 {
		return nil, fmt.Errorf("aquanode returned 0 available priced GPU offers")
	}

	keys := make([]string, 0, len(grouped))
	for k := range grouped {
		keys = append(keys, k)
	}
	slices.Sort(keys)

	offers := make([]model.RawOffer, 0, len(keys))
	for _, key := range keys {
		b := grouped[key]
		r := b.best
		gpu := strings.TrimSpace(r.GPUShortName)
		cc := strings.ToUpper(strings.TrimSpace(r.CountryCode))
		if cc == "" {
			cc = "Global"
		}
		prov := strings.TrimSpace(r.ProviderName)
		if prov == "" {
			prov = strings.TrimSpace(r.Provider)
		}

		hourly := math.Round(r.Price*10000) / 10000
		perGPU := hourly / float64(r.GPUCount)
		vramPerGPU := int(math.Round(extractFirstFloat(r.GPUMemory)))
		vramGB := vramPerGPU * r.GPUCount
		vcpu := int(math.Round(r.AvailableCPU))
		ramGB := 0
		if r.AvailableMemory != nil && r.AvailableMemory.Value > 0 {
			ramGB = int(math.Round(r.AvailableMemory.Value))
		}
		diskGB := 0
		if r.AvailableStorage != nil && r.AvailableStorage.Value > 0 {
			diskGB = int(math.Round(r.AvailableStorage.Value))
		}

		specs := map[string]any{
			"gpu_type":           gpu,
			"num_gpus":           r.GPUCount,
			"vram_gb":            vramGB,
			"vcpu":               vcpu,
			"ram_gb":             ramGB,
			"disk_gb":            diskGB,
			"cloud":              prov,
			"country":            cc,
			"available_nodes":    b.count,
			"connector_verified": r.ConnectorVerified,
		}
		if iface := strings.TrimSpace(r.Interface); iface != "" {
			specs["interconnect"] = iface
		}
		if arch := strings.TrimSpace(r.GPUArchitecture); arch != "" {
			specs["architecture"] = arch
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryAI,
			SubCategory:          "gpu-cloud",
			OfferKey:             key,
			Slug:                 slugify(key),
			Title:                fmt.Sprintf("Aquanode (%s) · %dx %s (%s)", prov, r.GPUCount, gpu, cc),
			Region:               normalizeRegion(r.Region + " " + r.LocationID + " " + cc),
			Datacenter:           fmt.Sprintf("%s · %s", cc, prov),
			Currency:             "USD",
			PriceAmount:          hourly,
			PriceBasis:           "hour",
			BillingCycle:         "hourly",
			NormalizedMonthlyUSD: ptrFloat(hourly),
			UnitMetricUSD:        ptrFloat(perGPU),
			UnitMetricLabel:      "$/GPU/hr",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://aquanode.io/",
			Specs:                specs,
			Tags:                 []string{"gpu", "aquanode", slugify(gpu), slugify(prov)},
		})
	}
	return offers, nil
}
