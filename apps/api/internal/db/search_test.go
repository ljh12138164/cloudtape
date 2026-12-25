package db

import "testing"

func TestParseSearchQueryChineseMultiTokenAndAliases(t *testing.T) {
	ps := ParseSearchQuery("搬瓦工 东京 2G 10刀", "", "")
	if ps.InferredRAM == nil || *ps.InferredRAM != 2 {
		t.Fatalf("expected inferred RAM=2, got %v", ps.InferredRAM)
	}
	if ps.InferredMax == nil || *ps.InferredMax != 10 {
		t.Fatalf("expected inferred MaxUSD=10, got %v", ps.InferredMax)
	}
	if len(ps.Tokens) != 2 {
		t.Fatalf("expected 2 text tokens (搬瓦工, 东京), got %+v", ps.Tokens)
	}
	if ps.Tokens[0].Raw != "搬瓦工" || ps.Tokens[1].Region != "jp" {
		t.Fatalf("unexpected tokens: %+v", ps.Tokens)
	}
}

func TestParseSearchQueryUnspacedCJKAndASCII(t *testing.T) {
	ps := ParseSearchQuery("vultr日本nvme", "vps", "")
	if !ps.WantNVMe {
		t.Fatalf("expected WantNVMe=true")
	}
	if len(ps.Tokens) != 2 || ps.Tokens[0].Raw != "vultr" || ps.Tokens[1].Region != "jp" {
		t.Fatalf("expected [vultr, 日本(jp)], got %+v", ps.Tokens)
	}
}

func TestParseSearchQueryDomainAndIntent(t *testing.T) {
	ps := ParseSearchQuery("com 域名", "", "")
	if ps.ExactTLD != ".com" || ps.BoostSubCat != "domain" {
		t.Fatalf("expected ExactTLD=.com and BoostSubCat=domain, got %+v", ps)
	}
	if len(ps.Tokens) != 1 || ps.Tokens[0].Raw != ".com" {
		t.Fatalf("expected single .com token, got %+v", ps.Tokens)
	}

	ps2 := ParseSearchQuery("8卡 H100", "", "")
	if ps2.InferredGPU == nil || *ps2.InferredGPU != 8 {
		t.Fatalf("expected InferredGPU=8, got %+v", ps2)
	}
	if len(ps2.Tokens) != 1 || ps2.Tokens[0].Raw != "h100" {
		t.Fatalf("expected h100 token, got %+v", ps2.Tokens)
	}
}

func TestParseSearchQueryESIMPreserves5GNetwork(t *testing.T) {
	ps := ParseSearchQuery("日本 5g 7天", "esim", "")
	if ps.InferredData != nil {
		t.Fatalf("5g on esim should stay text match for 5G network, not data cap, got %v", *ps.InferredData)
	}
	if ps.InferredDays == nil || *ps.InferredDays != 7 {
		t.Fatalf("expected InferredDays=7, got %+v", ps)
	}
}
