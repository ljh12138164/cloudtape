package connectors

import (
	"context"
	"strings"
	"testing"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

type mockPhase2Client struct {
	responses map[string]*httpfetch.Response
}

func (m *mockPhase2Client) Get(_ context.Context, rawURL string, _ string, _ map[string]string) (*httpfetch.Response, error) {
	if r, ok := m.responses[rawURL]; ok {
		return r, nil
	}
	for k, r := range m.responses {
		if strings.HasPrefix(rawURL, k) {
			return r, nil
		}
	}
	return &httpfetch.Response{StatusCode: 404, Body: []byte("not found")}, nil
}

func TestDigitalOceanConnector_VPSAndGPU(t *testing.T) {
	vpsBody := `{
		"skus": [
			{
				"sku": "1-DR-DROPL-00079",
				"display_name": "Dedicated Regular CPU Optimized Droplets - 16VCPU 32GB RAM 200GB",
				"group": {"id": "droplet-dedicated", "name": "Dedicated"},
				"attributes": [
					{"name": "cpu_type", "value": "Dedicated"},
					{"name": "disk_gb", "value": "200", "unit": "GIB"},
					{"name": "memory_gb", "value": "32", "unit": "GIB"},
					{"name": "network_throughput_gbps", "value": "2"},
					{"name": "plan_family", "value": "CPU Optimized"},
					{"name": "size_slug", "value": "c-16"},
					{"name": "vcpu", "value": "16"}
				],
				"prices": [{"currency": "USD", "unit": "ITEM_PER_SECOND", "rate": "0.0001388888888889", "monthly_cap": "336.00"}],
				"allowances": [{"quantity": "7000", "unit": "GIB"}]
			}
		],
		"next_page_token": ""
	}`
	gpuBody := `{
		"skus": [
			{
				"sku": "1-DR-DROPL-00288",
				"display_name": "H100 GPU - 1X",
				"group": {"id": "gpu-droplet-h100", "name": "H100"},
				"attributes": [
					{"name": "disk_gb", "value": "720", "unit": "GIB"},
					{"name": "gpu_count", "value": "1"},
					{"name": "gpu_model", "value": "nvidia_h100"},
					{"name": "gpu_vram_gb", "value": "80", "unit": "GIB"},
					{"name": "memory_gb", "value": "240", "unit": "GIB"},
					{"name": "size_slug", "value": "gpu-h100x1-80gb"},
					{"name": "vcpu", "value": "20"}
				],
				"prices": [{"currency": "USD", "unit": "ITEM_PER_SECOND", "rate": "0.001225", "monthly_cap": "3281.04"}]
			}
		]
	}`

	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://api.digitalocean.com/v2/catalog/product-groups/droplets/skus":     {StatusCode: 200, Body: []byte(vpsBody)},
		"https://api.digitalocean.com/v2/catalog/product-groups/gpu-droplets/skus": {StatusCode: 200, Body: []byte(gpuBody)},
	}}

	vpsConn := &DigitalOceanConnector{Client: client, Mode: "vps"}
	vpsRes, err := vpsConn.Fetch(context.Background(), config.SourceConfig{Slug: "digitalocean"})
	if err != nil || len(vpsRes.Offers) != 1 {
		t.Fatalf("do vps fetch err=%v len=%d", err, len(vpsRes.Offers))
	}
	if vpsRes.Offers[0].PriceAmount != 336.0 || vpsRes.Offers[0].Specs["vcpu"] != 16 {
		t.Fatalf("unexpected do vps offer: %+v", vpsRes.Offers[0])
	}

	gpuConn := &DigitalOceanConnector{Client: client, Mode: "gpu"}
	gpuRes, err := gpuConn.Fetch(context.Background(), config.SourceConfig{Slug: "digitalocean_gpu"})
	if err != nil || len(gpuRes.Offers) != 1 {
		t.Fatalf("do gpu fetch err=%v len=%d", err, len(gpuRes.Offers))
	}
	if gpuRes.Offers[0].PriceAmount != 4.41 || gpuRes.Offers[0].Specs["vram_gb"] != 80 {
		t.Fatalf("unexpected do gpu offer: %+v", gpuRes.Offers[0])
	}
}

