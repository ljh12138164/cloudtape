package connectors

import (
	"testing"

	"cloudtape/internal/model"
)

func TestParseVerdaJSONSplitsVPSAndGPU(t *testing.T) {
	body := []byte(`[
		{
			"instance_type": "CPU-TURIN.4V.16G",
			"name": "AMD Turin",
			"model": "CPU Node Turin",
			"currency": "usd",
			"cpu": {"description": "4 CPU", "number_of_cores": 4, "model": "AMD EPYC Turin"},
			"memory": {"size_in_gigabytes": 16},
			"gpu": {"description": "", "number_of_gpus": 0},
			"gpu_memory": {"size_in_gigabytes": 0},
			"storage": {"description": "dynamic"},
			"location_prices": [
				{"location_code": "FIN-01", "price_per_hour": "0.04800", "spot_price": "0.01920"},
				{"location_code": "us-southwest-1", "price_per_hour": "0.05000", "spot_price": "0.02000"}
			]
		},
		{
			"instance_type": "2H200.64V",
			"name": "2x H200 SXM",
			"model": "H200",
			"p2p": "900 GB/s",
			"currency": "usd",
			"cpu": {"description": "64 CPU", "number_of_cores": 64},
			"memory": {"size_in_gigabytes": 480},
			"gpu": {"description": "2x H200", "number_of_gpus": 2},
			"gpu_memory": {"size_in_gigabytes": 282},
			"storage": {"description": "2TB NVMe"},
			"location_prices": [
				{"location_code": "FIN-01", "price_per_hour": "6.40", "spot_price": "2.56"}
			]
		}
	]`)

	vpsOffers, err := parseVerdaJSON("verda_vps", "https://verda.com/pricing", "vps", body)
	if err != nil {
		t.Fatalf("parseVerdaJSON vps failed: %v", err)
	}
	if len(vpsOffers) != 2 {
		t.Fatalf("expected 2 vps offers, got %d", len(vpsOffers))
	}
	if vpsOffers[0].Region != "eu" || vpsOffers[1].Region != "us-west" {
		t.Fatalf("unexpected regions: %q, %q", vpsOffers[0].Region, vpsOffers[1].Region)
	}
	if vpsOffers[0].NormalizedMonthlyUSD != nil || vpsOffers[0].StockStatus != model.StockUnknown {
		t.Fatalf("hourly vps must leave NormalizedMonthlyUSD nil and StockStatus unknown, got norm=%v stock=%s",
			vpsOffers[0].NormalizedMonthlyUSD, vpsOffers[0].StockStatus)
	}

	gpuOffers, err := parseVerdaJSON("verda_gpu", "https://verda.com/pricing", "gpu", body)
	if err != nil {
		t.Fatalf("parseVerdaJSON gpu failed: %v", err)
	}
	if len(gpuOffers) != 1 {
		t.Fatalf("expected 1 gpu offer, got %d", len(gpuOffers))
	}
	if gpuOffers[0].Category != model.CategoryAI || gpuOffers[0].UnitMetricUSD == nil || *gpuOffers[0].UnitMetricUSD != 3.2 {
		t.Fatalf("unexpected gpu offer: cat=%s unit=%v", gpuOffers[0].Category, gpuOffers[0].UnitMetricUSD)
	}
	if gpuOffers[0].Specs["disk_gb"] != 2000 || gpuOffers[0].StockStatus != model.StockUnknown {
		t.Fatalf("unexpected gpu specs/stock: %v %s", gpuOffers[0].Specs, gpuOffers[0].StockStatus)
	}
}

