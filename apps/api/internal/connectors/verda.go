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

// VerdaConnector reads Verda (formerly DataCrunch) official public instance-types pricing catalog.
// Availability requires API credentials (HTTP 401), so all offers record StockUnknown.
type VerdaConnector struct {
	Client *httpfetch.Client
	Mode   string // "vps" (CPU instances) or "gpu" (GPU instances)
}

func (c *VerdaConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("verda HTTP %d", resp.StatusCode)
	}
	offers, err := parseVerdaJSON(src.Slug, src.WebsiteURL, c.Mode, resp.Body)
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseVerdaJSON(providerSlug, websiteURL, mode string, body []byte) ([]model.RawOffer, error) {
	var rows []struct {
		InstanceType string `json:"instance_type"`
		Name         string `json:"name"`
		Model        string `json:"model"`
		Manufacturer string `json:"manufacturer"`
		P2P          string `json:"p2p"`
		Currency     string `json:"currency"`
		PricePerHour string `json:"price_per_hour"`
		SpotPrice    string `json:"spot_price"`
		CPU          struct {
			Description   string `json:"description"`
			NumberOfCores int    `json:"number_of_cores"`
			Model         string `json:"model"`
		} `json:"cpu"`
		Memory struct {
			SizeInGB int `json:"size_in_gigabytes"`
		} `json:"memory"`
		GPU struct {
			Description  string `json:"description"`
			NumberOfGPUs int    `json:"number_of_gpus"`
		} `json:"gpu"`
		GPUMemory struct {
			SizeInGB int `json:"size_in_gigabytes"`
		} `json:"gpu_memory"`
		Storage struct {
			Description string `json:"description"`
		} `json:"storage"`
		LocationPrices []struct {
			LocationCode string `json:"location_code"`
			PricePerHour string `json:"price_per_hour"`
			SpotPrice    string `json:"spot_price"`
		} `json:"location_prices"`
	}
	if err := json.Unmarshal(body, &rows); err != nil {
		return nil, fmt.Errorf("parse verda json: %w", err)
	}

	wantGPU := strings.EqualFold(mode, "gpu")
	offers := make([]model.RawOffer, 0, len(rows)*4)
	seen := make(map[string]bool)

	for _, it := range rows {
		isGPU := it.GPU.NumberOfGPUs > 0
		if isGPU != wantGPU {
			continue
		}
		planID := strings.TrimSpace(it.InstanceType)
		if planID == "" || it.CPU.NumberOfCores <= 0 || it.Memory.SizeInGB <= 0 {
			continue
		}
		if wantGPU && it.GPUMemory.SizeInGB <= 0 {
			continue
		}
		currency := strings.ToUpper(strings.TrimSpace(it.Currency))
		if currency == "" {
			currency = "USD"
		}
		diskGB := parseTotalDiskGB(it.Storage.Description)
		diskSummary := strings.TrimSpace(it.Storage.Description)
		if diskSummary == "" {
			diskSummary = "Dynamic block storage"
		}

		locs := it.LocationPrices
		if len(locs) == 0 {
			locs = []struct {
				LocationCode string `json:"location_code"`
				PricePerHour string `json:"price_per_hour"`
				SpotPrice    string `json:"spot_price"`
			}{{LocationCode: "FIN-01", PricePerHour: it.PricePerHour, SpotPrice: it.SpotPrice}}
		}

		for _, lp := range locs {
			locCode := strings.TrimSpace(lp.LocationCode)
			hourly := parseFloatAny(lp.PricePerHour)
			if locCode == "" || hourly <= 0 || math.IsNaN(hourly) || math.IsInf(hourly, 0) {
				continue
			}
			spot := parseFloatAny(lp.SpotPrice)
			offerKey := fmt.Sprintf("verda:%s:%s", planID, locCode)
			if seen[offerKey] {
				continue
			}
			seen[offerKey] = true
			region := normalizeRegion(locCode)

			if wantGPU {
				gpuName := strings.TrimSpace(it.Model)
				if gpuName == "" {
					gpuName = strings.TrimSpace(it.Name)
				}
				if gpuName == "" {
					gpuName = planID
				}
				numGPUs := maxInt1(it.GPU.NumberOfGPUs)
				perGPU := hourly / float64(numGPUs)
				specs := map[string]any{
					"plan_id":  planID,
					"gpu_type": gpuName,
					"num_gpus": numGPUs,
					"vram_gb":  it.GPUMemory.SizeInGB,
					"vcpu":     it.CPU.NumberOfCores,
					"ram_gb":   it.Memory.SizeInGB,
					"disk_gb":  diskGB,
				}
				if strings.TrimSpace(it.P2P) != "" {
					specs["interconnect"] = strings.TrimSpace(it.P2P)
				}
				if spot > 0 {
					specs["spot_hourly_usd"] = spot
				}
				offers = append(offers, model.RawOffer{
					ProviderSlug:         providerSlug,
					Category:             model.CategoryAI,
					SubCategory:          "gpu-cloud",
					OfferKey:             offerKey,
					Slug:                 slugify(planID + "-" + locCode),
					Title:                fmt.Sprintf("Verda %dx %s (%s)", numGPUs, gpuName, planID),
					Region:               region,
					Datacenter:           locCode,
					Currency:             currency,
					PriceAmount:          hourly,
					PriceBasis:           "hour",
					BillingCycle:         "hourly",
					NormalizedMonthlyUSD: ptrFloat(hourly),
					UnitMetricUSD:        ptrFloat(perGPU),
					UnitMetricLabel:      "$/GPU/hr",
					StockStatus:          model.StockUnknown,
					IsEphemeral:          false,
					SourceURL:            websiteURL,
					Specs:                specs,
					Tags:                 []string{"gpu", "verda", slugify(gpuName)},
				})
				continue
			}

			cpuModel := strings.TrimSpace(it.CPU.Model)
			if cpuModel == "" {
				cpuModel = strings.TrimSpace(it.CPU.Description)
			}
			specs := map[string]any{
				"plan_id":      planID,
				"vcpu":         it.CPU.NumberOfCores,
				"ram_gb":       it.Memory.SizeInGB,
				"disk_gb":      diskGB,
				"disk_summary": diskSummary,
				"cpu":          cpuModel,
				"hourly_usd":   hourly,
			}
			if spot > 0 {
				specs["spot_hourly_usd"] = spot
			}
			offers = append(offers, model.RawOffer{
				ProviderSlug:    providerSlug,
				Category:        model.CategoryVPS,
				SubCategory:     "instance",
				OfferKey:        offerKey,
				Slug:            slugify(planID + "-" + locCode),
				Title:           fmt.Sprintf("Verda %s (%s)", strings.TrimSpace(it.Name), planID),
				Region:          region,
				Datacenter:      locCode,
				Currency:        currency,
				PriceAmount:     hourly,
				PriceBasis:      "hour",
				BillingCycle:    "hourly",
				UnitMetricLabel: "$/GB RAM",
				StockStatus:     model.StockUnknown,
				IsEphemeral:     false,
				SourceURL:       websiteURL,
				Specs:           specs,
				Tags:            []string{"vps", "catalog", "verda"},
			})
		}
	}
	if len(offers) == 0 {
		return nil, fmt.Errorf("verda %s catalog returned 0 offers", mode)
	}
	return offers, nil
}
