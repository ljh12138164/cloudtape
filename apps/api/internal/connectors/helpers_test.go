package connectors

import "testing"

func TestNormalizeRegion(t *testing.T) {
	cases := map[string]string{
		"FSN1-DC8":            "eu",
		"HEL1-DC5":            "eu",
		"LAX DC6":             "us-west",
		"Los Angeles":         "us-west",
		"Tokyo NRT":           "jp",
		"Osaka JPOS_1 JP":     "jp",
		"JPTY_1":              "jp",
		"CABC_1 Vancouver":    "us-west",
		"Ukraine":             "global",
		"United Kingdom":      "eu",
		"sgp":                 "sg",
		"Hong Kong HK":        "hk",
		"BHS":                 "us-east",
		"ap-southeast Sydney": "au",
		"Multi-Region":        "global",
	}
	for in, want := range cases {
		if got := normalizeRegion(in); got != want {
			t.Errorf("normalizeRegion(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestSlugify(t *testing.T) {
	if got := slugify("BandwagonHost 20G KVM / CN2-GIA!"); got != "bandwagonhost-20g-kvm-cn2-gia" {
		t.Fatalf("unexpected slug: %q", got)
	}
}

func TestParseTotalDiskGBAndCPUCores(t *testing.T) {
	diskCases := map[string]int{
		"2 x 512 GB NVMe SSD":                 1024,
		"2x 1.92 TB NVMe SSD Datacenter":      3840,
		"4 x 16 TB SATA Enterprise HDD":       64000,
		"2 x 480GB SSD + 2 x 4TB HDD":         8960,
		"SoftRaid 2x960GB NVMe":               1920,
		"No storage listed":                   0,
	}
	for in, want := range diskCases {
		if got := parseTotalDiskGB(in); got != want {
			t.Errorf("parseTotalDiskGB(%q) = %d, want %d", in, got, want)
		}
	}

	cpuCases := map[string]int{
		"AMD Ryzen 5 3600 (6-Core)": 6,
		"Intel Xeon 16 cores":       16,
		"AMD EPYC 12c/24t":          12,
		"Intel Core i5-13500":       0,
	}
	for in, want := range cpuCases {
		if got := parseCPUCores(in); got != want {
			t.Errorf("parseCPUCores(%q) = %d, want %d", in, got, want)
		}
	}
}

func TestParseCloudflareRegistrarJSON(t *testing.T) {
	raw := []byte(`{"com":{"registration":11.17,"renewal":11.17,"updatedAt":"2026-12-23"},"dev":{"registration":8.2,"renewal":12.2,"updatedAt":"2026-12-23"}}`)
	offers, err := parseCloudflareRegistrarJSON("cloudflare_registrar", raw)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(offers) != 2 {
		t.Fatalf("expected 2 offers, got %d", len(offers))
	}
	foundDev := false
	for _, o := range offers {
		if o.OfferKey == "cf-tld:dev" {
			foundDev = true
			if o.Specs["tco_3yr"] != 32.6 {
				t.Fatalf("expected tco_3yr=32.6, got %v", o.Specs["tco_3yr"])
			}
		}
	}
	if !foundDev {
		t.Fatalf("missing .dev offer")
	}
}

func TestParseOpenRouterFiltersNonTextAndPerRequestModels(t *testing.T) {
	raw := []byte(`{"data":[
		{"id":"google/lyria-4","name":"Google: Lyria 4","context_length":4096,"architecture":{"modality":"text+audio->text+audio","output_modalities":["text","audio"]},"pricing":{"prompt":"0","completion":"0","request":"0.1"}},
		{"id":"black-forest/flux","name":"FLUX","context_length":0,"architecture":{"modality":"text->image","output_modalities":["image"]},"pricing":{"prompt":"0","completion":"0","image":"0.05"}},
		{"id":"meta/llama-free:free","name":"Llama Free","context_length":128000,"architecture":{"modality":"text->text","output_modalities":["text"]},"pricing":{"prompt":"0","completion":"0"}},
		{"id":"deepseek/deepseek-r1","name":"DeepSeek R1","context_length":64000,"is_open_weight":true,"architecture":{"modality":"text+image->text","input_modalities":["text","image"],"output_modalities":["text"]},"top_provider":{"max_completion_tokens":32768},"supported_parameters":["reasoning","tools","structured_outputs"],"pricing":{"prompt":"0.0000005","completion":"0.000002","input_cache_read":"0.0000001","input_cache_write":"0.0000006"}}
	]}`)
	offers, err := parseOpenRouterJSON("openrouter", raw)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(offers) != 2 {
		t.Fatalf("expected 2 text LLM offers (excluding Lyria & FLUX), got %d: %+v", len(offers), offers)
	}
	if offers[0].OfferKey != "or:meta/llama-free:free" || offers[0].Specs["is_free"] != true {
		t.Fatalf("expected free text model kept, got %+v", offers[0])
	}
	if offers[1].OfferKey != "or:deepseek/deepseek-r1" || offers[1].Specs["is_free"] != false {
		t.Fatalf("expected paid DeepSeek model kept, got %+v", offers[1])
	}
	if offers[1].Specs["modality"] != "text+image->text" || offers[1].Specs["max_output_tokens"] != 32768 || offers[1].Specs["supports_reasoning"] != true || offers[1].Specs["supports_tools"] != true || offers[1].Specs["supports_json"] != true {
		t.Fatalf("expected enriched openrouter metadata, got %+v", offers[1].Specs)
	}
}

func TestParseESIMAccessFiltersMicroPacksAndTagsB2B(t *testing.T) {
	raw := []byte(`{"timestamp":"2026-12-25","products":[
		{"slug":"jp-100mb","name":"Japan 100MB 7Days","packageCode":"JP100","code":"JP","type":"Country","locationName":"Japan","price":0.3,"volumeGB":0.1,"volumeDisplay":"100MB","days":7},
		{"slug":"jp-5gb","name":"Japan 5GB 15Days","packageCode":"JP5G","code":"JP","type":"Country","locationName":"Japan","price":4.5,"volumeGB":5,"volumeDisplay":"5GB","days":15,"reloadable":"Yes"}
	]}`)
	offers, _, err := parseESIMAccessJSON("esimaccess", raw)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(offers) != 1 || offers[0].OfferKey != "ea:JP5G" {
		t.Fatalf("expected only >=1GB offer kept, got %+v", offers)
	}
	if offers[0].Specs["channel_type"] != "B2B Wholesale" || offers[0].Specs["reloadable"] != "Yes" {
		t.Fatalf("expected B2B Wholesale + reloadable spec, got %v", offers[0].Specs)
	}
}

func TestDetectBWHRoutePrecedence(t *testing.T) {
	cases := []struct {
		name, dcID, dcName, want string
	}{
		{"HK CN2 GIA 20G", "HKHK_8", "Hong Kong CN2 GIA", "HK CN2/CMI"},
		{"Tokyo CN2 GIA", "JPTY_1", "Tokyo CN2 GIA", "Japan CN2 GIA"},
		{"Osaka Plan", "JPOS_1", "Japan SoftBank", "Japan SoftBank"},
		{"Amsterdam Plan", "EUNL_9", "Netherlands CN2", "EU 9929/CMIN2"},
		{"20G KVM PROMO", "USCA_6", "Los Angeles DC6 CN2 GIA-E", "CN2 GIA-E"},
		{"40G KVM PROMO", "USCA_2", "Los Angeles", "Standard KVM"},
	}
	for _, tc := range cases {
		if got := detectBWHRoute(tc.name, tc.dcID, tc.dcName); got != tc.want {
			t.Errorf("detectBWHRoute(%q, %q, %q) = %q, want %q", tc.name, tc.dcID, tc.dcName, got, tc.want)
		}
	}
}

func TestParseShadeformSkipsCPUOnlyAndMarksRunPodOverlap(t *testing.T) {
	raw := []byte(`{"instance_types":[
		{"cloud":"massedcompute","shade_instance_type":"cpu-1","hourly_price":12,"configuration":{"num_gpus":1,"gpu_type":"CPU","vram_per_gpu_in_gb":0,"vcpus":4,"memory_in_gb":8},"availability":[{"region":"us","available":true}]},
		{"cloud":"runpod","shade_instance_type":"rtx4090","hourly_price":60,"configuration":{"num_gpus":1,"gpu_type":"RTX4090","vram_per_gpu_in_gb":24,"vcpus":16,"memory_in_gb":64},"availability":[{"region":"us","available":true}]}
	]}`)
	offers, err := parseShadeformJSON("shadeform", raw)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(offers) != 1 || offers[0].Specs["direct_source"] != "runpod" {
		t.Fatalf("expected 1 GPU offer with direct_source=runpod, got %+v", offers)
	}
}