func TestOCIConnector_VPSAndGPU(t *testing.T) {
	body := `{
		"lastUpdated": "2026-12-10T17:15:23Z",
		"items": [
			{"partNumber": "B93297", "displayName": "Compute - Standard - A1 - OCPU", "metricName": "OCPU Per Hour", "serviceCategory": "Compute - Virtual Machine", "currencyCodeLocalizations": [{"currencyCode": "USD", "prices": [{"model": "PAY_AS_YOU_GO", "value": 0, "rangeMin": 0, "rangeMax": 3000}, {"model": "PAY_AS_YOU_GO", "value": 0.01, "rangeMin": 3000, "rangeMax": 999999999}]}]},
			{"partNumber": "B93298", "displayName": "Compute - Standard - A1 - Memory", "metricName": "Gigabyte Per Hour", "serviceCategory": "Compute - Virtual Machine", "currencyCodeLocalizations": [{"currencyCode": "USD", "prices": [{"model": "PAY_AS_YOU_GO", "value": 0, "rangeMin": 0, "rangeMax": 18000}, {"model": "PAY_AS_YOU_GO", "value": 0.0015, "rangeMin": 18000, "rangeMax": 999999999}]}]},
			{"partNumber": "B109479", "displayName": "Compute - GPU - L40S", "metricName": "GPU Per Hour", "serviceCategory": "Compute - GPU", "currencyCodeLocalizations": [{"currencyCode": "USD", "prices": [{"model": "PAY_AS_YOU_GO", "value": 3.5}]}]}
		]
	}`
	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://apexapps.oracle.com/pls/apex/cetools/api/v1/products/": {StatusCode: 200, Body: []byte(body)},
	}}

	vpsRes, err := (&OCIConnector{Client: client, Mode: "vps"}).Fetch(context.Background(), config.SourceConfig{Slug: "oci"})
	if err != nil || len(vpsRes.Offers) != 3 {
		t.Fatalf("oci vps err=%v len=%d", err, len(vpsRes.Offers))
	}
	if vpsRes.Offers[0].PriceAmount <= 0 || vpsRes.Offers[0].Specs["free_tier"] == nil {
		t.Fatalf("unexpected oci vps offer: %+v", vpsRes.Offers[0])
	}

	gpuRes, err := (&OCIConnector{Client: client, Mode: "gpu"}).Fetch(context.Background(), config.SourceConfig{Slug: "oci_gpu"})
	if err != nil || len(gpuRes.Offers) != 1 {
		t.Fatalf("oci gpu err=%v len=%d", err, len(gpuRes.Offers))
	}
	if gpuRes.Offers[0].PriceAmount != 3.5 || gpuRes.Offers[0].Specs["vram_gb"] != 48 {
		t.Fatalf("unexpected oci gpu offer: %+v", gpuRes.Offers[0])
	}
}

func TestRoamduneConnector(t *testing.T) {
	body := `[
		{"id":"tiny-1","planTitle":"eSIM Japan 0.1 GB / 7 Days","validity":7,"validityUnit":"days","dataCap":0.1,"dataUnit":"GB","unlimited":false,"prices":{"USD":0.99},"link":"https://roamdune.com/jp","coverages":[{"code":"JP","name":"Japan","networks":[{"name":"SoftBank","types":["5G"]}]}]},
		{"id":"jp-5gb","planTitle":"eSIM Japan 5 GB / 30 Days","validity":30,"validityUnit":"days","dataCap":5,"dataUnit":"GB","unlimited":false,"prices":{"USD":7.5},"link":"https://roamdune.com/jp?plan=jp-5gb","coverages":[{"code":"JP","name":"Japan","networks":[{"name":"KDDI","types":["5G","4G"]}]}],"canTopUp":true,"tethering":true}
	]`
	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://roamdune.com/api/products": {StatusCode: 200, Body: []byte(body)},
	}}
	res, err := (&RoamduneConnector{Client: client}).Fetch(context.Background(), config.SourceConfig{Slug: "roamdune"})
	if err != nil || len(res.Offers) != 1 {
		t.Fatalf("roamdune err=%v len=%d", err, len(res.Offers))
	}
	o := res.Offers[0]
	if o.Region != "jp" || o.UnitMetricUSD == nil || *o.UnitMetricUSD != 1.5 || o.Specs["speed"] != "5G" {
		t.Fatalf("unexpected roamdune offer: %+v", o)
	}
}

func TestBunnyNetConnector(t *testing.T) {
	cdnMD := `
| Region | Price |
| - | - |
| Europe & North America | \$0.01/GB |
| Asia & Oceania | \$0.03/GB |
| First 500 TB | \$0.005/GB |
`
	stMD := `
## Standard (HDD) tier
* **Single region**: \$0.01/GB
## Edge (SSD) tier
* **Single region**: \$0.02/GB
`
	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://bunny.net/docs/cdn/pricing.md":     {StatusCode: 200, Body: []byte(cdnMD)},
		"https://bunny.net/docs/storage/pricing.md": {StatusCode: 200, Body: []byte(stMD)},
	}}
	res, err := (&BunnyNetConnector{Client: client}).Fetch(context.Background(), config.SourceConfig{Slug: "bunny_net"})
	if err != nil || len(res.Offers) != 5 {
		t.Fatalf("bunny err=%v len=%d", err, len(res.Offers))
	}
	if res.Offers[0].PriceAmount != 0.01 || res.Offers[2].PriceAmount != 0.005 || res.Offers[4].PriceAmount != 0.02 {
		t.Fatalf("unexpected bunny offers: %+v", res.Offers)
	}
}

