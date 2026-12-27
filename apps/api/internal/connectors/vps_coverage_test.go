package connectors

import (
	"context"
	"strings"
	"testing"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

type pageFixture map[string]string

func (p pageFixture) Get(_ context.Context, url, _ string, _ map[string]string) (*httpfetch.Response, error) {
	body, ok := p[url]
	if !ok {
		return &httpfetch.Response{StatusCode: 429}, nil
	}
	return &httpfetch.Response{StatusCode: 200, Body: []byte(body)}, nil
}

func TestLinodeAllRegions(t *testing.T) {
	const base = "https://api.linode.com/v4/"
	pages := pageFixture{
		base + "linode/types?page_size=500":                `{"pages":1,"results":2,"data":[{"id":"basic","price":{"monthly":5},"region_prices":[{"id":"br-gru","hourly":0.01,"monthly":7}]},{"id":"gpu","class":"gpu"}]}`,
		base + "regions?page_size=500":                     `{"pages":1,"results":2,"data":[{"id":"br-gru","site_type":"core","capabilities":["Linodes"]},{"id":"jp-osa","site_type":"core","capabilities":["Linodes"]}]}`,
		base + "regions/availability?page_size=500&page=1": `{"page":1,"pages":2,"results":2,"data":[{"region":"br-gru","plan":"basic","available":true}]}`,
		base + "regions/availability?page_size=500&page=2": `{"page":2,"pages":2,"results":2,"data":[{"region":"jp-osa","plan":"basic","available":false}]}`,
	}
	c := LinodeConnector{Client: pages}
	res, err := c.Fetch(context.Background(), config.SourceConfig{Slug: "linode"})
	if err != nil || len(res.Offers) != 2 {
		t.Fatalf("expected 2 Linode offers: %v, %v", res, err)
	}
	if a, b := res.Offers[0], res.Offers[1]; a.OfferKey != "basic:br-gru" || a.PriceAmount != 7 || a.StockStatus != model.StockInStock || b.Region != "jp" || b.PriceAmount != 5 || b.StockStatus != model.StockOutOfStock {
		t.Fatalf("wrong stock or price: %+v", res.Offers)
	}
	pages[base+"regions/availability?page_size=500&page=2"] = pages[base+"regions/availability?page_size=500&page=1"]
	if res, err = c.Fetch(context.Background(), config.SourceConfig{Slug: "linode"}); err == nil || len(res.Offers) != 0 {
		t.Fatal("duplicate page yielded a partial snapshot")
	}
}

func TestVultrLocationsAndBareMetal(t *testing.T) {
	const base = "https://api.vultr.com/v2/"
	pages := pageFixture{
		base + "plans?per_page=500":       `{"meta":{"total":2},"plans":[{"id":"vc2-p","monthly_cost":5,"hourly_cost":0.01,"type":"vc2","locations":["sao","hidden"],"location_cost":{"sao":{"monthly_cost":8,"hourly_cost":0.02}},"gpu_brand":"none","deploy_ondemand":true},{"id":"vcg-g","monthly_cost":100,"locations":["sao"],"gpu_brand":"Nvidia","deploy_ondemand":true}]}`,
		base + "regions?per_page=500":     `{"meta":{"total":1},"regions":[{"id":"sao"}]}`,
		base + "plans-metal?per_page=500": `{"meta":{"total":1},"plans_metal":[{"id":"vbm-x","type":"NVMe","cpu_cores":8,"monthly_cost":120,"locations":["sao"],"gpu_brand":"none","deploy_ondemand":true}]}`,
		base + "regions/sao/availability": `{"available_plans":["vbm-x"]}`,
	}
	c := VultrConnector{Client: pages}
	res, err := c.Fetch(context.Background(), config.SourceConfig{Slug: "vultr"})
	if err != nil || len(res.Offers) != 2 {
		t.Fatalf("expected 2 Vultr offers: %v, %v", res, err)
	}
	if a, b := res.Offers[0], res.Offers[1]; a.OfferKey != "vc2-p:sao" || a.PriceAmount != 8 || a.Specs["hourly_usd"] != 0.02 || a.StockStatus != model.StockOutOfStock || b.SubCategory != "dedicated" || b.Specs["cpu_cores"] != 8 || b.StockStatus != model.StockInStock {
		t.Fatalf("wrong stock or price: %+v", res.Offers)
	}
	delete(pages, base+"regions/sao/availability")
	if res, err = c.Fetch(context.Background(), config.SourceConfig{Slug: "vultr"}); err == nil || len(res.Offers) != 0 || res.HTTPStatus != 429 {
		t.Fatal("rate limit yielded a partial snapshot")
	}
}

func TestOVHPagedConfigDeduplication(t *testing.T) {
	const start = "https://api.eu.ovhcloud.com/1.0/order/catalog/formatted/eco?ovhSubsidiary=FR&count=1&availability=all"
	const first = `{"total":2,"count":1,"servers":[{"name":"SYS","planCode":"base","ram":{"planCode":"r"},"storage":{"planCode":"s","name":"2 x 1,92 To SSD NVMe"},"vrackAddon":{"planCode":"fast"},"price":{"monthly":4999000000},"availabilityByDatacenter":{"fra":"available"}}]}`
	const second = `{"total":2,"count":1,"servers":[{"name":"SYS","planCode":"base","ram":{"planCode":"r"},"storage":{"planCode":"s","name":"2 x 1,92 To SSD NVMe"},"vrackAddon":{"planCode":"slow"},"price":{"monthly":3999000000},"availabilityByDatacenter":{"fra":"available","sgp":"unavailable"}}]}`
	pages := pageFixture{start: first, start + "&offset=1": second}
	c := OVHEcoConnector{Client: pages}
	src := config.SourceConfig{Slug: "ovh_eco", SourceURL: start}
	res, err := c.Fetch(context.Background(), src)
	if err != nil || len(res.Offers) != 2 {
		t.Fatalf("expected 2 offers: %v, %v", res, err)
	}
	if a := res.Offers[0]; a.OfferKey != "fr:base:r:s:fra" || a.PriceAmount != 39.99 || a.Specs["disk_gb"] != 3840 || a.Specs["legacy_slug"] != "sys-fra-r" || a.Slug != "fra-base-r-s" || a.Currency != "EUR" || a.StockStatus != model.StockInStock {
		t.Fatalf("wrong offer: %+v", a)
	}
	// Asking for all configurations adds cheaper sold-out options on later pages.
	pages[start+"&offset=1"] = strings.Replace(second, `"fra":"available"`, `"fra":"unavailable"`, 1)
	res, err = c.Fetch(context.Background(), src)
	if err != nil || len(res.Offers) != 2 || res.Offers[0].StockStatus != model.StockInStock ||
		res.Offers[0].PriceAmount != 49.99 || res.Offers[1].StockStatus != model.StockOutOfStock {
		t.Fatalf("sold-out variant changed an orderable rate: %+v %v", res, err)
	}
	pages[start+"&offset=1"] = first
	if res, err = c.Fetch(context.Background(), src); err == nil || len(res.Offers) > 0 {
		t.Fatal("repeated OVH page yielded a partial snapshot")
	}
}
