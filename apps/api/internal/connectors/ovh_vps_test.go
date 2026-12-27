package connectors

import (
	"context"
	"strings"
	"testing"

	"cloudtape/internal/config"
	"cloudtape/internal/model"
)

const ovhVPSCatalog = `{
 "locale":{"currencyCode":"EUR","subsidiary":"FR"},
 "plans":[{"planCode":"legacy","blobs":{"tags":["legacy"]}},
 {"planCode":"vps-2027-model2","invoiceName":"VPS-2 2027","product":"p","blobs":{"tags":["website:show"]},
 "pricings":[{"mode":"upfront12","intervalUnit":"month","interval":1,"commitment":12,"capacities":["renew"],"price":721000000},
 {"mode":"default","commitment":0,"capacities":["installation"],"price":250000000},
 {"mode":"default","commitment":0,"interval":1,"intervalUnit":"month","capacities":["renew"],"price":849000000}],
 "addonFamilies":[{"mandatory":true,"name":"os","addons":["option-windows","option-linux"]},
 {"mandatory":false,"name":"cpanel","addons":["extra"]},
 {"mandatory":true,"name":"automatedBackup","addons":["option-auto-backup-2027-7-model2","option-auto-backup-2027-1-model2"]},
 {"mandatory":true,"name":"storage","addons":["option-storage-local-2027-model2","option-storage-remote-2027"]}]}],
 "products":[{"name":"p","blobs":{"technical":{"cpu":{"cores":4},"memory":{"size":8},"storage":{"disks":[{"capacity":80,"interface":"NVMe"}]},"bandwidth":{"level":1000}}}}],
 "addons":[{"planCode":"option-linux","pricings":[{"mode":"default","commitment":0,"interval":1,"intervalUnit":"month","capacities":["renew"],"price":0}]},
 {"planCode":"option-auto-backup-2027-1-model2","pricings":[{"mode":"default","commitment":0,"interval":1,"intervalUnit":"month","capacities":["renew"],"price":50000000,
 "promotions":[{"type":"percentage","context":"standard","value":100,"discount":{"value":50000000},"total":{"value":0},"startDate":"2025-07-01T00:00:00+02:00","duration":null,"endDate":null}]}]},
 {"planCode":"option-storage-local-2027-model2","pricings":[{"mode":"default","commitment":0,"interval":1,"intervalUnit":"month","capacities":["renew"],"price":0}]},
 {"planCode":"option-storage-remote-2027","pricings":[{"mode":"default","commitment":0,"interval":1,"intervalUnit":"month","capacities":["renew"],"price":25000000}]}]}`

const ovhVPSStock = `{"models":[{"planCode":"vps-2027-model2","datacenters":[
 {"code":"eu-west-gra","remoteStorage":false,"status":"available","linuxStatus":"out-of-stock","windowsStatus":"available"},
 {"code":"eu-west-gra","remoteStorage":true,"linuxStatus":"available"},
 {"code":"ap-southeast-sgp","remoteStorage":false,"linuxStatus":"pending"}]}]}`

func fetchOVHFixture(catalog, stock string) (*model.FetchResult, error) {
	const endpoint = "https://api.eu.ovhcloud.com/1.0/vps/order/rule/datacenter/aggregated?ovhSubsidiary=FR&planCodes=vps-2027-model2"
	p := pageFixture{"catalog": catalog}
	if stock != "" {
		p[endpoint] = stock
	}
	return (&OVHVPSConnector{Client: p}).Fetch(context.Background(), config.SourceConfig{Slug: "ovh_vps", SourceURL: "catalog", WebsiteURL: "https://www.ovhcloud.com/fr/vps/"})
}

func TestOVHVPSMonthlyLinux(t *testing.T) {
	res, err := fetchOVHFixture(ovhVPSCatalog, ovhVPSStock)
	if err != nil || len(res.Offers) != 3 {
		t.Fatalf("catalog: %v, %v", res, err)
	}
	a, b, c := res.Offers[0], res.Offers[1], res.Offers[2]
	if a.PriceAmount != 8.49 || a.SetupFee != 2.5 || a.Currency != "EUR" || a.PriceBasis != "month" || a.StockStatus != model.StockOutOfStock ||
		b.PriceAmount != 8.74 || b.StockStatus != model.StockInStock || a.OfferKey == b.OfferKey || a.Slug == b.Slug || a.Title == b.Title ||
		c.Region != "sg" || c.StockStatus != model.StockUnknown || a.Region != "eu" || a.Specs["ram_gb"] != 8 || a.Specs["disk_gb"] != 80 || a.Specs["vcpu"] != 4 ||
		a.SourceURL != "https://www.ovhcloud.com/fr/vps/configurator/?planCode=vps-2027-model2" {
		t.Fatalf("invalid Linux offers %#v", res.Offers)
	}
	full, err := fetchOVHFixture(strings.Replace(ovhVPSCatalog, `"duration":null`, `"duration":1`, 1), ovhVPSStock)
	if err != nil || full.Offers[0].PriceAmount != 8.99 {
		t.Fatalf("temporary backup promotion changed recurring price: %v %v", full, err)
	}
}

func TestOVHVPSFailsClosed(t *testing.T) {
	for _, edit := range [][2]string{{"EUR", "USD"}, {"website:show", "internal"}, {"849000000", "null"}, {"option-linux", "other"}, {"automatedBackup", "unrecognized"}, {"vps-2027-model2", "vps-2&add=bad"}, {"option-storage-remote-2027", "missing"}, {"849000000", "0"}} {
		if r, e := fetchOVHFixture(strings.Replace(ovhVPSCatalog, edit[0], edit[1], 1), ovhVPSStock); e == nil || len(r.Offers) > 0 {
			t.Fatalf("accepted bad catalog %v", edit)
		}
	}
	for _, s := range []string{"", "<html>", `{"models":[]}`, strings.Replace(ovhVPSStock, "model2", "other", 1), strings.Replace(ovhVPSStock, "true", "false", 1), strings.Replace(ovhVPSStock, `"remoteStorage":true,`, "", 1)} {
		if r, e := fetchOVHFixture(ovhVPSCatalog, s); e == nil || len(r.Offers) > 0 {
			t.Fatalf("accepted partial availability: %s", s)
		}
	}
}
