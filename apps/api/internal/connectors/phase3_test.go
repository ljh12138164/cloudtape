package connectors

import (
	"context"
	"strings"
	"testing"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

func TestNeonConnector(t *testing.T) {
	md := `
| Plan feature | **Free** | **Launch** | **Scale** |
| - | - | - | - |
| [Compute](https://neon.com/docs/introduction/plans#compute) | 100 CU-hours/project | $0.106/CU-hour | $0.222/CU-hour |
| [Storage](https://neon.com/docs/introduction/plans#storage) | 1 GB/project | $0.35/GB-month | $0.35/GB-month |
| [Instant restore](https://neon.com/docs/introduction/plans#instant-restore) | No charge | $0.20/GB-month | $0.20/GB-month |
`
	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://neon.com/docs/introduction/plans.md": {StatusCode: 200, Body: []byte(md)},
	}}
	res, err := (&NeonConnector{Client: client}).Fetch(context.Background(), config.SourceConfig{Slug: "neon"})
	if err != nil || len(res.Offers) != 4 {
		t.Fatalf("neon fetch err=%v len=%d", err, len(res.Offers))
	}
	if res.Offers[0].PriceAmount != 0 || res.Offers[1].PriceAmount != 0.106 || res.Offers[2].PriceAmount != 0.222 || res.Offers[3].PriceAmount != 0.35 {
		t.Fatalf("unexpected neon rates: %+v", res.Offers)
	}
	if res.Offers[1].Category != model.CategoryCloud || res.Offers[1].SubCategory != "database" {
		t.Fatalf("unexpected neon category/sub: %+v", res.Offers[1])
	}
}

func TestRequestyConnector(t *testing.T) {
	body := `{
		"data": [
			{
				"api": "chat",
				"id": "fireworks/kimi-k3.2-flash",
				"input_price": 3e-07,
				"cached_price": 6e-09,
				"output_price": 1.2e-06,
				"context_window": 1048576,
				"max_output_tokens": 1048576,
				"supports_reasoning": true,
				"supports_tool_calling": true,
				"supports_vision": true,
				"open_weights": true,
				"data_retention_policy": "zdr",
				"geolocation": "global"
			},
			{
				"api": "embedding",
				"id": "openai/text-embedding-3-small",
				"input_price": 2e-08,
				"output_price": 0
			}
		]
	}`
	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://router.requesty.ai/v1/models": {StatusCode: 200, Body: []byte(body)},
	}}
	res, err := (&RequestyConnector{Client: client}).Fetch(context.Background(), config.SourceConfig{Slug: "requesty"})
	if err != nil || len(res.Offers) != 1 {
		t.Fatalf("requesty fetch err=%v len=%d", err, len(res.Offers))
	}
	o := res.Offers[0]
	if o.PriceAmount != 1.2 || o.UnitMetricUSD == nil || *o.UnitMetricUSD != 0.3 {
		t.Fatalf("unexpected requesty prices: out=%v in=%v", o.PriceAmount, o.UnitMetricUSD)
	}
	if o.Specs["cache_read_1m"] != 0.006 || o.Specs["zdr"] != true || o.Specs["is_open_weight"] != true {
		t.Fatalf("unexpected requesty specs: %+v", o.Specs)
	}
}

func TestVercelAIGatewayConnector(t *testing.T) {
	body := `{
		"data": [
			{
				"id": "alibaba/qwen3-vl-instruct",
				"name": "Qwen3 VL 235B",
				"type": "language",
				"context_window": 262144,
				"max_tokens": 65536,
				"zdr": "none",
				"tags": ["tool-use", "vision", "open-weights"],
				"modalities": {"input": ["text", "image"], "output": ["text"]},
				"pricing": {"input": "0.0000002", "output": "0.00000088", "input_cache_read": "0.00000011"}
			},
			{
				"id": "vercel/auto",
				"type": "language",
				"pricing": {}
			},
			{
				"id": "alibaba/happywan",
				"type": "video",
				"pricing": {"input": "0.000001", "output": "0.000002"}
			}
		]
	}`
	client := &mockPhase2Client{responses: map[string]*httpfetch.Response{
		"https://ai-gateway.vercel.sh/v1/models": {StatusCode: 200, Body: []byte(body)},
	}}
	res, err := (&VercelAIGatewayConnector{Client: client}).Fetch(context.Background(), config.SourceConfig{Slug: "vercel_ai_gateway"})
	if err != nil || len(res.Offers) != 1 {
		t.Fatalf("vercel gw fetch err=%v len=%d", err, len(res.Offers))
	}
	o := res.Offers[0]
	if o.PriceAmount != 0.88 || o.UnitMetricUSD == nil || *o.UnitMetricUSD != 0.2 {
		t.Fatalf("unexpected vercel gw prices: out=%v in=%v", o.PriceAmount, o.UnitMetricUSD)
	}
	if o.Specs["cache_read_1m"] != 0.11 || o.Specs["is_open_weight"] != true || o.Specs["supports_vision"] != true {
		t.Fatalf("unexpected vercel gw specs: %+v", o.Specs)
	}
}

func TestOVHDomainStreamParser(t *testing.T) {
	body := `{
		"catalogId": 123,
		"locale": {"currencyCode": "EUR", "subsidiary": "IE"},
		"products": [{"name": "ignored-large-block"}],
		"plans": [
			{
				"planCode": "com",
				"invoiceName": ".com",
				"pricings": [
					{"mode": "create-default", "phase": 0, "interval": 12, "intervalUnit": "month", "price": 849000000},
					{"mode": "create-default", "phase": 1, "interval": 12, "intervalUnit": "month", "price": 1429000000},
					{"mode": "create-premium", "phase": 0, "interval": 12, "intervalUnit": "month", "price": 99999900000000},
					{"mode": "transfer-default", "phase": 0, "interval": 12, "intervalUnit": "month", "price": 849000000}
				]
			},
			{
				"planCode": "invalid plan",
				"pricings": [{"mode": "create-default", "phase": 0, "interval": 12, "intervalUnit": "month", "price": 500000000}]
			}
		],
		"addons": [{"planCode": "ignored-addon"}]
	}`
	offers, err := parseOVHDomainStream("ovh_domain", strings.NewReader(body))
	if err != nil || len(offers) != 1 {
		t.Fatalf("ovh domain parse err=%v len=%d", err, len(offers))
	}
	o := offers[0]
	if o.OfferKey != "ovh-tld:com" || o.Currency != "EUR" || o.PriceAmount != 8.49 || o.Specs["renewal_native"] != 14.29 {
		t.Fatalf("unexpected ovh domain offer: %+v", o)
	}
	if o.NormalizedMonthlyUSD != nil || o.UnitMetricUSD != nil {
		t.Fatalf("expected nil USD fields prior to FX reconciliation: %+v", o)
	}
}