func TestFlyIOConnector(t *testing.T) {
	md := `
| Started Machine, ` + "`shared-cpu-1x`" + ` with 256MB RAM | \$2.19/month | Smallest |
| Started Machine, ` + "`shared-cpu-1x`" + ` with 512MB RAM | \$3.69/month | |
| Started Machine, ` + "`shared-cpu-1x`" + ` with 1GB RAM | \$6.70/month | |
| Started Machine, ` + "`performance-1x`" + ` with 2GB RAM | \$33.00/month | |
`
	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://fly.io/docs/about/pricing.md": {StatusCode: 200, Body: []byte(md)},
	}}
	res, err := (&FlyIOConnector{Client: client}).Fetch(context.Background(), config.SourceConfig{Slug: "fly_io"})
	if err != nil || len(res.Offers) != 4 {
		t.Fatalf("fly err=%v len=%d", err, len(res.Offers))
	}
	if res.Offers[0].PriceAmount != 2.19 || res.Offers[3].PriceAmount != 33.0 {
		t.Fatalf("unexpected fly offers: %+v", res.Offers)
	}
}

func TestChutesConnector(t *testing.T) {
	body := `{
		"data": [{
			"id": "google/gemma-4-26B-A4B-it-TEE",
			"quantization": "fp4",
			"context_length": 262144,
			"max_output_length": 65536,
			"input_modalities": ["text", "image"],
			"output_modalities": ["text"],
			"supported_features": ["tools", "reasoning"],
			"confidential_compute": true,
			"pricing": {"prompt": 0.04, "completion": 0.146, "input_cache_read": 0.0108}
		}]
	}`
	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://llm.chutes.ai/v1/models": {StatusCode: 200, Body: []byte(body)},
	}}
	res, err := (&ChutesConnector{Client: client}).Fetch(context.Background(), config.SourceConfig{Slug: "chutes"})
	if err != nil || len(res.Offers) != 1 {
		t.Fatalf("chutes err=%v len=%d", err, len(res.Offers))
	}
	if res.Offers[0].Category != model.CategoryAI || res.Offers[0].PriceAmount != 0.146 || res.Offers[0].Specs["supports_reasoning"] != true {
		t.Fatalf("unexpected chutes offer: %+v", res.Offers[0])
	}
}

func TestAquanodeConnector(t *testing.T) {
	body := `{
		"success": true,
		"data": [
			{"available": 1, "gpuCount": 1, "gpuShortName": "RTX4090", "gpuMemory": "24", "availableCpu": 32, "availableMemory": {"value": 60, "unit": "GB"}, "availableStorage": {"value": 923, "unit": "GB"}, "interface": "PCIe 4.0 x16", "price": 0.45, "region": "United States", "countryCode": "US", "providerName": "simplepod", "connectorVerified": true},
			{"available": 2, "gpuCount": 1, "gpuShortName": "RTX4090", "gpuMemory": "24", "availableCpu": 32, "availableMemory": {"value": 60, "unit": "GB"}, "availableStorage": {"value": 923, "unit": "GB"}, "interface": "PCIe 4.0 x16", "price": 0.39, "region": "United States", "countryCode": "US", "providerName": "simplepod", "connectorVerified": true}
		]
	}`
	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://server.aquanode.io/api/v1/marketplace": {StatusCode: 200, Body: []byte(body)},
	}}
	res, err := (&AquanodeConnector{Client: client}).Fetch(context.Background(), config.SourceConfig{Slug: "aquanode"})
	if err != nil || len(res.Offers) != 1 {
		t.Fatalf("aquanode err=%v len=%d", err, len(res.Offers))
	}
	if res.Offers[0].PriceAmount != 0.39 || res.Offers[0].Specs["available_nodes"] != 3 {
		t.Fatalf("unexpected aquanode offer: %+v", res.Offers[0])
	}
}

func TestNameSiloConnector(t *testing.T) {
	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://www.namesilo.com/api/getPrices": {StatusCode: 200, Body: []byte(`{"reply":{"code":300,"detail":"success","com":{"registration":"13.95","renew":"13.95","transfer":"13.95"}}}`)},
	}}
	if _, err := (&NameSiloConnector{Client: client, APIKey: ""}).Fetch(context.Background(), config.SourceConfig{Slug: "namesilo"}); err == nil {
		t.Fatal("expected error when NAMESILO_API_KEY is empty")
	}
	res, err := (&NameSiloConnector{Client: client, APIKey: "demo-key"}).Fetch(context.Background(), config.SourceConfig{Slug: "namesilo"})
	if err != nil || len(res.Offers) != 1 {
		t.Fatalf("namesilo err=%v len=%d", err, len(res.Offers))
	}
	if res.Offers[0].Specs["tco_3yr"] != 41.85 {
		t.Fatalf("unexpected namesilo offer: %+v", res.Offers[0])
	}
}
