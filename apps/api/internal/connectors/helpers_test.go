package connectors

import "testing"

func TestNormalizeRegion(t *testing.T) {
	cases := map[string]string{
		"FSN1-DC8":            "eu",
		"HEL1-DC5":            "eu",
		"LAX DC6":             "us-west",
		"Los Angeles":         "us-west",
		"Tokyo NRT":           "jp",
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
