package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"slices"
	"strings"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// VastAIConnector polls Vast.ai's public on-demand marketplace for verified modern AI GPUs
// and aggregates the lowest live hourly price per (GPU model, GPU count, country) so offer keys stay stable.
type VastAIConnector struct{ Client *httpfetch.Client }

type vastOffer struct {
	GPUName      string  `json:"gpu_name"`
	NumGPUs      int     `json:"num_gpus"`
	GPURAM       float64 `json:"gpu_ram"` // MiB
	CPUCores     float64 `json:"cpu_cores_effective"`
	CPURAM       float64 `json:"cpu_ram"` // MiB
	DiskSpace    float64 `json:"disk_space"`
	DPHTotal     float64 `json:"dph_total"`
	Geolocation  string  `json:"geolocation"`
	Reliability2 float64 `json:"reliability2"`
	InetDown     float64 `json:"inet_down"`
	InetUp       float64 `json:"inet_up"`
	Rentable     bool    `json:"rentable"`
	Rented       bool    `json:"rented"`
}

func vastTierQueryURL(baseURL string, gpuNames []string) string {
	payload, _ := json.Marshal(map[string]any{
		"verified":     map[string]bool{"eq": true},
		"rentable":     map[string]bool{"eq": true},
		"rented":       map[string]bool{"eq": false},
		"reliability2": map[string]float64{"gte": 0.98},
		"gpu_name":     map[string][]string{"in": gpuNames},
		"order":        [][]string{{"dph_total", "asc"}},
		"type":         "on-demand",
	})
	base := strings.TrimRight(baseURL, "?")
	sep := "?"
	if strings.Contains(base, "?") {
		sep = "&"
	}
	return base + sep + "q=" + url.QueryEscape(string(payload))
}

func (c *VastAIConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	tiers := [][]string{
		{"RTX 4090", "RTX 5090", "RTX PRO 6000", "L40S"},
		{"A100 PCIE", "A100 SXM4", "H100 PCIE", "H100 SXM", "H200", "B200"},
	}

	var all []vastOffer
	lastStatus := 0
	lastSnippet := ""
	for i, gpus := range tiers {
		if i > 0 {
			if err := politePause(ctx, 250*time.Millisecond); err != nil {
				return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, err
			}
		}
		endpoint := vastTierQueryURL(src.SourceURL, gpus)
		resp, err := c.Client.Get(ctx, endpoint, src.Relay, nil)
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
				return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, fmt.Errorf("vast.ai HTTP %d", resp.StatusCode)
			}
			continue
		}
		var body struct {
			Offers []vastOffer `json:"offers"`
		}
		if err := json.Unmarshal(resp.Body, &body); err != nil {
			if i == 0 {
				return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, fmt.Errorf("parse vast.ai json: %w", err)
			}
			continue
		}
		all = append(all, body.Offers...)
	}

	offers, err := aggregateVastOffers(src.Slug, src.WebsiteURL, all)
	if err != nil {
		return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, err
	}
	return &model.FetchResult{
		Offers:     offers,
		HTTPStatus: lastStatus,
		RawSnippet: lastSnippet,
	}, nil
}

func aggregateVastOffers(providerSlug, websiteURL string, rows []vastOffer) ([]model.RawOffer, error) {
	type bucket struct {
		best  vastOffer
		count int
	}
	grouped := make(map[string]*bucket)
	for _, r := range rows {
		gpu := strings.TrimSpace(r.GPUName)
		if gpu == "" || r.NumGPUs <= 0 || r.DPHTotal <= 0 || math.IsNaN(r.DPHTotal) || math.IsInf(r.DPHTotal, 0) || !r.Rentable || r.Rented {
			continue
		}
		country := vastCountryCode(r.Geolocation)
		key := fmt.Sprintf("vast:%s:%dx:%s", slugify(gpu), r.NumGPUs, strings.ToLower(country))
		b := grouped[key]
		if b == nil {
			grouped[key] = &bucket{best: r, count: 1}
		} else {
			b.count++
			if r.DPHTotal < b.best.DPHTotal {
				b.best = r
			}
		}
	}
	if len(grouped) == 0 {
		return nil, fmt.Errorf("vast.ai returned 0 verified rentable modern GPU offers")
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
		gpu := strings.TrimSpace(r.GPUName)
		country := vastCountryCode(r.Geolocation)
		hourly := math.Round(r.DPHTotal*10000) / 10000
		perGPU := hourly / float64(r.NumGPUs)
		vramGB := int(math.Round(r.GPURAM/1024.0)) * r.NumGPUs
		ramGB := int(math.Round(r.CPURAM / 1024.0))
		vcpu := int(math.Round(r.CPUCores))
		diskGB := int(math.Round(r.DiskSpace))

		specs := map[string]any{
			"gpu_type":         gpu,
			"num_gpus":         r.NumGPUs,
			"vram_gb":          vramGB,
			"vcpu":             vcpu,
			"ram_gb":           ramGB,
			"disk_gb":          diskGB,
			"verified_hosts":   b.count,
			"reliability_pct":  math.Round(r.Reliability2*1000) / 10,
			"inet_down_mbps":   int(math.Round(r.InetDown)),
			"inet_up_mbps":     int(math.Round(r.InetUp)),
			"country":          country,
		}
		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryAI,
			SubCategory:          "gpu-cloud",
			OfferKey:             key,
			Slug:                 slugify(key),
			Title:                fmt.Sprintf("Vast.ai · %dx %s (%s)", r.NumGPUs, gpu, country),
			Region:               normalizeRegion(r.Geolocation + " " + country),
			Datacenter:           country,
			Currency:             "USD",
			PriceAmount:          hourly,
			PriceBasis:           "hour",
			BillingCycle:         "hourly",
			NormalizedMonthlyUSD: ptrFloat(hourly),
			UnitMetricUSD:        ptrFloat(perGPU),
			UnitMetricLabel:      "$/GPU/hr",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            websiteURL,
			Specs:                specs,
			Tags:                 []string{"gpu", "vast-ai", "verified", slugify(gpu)},
		})
	}
	return offers, nil
}

func vastCountryCode(geo string) string {
	geo = strings.TrimSpace(geo)
	if geo == "" {
		return "Global"
	}
	if idx := strings.LastIndex(geo, ","); idx >= 0 {
		code := strings.TrimSpace(geo[idx+1:])
		if code != "" {
			return code
		}
	}
	return geo
}
