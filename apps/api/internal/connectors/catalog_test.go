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

func TestScalewayDediboxAndMacRates(t *testing.T) {
	const base = "https://api.scaleway.com/product-catalog/v2alpha1/public-catalog/products?page_size=1000"
	src := config.SourceConfig{Slug: "scaleway", SourceURL: base, WebsiteURL: "https://www.scaleway.com/en/pricing/"}
	line := func(sku, product, category, location, unit string, eur int, hardware string) string {
		return fmt.Sprintf(`{"sku":%q,"status":"general_availability","product":%q,"product_category":%q,
			"locality":{%s},"price":{"retail_price":{"currency_code":"EUR","units":%d}},
			"unit_of_measure":{"size":1,"unit":%q},"properties":{"hardware":{%s}}}`,
			sku, product, category, location, eur, unit, hardware)
	}
	const cpu = `"cpu":{"physical":{"sockets":1,"cores_per_socket":8}},"ram":{"size":17179869184}`
	dedibox := func(dc, unit string, eur int) string {
		return line("/dedibox/core/"+unit+"/fr-par/dc/"+dc, "Core", "Dedibox", `"datacenter":"`+dc+`"`, unit, eur, cpu)
	}
	mac := func(unit string, eur int) string {
		return line("/apple-silicon/m2/"+unit+"/run_par1", "Mac Mini M2", "Apple Silicon", `"zone":"fr-par-1"`, unit, eur,
			`"gpu":{"type":"Apple M2"},`+cpu)
	}
	extra := line("/apple-silicon/bandwidth", "Public Bandwidth", "Apple Silicon", `"zone":"fr-par-1"`, "month", 4, "")
	gpu := line("/dedibox/gpu-h100", "GPU-H100", "Dedibox", `"datacenter":"dc2"`, "month", 500, `"gpu":{},`+cpu)
	fetch := func(rows ...string) (*model.FetchResult, error) {
		pages := pageFixture{base + "&page=1": fmt.Sprintf(`{"total_count":%d,"products":[%s]}`, len(rows), strings.Join(rows, ","))}
		return (&ScalewayConnector{Client: pages}).Fetch(context.Background(), src)
	}
	res, err := fetch(dedibox("dc2", "setup", 60), dedibox("dc3", "month", 65), dedibox("dc2", "month", 55),
		mac("month", 115), mac("hour", 1), extra, gpu)
	if err != nil || len(res.Offers) != 3 {
		t.Fatalf("expected 3 servers: %v %v", res, err)
	}
	d2, d3, m := res.Offers[0], res.Offers[1], res.Offers[2]
	for _, o := range res.Offers {
		if o.SubCategory != "dedicated" || o.PriceBasis != "month" || o.Currency != "EUR" || o.StockStatus != model.StockUnknown || o.Specs["cpu_cores"] != 8 {
			t.Fatalf("unexpected dedicated server: %+v", o)
		}
	}
	if d2.Datacenter != "dc2" || d2.PriceAmount != 55 || d2.SetupFee != 60 || d2.Specs["hourly_eur"] != nil ||
		d3.Datacenter != "dc3" || d3.PriceAmount != 65 || d3.Specs["setup_fee_unknown"] != true || d2.Specs["plan_id"] != d3.Specs["plan_id"] ||
		m.Datacenter != "fr-par-1" || m.PriceAmount != 115 || m.Specs["hourly_eur"] != 1.0 {
		t.Fatalf("incorrect billing: %+v", res.Offers)
	}
	for _, partial := range []string{dedibox("dc2", "setup", 60), mac("hour", 1), mac("month", 115)} {
		if res, err := fetch(dedibox("dc3", "month", 65), partial); err == nil || len(res.Offers) != 0 {
			t.Fatal("published a partial server catalog")
		}
	}
}
