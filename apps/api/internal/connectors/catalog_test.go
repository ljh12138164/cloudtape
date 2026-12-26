package connectors

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"cloudtape/internal/config"
	"cloudtape/internal/model"
)

func TestLightsailBundles(t *testing.T) {
	const index = "https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonLightsail/current/region_index.json"
	const page = "/offers/v1.0/aws/AmazonLightsail/20260101000000/ap-southeast-1/index.json"
	pages := pageFixture{
		index: `{"regions":{"ap-southeast-1":{"regionCode":"ap-southeast-1","currentVersionUrl":"` + page + `"},"aws-other":{}}}`,
		lightsailHost + page: `{
			"offerCode":"AmazonLightsail","version":"20260101000000",
			"products":{
				"v6":{"productFamily":"Lightsail Instance","attributes":{"group":"Lightsail Instance","regionCode":"ap-southeast-1","location":"Asia Pacific (Singapore)","operation":"Bundle:0.5GB_IPv6","operatingSystem":"Windows","vcpu":"2","memory":"0.5GB","storage":"20GB","dataTransferQuota":"1TB"}},
				"research":{"productFamily":"Lightsail Instance","attributes":{"group":"Lightsail for Research Instance"}},
				"disk":{"productFamily":"Lightsail Storage"}
			},
			"terms":{"OnDemand":{"v6":{"rate":{"priceDimensions":{"usage":{"unit":"Hrs","beginRange":"0","endRange":"Inf","pricePerUnit":{"USD":"0.00672"}}}}}}}
		}`,
	}
	conn := LightsailConnector{Client: pages}
	src := config.SourceConfig{Slug: "lightsail", SourceURL: index, WebsiteURL: "https://aws.amazon.com/lightsail/pricing/"}
	result, err := conn.Fetch(context.Background(), src)
	if err != nil || len(result.Offers) != 1 {
		t.Fatalf("unexpected bundles: %v, %v", result, err)
	}
	o := result.Offers[0]
	if o.StockStatus != model.StockUnknown || o.Region != "sg" || o.Currency != "USD" || o.PriceAmount != 0.00672 ||
		o.Specs["ipv6_only"] != true || o.Specs["ram_gb"] != 0.5 || o.PriceBasis != "hour" || o.BillingCycle != "hourly" ||
		o.OfferKey != "Bundle:0.5GB_IPv6:Windows:ap-southeast-1" {
		t.Fatalf("unexpected hourly bundle: %+v", o)
	}
	pages[lightsailHost+page] = strings.Replace(pages[lightsailHost+page], "Hrs", "GB", 1)
	if result, err = conn.Fetch(context.Background(), src); err == nil || len(result.Offers) != 0 {
		t.Fatal("unexpected rate unit accepted")
	}
	pages[index] = strings.Replace(pages[index], page, "https://other.example/index.json", 1)
	if result, err = conn.Fetch(context.Background(), src); err == nil || result.HTTPStatus != 200 || len(result.Offers) != 0 {
		t.Fatal("untrusted regional catalog URL followed")
	}
}

func TestScalewayCatalogRatesAndPagination(t *testing.T) {
	const base = "https://api.scaleway.com/product-catalog/v2alpha1/public-catalog/products?page_size=1000"
	line := func(sku, product, category, unit string, nanos int) string {
		return fmt.Sprintf(`{"sku":%q,"status":"general_availability","product":%q,"product_category":%q,
			"locality":{"zone":"fr-par-1"},"price":{"retail_price":{"currency_code":"EUR","nanos":%d}},
			"unit_of_measure":{"size":1,"unit":%q},"properties":{"hardware":{"cpu":{"physical":{"sockets":2,"cores_per_socket":4},"virtual":{"count":1}},"ram":{"size":1073741824}}}}`,
			sku, product, category, nanos, unit)
	}
	metal := func(unit string, nanos int) string {
		return line("/baremetal/em-a/"+unit, "EM-A", "Elastic Metal", unit, nanos)
	}
	vm := line("/instance/server/dev/fr-par-1", "DEV", "Instance", "hour", 600000)
	gpu := strings.Replace(strings.Replace(vm, "server/dev", "server/gpu", 1), `"cpu":`, `"gpu":{},"cpu":`, 1)
	pages := pageFixture{
		base + "&page=1": `{"total_count":5,"products":[` + vm + "," + gpu + "," + metal("month", 500000000) + `]}`,
		base + "&page=2": `{"total_count":5,"products":[` + metal("hour", 1000000) + "," + metal("setup", 750000000) + `]}`,
	}
	conn := ScalewayConnector{Client: pages}
	src := config.SourceConfig{Slug: "scaleway", SourceURL: base, WebsiteURL: "https://www.scaleway.com/en/pricing/"}
	result, err := conn.Fetch(context.Background(), src)
	if err != nil || len(result.Offers) != 2 {
		t.Fatalf("unexpected plans: %v, %v", result, err)
	}
	v, m := result.Offers[0], result.Offers[1]
	if v.StockStatus != model.StockUnknown || v.PriceBasis != "hour" || v.PriceAmount != 0.0006 || v.Currency != "EUR" || v.Specs["vcpu"] != 1 ||
		m.StockStatus != model.StockUnknown || m.PriceBasis != "month" || m.PriceAmount != 0.5 || m.SetupFee != 0.75 ||
		m.Specs["hourly_eur"] != 0.001 || m.Specs["cpu_cores"] != 8 || m.SubCategory != "dedicated" {
		t.Fatalf("bad rates: %+v", result.Offers)
	}
	pages[base+"&page=2"] = pages[base+"&page=1"]
	if result, err = conn.Fetch(context.Background(), src); err == nil || len(result.Offers) > 0 {
		t.Fatal("accepted a repeated page")
	}
	delete(pages, base+"&page=2")
	if result, err = conn.Fetch(context.Background(), src); err == nil || result.HTTPStatus != 429 || len(result.Offers) > 0 {
		t.Fatal("published a partial catalog after rate limiting")
	}
	pages[base+"&page=1"] = `{"total_count":2,"products":[` + metal("hour", 1000000) + "," + metal("month", 500000000) + `]}`
	result, err = conn.Fetch(context.Background(), src)
	if err != nil || len(result.Offers) != 1 || result.Offers[0].Specs["setup_fee_unknown"] != true {
		t.Fatal("missing setup fee treated as free", err)
	}
}
