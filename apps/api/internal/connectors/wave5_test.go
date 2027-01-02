package connectors

import (
	"context"
	"testing"

	"cloudtape/internal/config"
)

func TestAzureVMsConnectorFiltersLinuxOnDemand(t *testing.T) {
	url := azureRetailFilterURL("https://prices.azure.com/api/retail/prices")
	pages := pageFixture{
		url: `{
			"Items": [
				{"armSkuName":"Standard_B2s","armRegionName":"eastus","location":"US East","productName":"Virtual Machines BS Series","skuName":"B2s","meterName":"B2s","currencyCode":"USD","retailPrice":0.0416,"unitOfMeasure":"1 Hour","isPrimaryMeterRegion":true},
				{"armSkuName":"Standard_B2s","armRegionName":"eastus","location":"US East","productName":"Virtual Machines BS Series Windows","skuName":"B2s","meterName":"B2s","currencyCode":"USD","retailPrice":0.078,"unitOfMeasure":"1 Hour","isPrimaryMeterRegion":true},
				{"armSkuName":"Standard_B2s","armRegionName":"eastus","location":"US East","productName":"Virtual Machines BS Series","skuName":"B2s Spot","meterName":"B2s Spot","currencyCode":"USD","retailPrice":0.012,"unitOfMeasure":"1 Hour","isPrimaryMeterRegion":true}
			]
		}`,
	}
	conn := &AzureVMsConnector{Client: pages}
	src := config.SourceConfig{Slug: "azure_vms", SourceURL: "https://prices.azure.com/api/retail/prices"}
	res, err := conn.Fetch(context.Background(), src)
	if err != nil || len(res.Offers) != 1 {
		t.Fatalf("expected 1 Linux on-demand offer, got %+v err=%v", res, err)
	}
	o := res.Offers[0]
	if o.Region != "us-east" || o.Specs["vcpu"] != 2 || o.Specs["ram_gb"] != 4.0 {
		t.Fatalf("unexpected azure offer: %+v", o)
	}
}

func TestCloudflareWorkersConnector(t *testing.T) {
	pages := pageFixture{
		"https://developers.cloudflare.com/workers/platform/pricing/index.md": "The Workers Paid plan costs $5 USD per month.\n+$0.30 per additional million",
		"https://developers.cloudflare.com/kv/platform/pricing/index.md":      "Stored data: $0.50 / GB-month",
	}
	conn := &CloudflareWorkersConnector{Client: pages}
	src := config.SourceConfig{Slug: "cloudflare_workers", SourceURL: "https://developers.cloudflare.com/workers/platform/pricing/index.md"}
	res, err := conn.Fetch(context.Background(), src)
	if err != nil || len(res.Offers) != 3 {
		t.Fatalf("expected 3 offers, got %+v err=%v", res, err)
	}
}
