package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// AzureVMsConnector fetches popular Linux on-demand VM pricing from the public
// zero-auth Microsoft Azure Retail Prices API across core global regions.
type AzureVMsConnector struct{ Client vpsClient }

type azureSKUSpec struct {
	VCPU   int
	RAMGB  float64
	Family string
}

var azureTrackedSKUs = map[string]azureSKUSpec{
	"Standard_B1s":    {VCPU: 1, RAMGB: 1, Family: "Burstable"},
	"Standard_B2s":    {VCPU: 2, RAMGB: 4, Family: "Burstable"},
	"Standard_B2ms":   {VCPU: 2, RAMGB: 8, Family: "Burstable"},
	"Standard_B4ms":   {VCPU: 4, RAMGB: 16, Family: "Burstable"},
	"Standard_D2s_v5": {VCPU: 2, RAMGB: 8, Family: "General Purpose"},
	"Standard_D4s_v5": {VCPU: 4, RAMGB: 16, Family: "General Purpose"},
	"Standard_D8s_v5": {VCPU: 8, RAMGB: 32, Family: "General Purpose"},
	"Standard_E2s_v5": {VCPU: 2, RAMGB: 16, Family: "Memory Optimized"},
	"Standard_E4s_v5": {VCPU: 4, RAMGB: 32, Family: "Memory Optimized"},
}

var azureTrackedRegions = map[string]struct {
	Canonical string
	Label     string
}{
	"eastus":        {Canonical: "us-east", Label: "US East (Virginia)"},
	"westus2":       {Canonical: "us-west", Label: "US West 2 (Washington)"},
	"westeurope":    {Canonical: "eu", Label: "West Europe (Netherlands)"},
	"japaneast":     {Canonical: "jp", Label: "Japan East (Tokyo)"},
	"southeastasia": {Canonical: "sg", Label: "Southeast Asia (Singapore)"},
}

func azureRetailFilterURL(base string) string {
	skuClauses := []string{
		"armSkuName eq 'Standard_B1s'",
		"armSkuName eq 'Standard_B2s'",
		"armSkuName eq 'Standard_B2ms'",
		"armSkuName eq 'Standard_B4ms'",
		"armSkuName eq 'Standard_D2s_v5'",
		"armSkuName eq 'Standard_D4s_v5'",
		"armSkuName eq 'Standard_D8s_v5'",
		"armSkuName eq 'Standard_E2s_v5'",
		"armSkuName eq 'Standard_E4s_v5'",
	}
	regionClauses := []string{
		"armRegionName eq 'eastus'",
		"armRegionName eq 'westus2'",
		"armRegionName eq 'westeurope'",
		"armRegionName eq 'japaneast'",
		"armRegionName eq 'southeastasia'",
	}
	filter := fmt.Sprintf(
		"serviceName eq 'Virtual Machines' and priceType eq 'Consumption' and (%s) and (%s)",
		strings.Join(skuClauses, " or "),
		strings.Join(regionClauses, " or "),
	)
	u, err := url.Parse(base)
	if err != nil {
		return base
	}
	q := u.Query()
	q.Set("$filter", filter)
	u.RawQuery = q.Encode()
	return u.String()
}

func (c *AzureVMsConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	endpoint := src.SourceURL
	if !strings.Contains(endpoint, "$filter=") {
		endpoint = azureRetailFilterURL(endpoint)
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
		return res, fmt.Errorf("azure retail prices HTTP %d", resp.StatusCode)
	}

	var payload struct {
		Items []struct {
			ArmSkuName           string  `json:"armSkuName"`
			ArmRegionName        string  `json:"armRegionName"`
			Location             string  `json:"location"`
			ProductName          string  `json:"productName"`
			SkuName              string  `json:"skuName"`
			MeterName            string  `json:"meterName"`
			CurrencyCode         string  `json:"currencyCode"`
			RetailPrice          float64 `json:"retailPrice"`
			UnitOfMeasure        string  `json:"unitOfMeasure"`
			IsPrimaryMeterRegion bool    `json:"isPrimaryMeterRegion"`
		} `json:"Items"`
	}
	if err := json.Unmarshal(resp.Body, &payload); err != nil {
		return res, fmt.Errorf("parse azure retail json: %w", err)
	}

	seen := make(map[string]bool)
	offers := make([]model.RawOffer, 0, 45)
	for _, it := range payload.Items {
		spec, ok := azureTrackedSKUs[it.ArmSkuName]
		if !ok {
			continue
		}
		reg, ok := azureTrackedRegions[strings.ToLower(it.ArmRegionName)]
		if !ok {
			continue
		}
		if it.RetailPrice <= 0 || !strings.EqualFold(it.CurrencyCode, "USD") {
			continue
		}
		if !strings.EqualFold(it.UnitOfMeasure, "1 Hour") {
			continue
		}
		// Keep standard Linux on-demand only (exclude Windows, Spot, Low Priority)
		lowerProd := strings.ToLower(it.ProductName)
		lowerSku := strings.ToLower(it.SkuName + " " + it.MeterName)
		if strings.Contains(lowerProd, "windows") || strings.Contains(lowerSku, "spot") || strings.Contains(lowerSku, "low priority") {
			continue
		}

		key := fmt.Sprintf("%s:%s", it.ArmSkuName, strings.ToLower(it.ArmRegionName))
		if seen[key] {
			continue
		}
		seen[key] = true

		monthlyEst := math.Round(it.RetailPrice*730.0*100) / 100
		var unitUSD *float64
		if spec.RAMGB > 0 {
			u := math.Round((monthlyEst/spec.RAMGB)*1000) / 1000
			unitUSD = &u
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryVPS,
			SubCategory:          "cloud-vm",
			OfferKey:             key,
			Slug:                 slugify("azure-" + it.ArmSkuName + "-" + it.ArmRegionName),
			Title:                fmt.Sprintf("Azure %s (%d vCPU / %g GB) · %s", strings.TrimPrefix(it.ArmSkuName, "Standard_"), spec.VCPU, spec.RAMGB, reg.Label),
			Region:               reg.Canonical,
			Datacenter:           reg.Label,
			Currency:             "USD",
			PriceAmount:          monthlyEst,
			PriceBasis:           "month",
			BillingCycle:         "monthly",
			NormalizedMonthlyUSD: ptrFloat(monthlyEst),
			UnitMetricUSD:        unitUSD,
			UnitMetricLabel:      "$/GB RAM",
			StockStatus:          model.StockUnknown,
			IsEphemeral:          false,
			SourceURL:            "https://azure.microsoft.com/en-us/pricing/details/virtual-machines/linux/",
			Specs: map[string]any{
				"sku":        it.ArmSkuName,
				"family":     spec.Family,
				"vcpu":       spec.VCPU,
				"ram_gb":     spec.RAMGB,
				"hourly_usd": it.RetailPrice,
				"os":         "Linux",
			},
			Tags: []string{"azure", "cloud-vm", "linux", slugify(spec.Family)},
		})
	}
	if len(offers) == 0 {
		return res, fmt.Errorf("azure retail prices returned 0 matching Linux VM offers")
	}
	res.Offers = offers
	return res, nil
}
