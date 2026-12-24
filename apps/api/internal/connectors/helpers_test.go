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