func TestParseHuggingFaceRouterJSON(t *testing.T) {
	body := []byte(`{
		"data": [
			{
				"id": "zai-org/GLM-5",
				"architecture": {"input_modalities": ["text"], "output_modalities": ["text"]},
				"reasoning": {"mandatory": true},
				"providers": [
					{
						"provider": "deepinfra",
						"provider_name": "DeepInfra",
						"status": "live",
						"context_length": 131072,
						"supports_tools": true,
						"supports_structured_output": true,
						"quantization": "fp8",
						"throughput": 220,
						"first_token_latency_ms": 310,
						"pricing": {"input": 0.4, "output": 1.6, "input_cache_read": 0.1}
					},
					{
						"provider": "staged-prov",
						"status": "staging",
						"pricing": {"input": 0.1, "output": 0.2}
					}
				]
			},
			{
				"id": "img-only/model",
				"architecture": {"input_modalities": ["text"], "output_modalities": ["image"]},
				"providers": [{"provider": "fal", "status": "live", "pricing": {"input": 0.1, "output": 0.1}}]
			}
		]
	}`)

	offers, err := parseHuggingFaceRouterJSON("huggingface_router", body)
	if err != nil {
		t.Fatalf("parseHuggingFaceRouterJSON failed: %v", err)
	}
	if len(offers) != 1 {
		t.Fatalf("expected 1 live text offer, got %d", len(offers))
	}
	got := offers[0]
	if got.OfferKey != "hf:zai-org/GLM-5:deepinfra" || got.PriceAmount != 1.6 || got.UnitMetricUSD == nil || *got.UnitMetricUSD != 0.4 {
		t.Fatalf("unexpected offer: %+v", got)
	}
	if got.Specs["supports_reasoning"] != true || got.Specs["supports_tools"] != true || got.Specs["cache_read_1m"] != 0.1 {
		t.Fatalf("missing expected specs: %+v", got.Specs)
	}
}

func TestAiraloTargetsIncludeCountriesAndRegions(t *testing.T) {
	targets := airaloTargets()
	var countries, regions int
	for _, tgt := range targets {
		switch tgt.subCategory {
		case "single-country":
			countries++
		case "regional":
			regions++
		}
	}
	if countries < 18 || regions < 5 {
		t.Fatalf("expected >=18 countries and >=5 regions, got countries=%d regions=%d", countries, regions)
	}
}

func TestAggregateVastOffersGroupsByGPUCountAndCountry(t *testing.T) {
	rows := []vastOffer{
		{GPUName: "RTX 4090", NumGPUs: 1, GPURAM: 24576, CPUCores: 16, CPURAM: 65536, DiskSpace: 200, DPHTotal: 0.42, Geolocation: "Texas, US", Reliability2: 0.995, Rentable: true, Rented: false},
		{GPUName: "RTX 4090", NumGPUs: 1, GPURAM: 24576, CPUCores: 16, CPURAM: 65536, DiskSpace: 200, DPHTotal: 0.35, Geolocation: "California, US", Reliability2: 0.991, Rentable: true, Rented: false},
		{GPUName: "H100 SXM", NumGPUs: 2, GPURAM: 81920, CPUCores: 32, CPURAM: 262144, DiskSpace: 1000, DPHTotal: 4.80, Geolocation: "Helsinki, FI", Reliability2: 0.998, Rentable: true, Rented: false},
		{GPUName: "RTX 4090", NumGPUs: 1, GPURAM: 24576, DPHTotal: 0.20, Geolocation: "US", Rentable: false, Rented: true},
	}
	offers, err := aggregateVastOffers("vast_ai", "https://cloud.vast.ai/", rows)
	if err != nil {
		t.Fatalf("aggregateVastOffers failed: %v", err)
	}
	if len(offers) != 2 {
		t.Fatalf("expected 2 grouped offers, got %d", len(offers))
	}
	if offers[0].OfferKey != "vast:h100-sxm:2x:fi" || offers[0].PriceAmount != 4.8 || *offers[0].UnitMetricUSD != 2.4 {
		t.Fatalf("unexpected h100 offer: %+v", offers[0])
	}
	if offers[1].OfferKey != "vast:rtx-4090:1x:us" || offers[1].PriceAmount != 0.35 || offers[1].Specs["verified_hosts"] != 2 || offers[1].StockStatus != model.StockInStock {
		t.Fatalf("unexpected rtx 4090 floor offer: %+v", offers[1])
	}
}
