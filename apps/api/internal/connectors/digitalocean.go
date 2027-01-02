package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"strings"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// DigitalOceanConnector fetches Droplets (Mode="vps") or GPU Droplets (Mode="gpu")
// from DigitalOcean's zero-auth Public Catalog v2 API.
type DigitalOceanConnector struct {
	Client vpsClient
	Mode   string // "vps" | "gpu"
}

type doCatalogSKU struct {
	SKU         string `json:"sku"`
	DisplayName string `json:"display_name"`
	Group       struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"group"`
	Attributes []struct {
		Name  string `json:"name"`
		Value string `json:"value"`
		Unit  string `json:"unit"`
	} `json:"attributes"`
	Prices []struct {
		Currency   string `json:"currency"`
		Unit       string `json:"unit"`
		Rate       string `json:"rate"`
		MonthlyCap string `json:"monthly_cap"`
	} `json:"prices"`
	Allowances []struct {
		Quantity string `json:"quantity"`
		Unit     string `json:"unit"`
	} `json:"allowances"`
}

func (c *DigitalOceanConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	baseURL := strings.TrimSpace(src.SourceURL)
	if baseURL == "" {
		if c.Mode == "gpu" {
			baseURL = "https://api.digitalocean.com/v2/catalog/product-groups/gpu-droplets/skus?page_size=100"
		} else {
			baseURL = "https://api.digitalocean.com/v2/catalog/product-groups/droplets/skus?page_size=100"
		}
	}

	var allSKUs []doCatalogSKU
	pageToken := ""
	lastStatus := 0
	lastSnippet := ""

	for page := 0; page < 5; page++ {
		if page > 0 {
			if err := politePause(ctx, 200*time.Millisecond); err != nil {
				return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, err
			}
		}
		endpoint := baseURL
		if pageToken != "" {
			if u, err := url.Parse(baseURL); err == nil {
				q := u.Query()
				q.Set("page_token", pageToken)
				u.RawQuery = q.Encode()
				endpoint = u.String()
			}
		}
		resp, err := c.Client.Get(ctx, endpoint, src.Relay, nil)
		if err != nil {
			return nil, err
		}
		lastStatus = resp.StatusCode
		lastSnippet = httpfetch.Snippet(resp.Body, 400)
		if resp.StatusCode != 200 {
			return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, fmt.Errorf("digitalocean catalog HTTP %d", resp.StatusCode)
		}

		var payload struct {
			SKUs          []doCatalogSKU `json:"skus"`
			NextPageToken string         `json:"next_page_token"`
		}
		if err := json.Unmarshal(resp.Body, &payload); err != nil {
			return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, fmt.Errorf("parse digitalocean catalog json: %w", err)
		}
		allSKUs = append(allSKUs, payload.SKUs...)
		if strings.TrimSpace(payload.NextPageToken) == "" {
			break
		}
		pageToken = strings.TrimSpace(payload.NextPageToken)
	}

	var offers []model.RawOffer
	if c.Mode == "gpu" {
		offers = buildDigitalOceanGPUOffers(src.Slug, allSKUs)
	} else {
		offers = buildDigitalOceanVPSOffers(src.Slug, allSKUs)
	}
	if len(offers) == 0 {
		return &model.FetchResult{HTTPStatus: lastStatus, RawSnippet: lastSnippet}, fmt.Errorf("digitalocean (%s) returned 0 priced offers", c.Mode)
	}
	return &model.FetchResult{
		Offers:     offers,
		HTTPStatus: lastStatus,
		RawSnippet: lastSnippet,
	}, nil
}

func doAttrMap(sku doCatalogSKU) map[string]string {
	m := make(map[string]string, len(sku.Attributes))
	for _, a := range sku.Attributes {
		m[strings.ToLower(strings.TrimSpace(a.Name))] = strings.TrimSpace(a.Value)
	}
	return m
}

func doUSDPrice(sku doCatalogSKU) (ratePerSec float64, monthlyCap float64, ok bool) {
	for _, p := range sku.Prices {
		if !strings.EqualFold(p.Currency, "USD") {
			continue
		}
		r := parseFloatAny(p.Rate)
		mc := parseFloatAny(p.MonthlyCap)
		if r > 0 || mc > 0 {
			return r, mc, true
		}
	}
	return 0, 0, false
}

func buildDigitalOceanVPSOffers(providerSlug string, skus []doCatalogSKU) []model.RawOffer {
	offers := make([]model.RawOffer, 0, len(skus))
	seen := make(map[string]bool)

	for _, s := range skus {
		attrs := doAttrMap(s)
		vcpu := int(math.Round(parseFloatAny(attrs["vcpu"])))
		ramGB := parseFloatAny(attrs["memory_gb"])
		diskGB := int(math.Round(parseFloatAny(attrs["disk_gb"])))
		sizeSlug := attrs["size_slug"]
		if vcpu <= 0 || ramGB <= 0 {
			continue
		}
		ratePerSec, monthlyCap, ok := doUSDPrice(s)
		if !ok || monthlyCap <= 0 {
			continue
		}
		keyID := sizeSlug
		if keyID == "" {
			keyID = s.SKU
		}
		offerKey := "do:" + strings.ToLower(keyID)
		if seen[offerKey] {
			continue
		}
		seen[offerKey] = true

		hourly := 0.0
		if ratePerSec > 0 {
			hourly = math.Round(ratePerSec*3600.0*100000) / 100000
		}
		var bwGB float64
		for _, al := range s.Allowances {
			u := strings.ToUpper(strings.TrimSpace(al.Unit))
			if u == "GIB" || u == "GB" {
				if q := parseFloatAny(al.Quantity); q > 0 {
					bwGB = q
					break
				}
			}
		}

		family := attrs["plan_family"]
		if family == "" {
			family = s.Group.Name
		}
		cpuType := attrs["cpu_type"]
		lowerName := strings.ToLower(s.DisplayName + " " + sizeSlug)
		hasNVMe := strings.Contains(lowerName, "nvme") || strings.Contains(lowerName, "premium") || strings.Contains(lowerName, "amd") || strings.Contains(lowerName, "intel")

		specs := map[string]any{
			"vcpu":       vcpu,
			"ram_gb":     ramGB,
			"disk_gb":    diskGB,
			"size_slug":  sizeSlug,
			"family":     family,
			"cpu_type":   cpuType,
			"has_nvme":   hasNVMe,
			"sku":        s.SKU,
		}
		if hourly > 0 {
			specs["hourly_usd"] = hourly
		}
		if bwGB > 0 {
			specs["bandwidth_gb"] = bwGB
		}
		if gbps := parseFloatAny(attrs["network_throughput_gbps"]); gbps > 0 {
			specs["port_speed_mbps"] = int(math.Round(gbps * 1000))
		}

		title := fmt.Sprintf("DigitalOcean %s (%d vCPU / %g GB)", keyID, vcpu, ramGB)
		if family != "" {
			title = fmt.Sprintf("DigitalOcean %s · %s (%d vCPU / %g GB)", family, keyID, vcpu, ramGB)
		}

		tags := []string{"digitalocean", "cloud-vm", "droplet"}
		if family != "" {
			tags = append(tags, slugify(family))
		}
		if hasNVMe {
			tags = append(tags, "nvme")
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryVPS,
			SubCategory:          "cloud-vm",
			OfferKey:             offerKey,
			Slug:                 slugify("do-" + keyID),
			Title:                title,
			Region:               "global",
			Datacenter:           "Global (NYC/SFO/FRA/SGP/LON)",
			Currency:             "USD",
			PriceAmount:          monthlyCap,
			PriceBasis:           "month",
			BillingCycle:         "monthly",
			NormalizedMonthlyUSD: ptrFloat(monthlyCap),
			UnitMetricUSD:        ptrFloat(monthlyCap / ramGB),
			UnitMetricLabel:      "$/GB RAM",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://www.digitalocean.com/pricing/droplets",
			Specs:                specs,
			Tags:                 tags,
		})
	}
	return offers
}

func buildDigitalOceanGPUOffers(providerSlug string, skus []doCatalogSKU) []model.RawOffer {
	offers := make([]model.RawOffer, 0, len(skus))
	seen := make(map[string]bool)

	for _, s := range skus {
		attrs := doAttrMap(s)
		gpuCount := int(math.Round(parseFloatAny(attrs["gpu_count"])))
		if gpuCount <= 0 {
			continue
		}
		ratePerSec, monthlyCap, ok := doUSDPrice(s)
		if !ok || ratePerSec <= 0 {
			continue
		}
		hourly := math.Round(ratePerSec*3600.0*10000) / 10000
		if hourly <= 0 {
			continue
		}
		sizeSlug := attrs["size_slug"]
		keyID := sizeSlug
		if keyID == "" {
			keyID = s.SKU
		}
		offerKey := "do-gpu:" + strings.ToLower(keyID)
		if seen[offerKey] {
			continue
		}
		seen[offerKey] = true

		gpuModel := formatDOGPUModel(attrs["gpu_model"], s.DisplayName)
		vramGB := int(math.Round(parseFloatAny(attrs["gpu_vram_gb"])))
		vcpu := int(math.Round(parseFloatAny(attrs["vcpu"])))
		ramGB := int(math.Round(parseFloatAny(attrs["memory_gb"])))
		diskGB := int(math.Round(parseFloatAny(attrs["disk_gb"])))
		perGPU := hourly / float64(gpuCount)

		specs := map[string]any{
			"gpu_type":  gpuModel,
			"num_gpus":  gpuCount,
			"vram_gb":   vramGB,
			"vcpu":      vcpu,
			"ram_gb":    ramGB,
			"disk_gb":   diskGB,
			"size_slug": sizeSlug,
			"sku":       s.SKU,
		}
		if monthlyCap > 0 {
			specs["monthly_cap_usd"] = monthlyCap
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryAI,
			SubCategory:          "gpu-cloud",
			OfferKey:             offerKey,
			Slug:                 slugify("do-gpu-" + keyID),
			Title:                fmt.Sprintf("DigitalOcean · %dx %s", gpuCount, gpuModel),
			Region:               "us-east",
			Datacenter:           "DigitalOcean GPU Regions",
			Currency:             "USD",
			PriceAmount:          hourly,
			PriceBasis:           "hour",
			BillingCycle:         "hourly",
			NormalizedMonthlyUSD: ptrFloat(hourly),
			UnitMetricUSD:        ptrFloat(perGPU),
			UnitMetricLabel:      "$/GPU/hr",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://www.digitalocean.com/pricing/gpu-droplets",
			Specs:                specs,
			Tags:                 []string{"gpu", "digitalocean", slugify(gpuModel)},
		})
	}
	return offers
}

func formatDOGPUModel(raw, fallback string) string {
	s := strings.TrimSpace(raw)
	if s == "" {
		return strings.TrimSpace(fallback)
	}
	s = strings.ReplaceAll(s, "_", " ")
	parts := strings.Fields(s)
	for i, p := range parts {
		up := strings.ToUpper(p)
		switch up {
		case "NVIDIA", "AMD", "RTX", "L40S", "H100", "H200", "B200", "A100", "MI300X", "MI325X":
			parts[i] = up
		default:
			parts[i] = strings.ToUpper(p[:1]) + strings.ToLower(p[1:])
		}
	}
	return strings.Join(parts, " ")
}
