package connectors

import (
	"context"
	"fmt"
	"maps"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/model"
)

// The AWS price list publishes rates, not deployable capacity.
type LightsailConnector struct{ Client vpsClient }

const lightsailHost = "https://pricing.us-east-1.amazonaws.com"

var lightsailPath = regexp.MustCompile(`^/offers/v1\.0/aws/AmazonLightsail/([0-9]{14})/([a-z0-9-]+)/index\.json$`)

type lightsailCatalog struct {
	OfferCode, Version string
	Products           map[string]struct {
		ProductFamily string
		Attributes    struct {
			Group, RegionCode, Operation, OperatingSystem      string
			Location, VCPU, Memory, Storage, DataTransferQuota string
		}
	}
	Terms struct {
		OnDemand map[string]map[string]struct {
			PriceDimensions map[string]struct {
				Unit, BeginRange, EndRange string
				PricePerUnit               struct{ USD string }
			}
		}
	}
}

func (c *LightsailConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	res := &model.FetchResult{}
	var index struct {
		Regions map[string]struct{ RegionCode, CurrentVersionURL string }
	}
	if err := readVPSPage(ctx, c.Client, src, res, src.SourceURL, &index); err != nil {
		return res, err
	}

	var offers []model.RawOffer
	for _, region := range slices.Sorted(maps.Keys(index.Regions)) {
		if region == "aws-other" {
			continue
		}
		link := index.Regions[region]
		parts := lightsailPath.FindStringSubmatch(link.CurrentVersionURL)
		if parts == nil || parts[2] != region || link.RegionCode != region {
			return res, fmt.Errorf("invalid Lightsail price path for %s", region)
		}
		var catalog lightsailCatalog
		if err := readVPSPage(ctx, c.Client, src, res, lightsailHost+link.CurrentVersionURL, &catalog); err != nil {
			return res, err
		}
		if catalog.OfferCode != "AmazonLightsail" || catalog.Version != parts[1] {
			return res, fmt.Errorf("wrong Lightsail catalog for %s", region)
		}
		plans, err := catalog.plans(src, region)
		if err != nil {
			return res, err
		}
		offers = append(offers, plans...)
	}
	if len(offers) == 0 {
		return res, fmt.Errorf("no Lightsail regions")
	}
	res.Offers = offers
	return res, nil
}

func (c *lightsailCatalog) plans(src config.SourceConfig, region string) ([]model.RawOffer, error) {
	var offers []model.RawOffer
	seen := make(map[string]bool)
	for _, sku := range slices.Sorted(maps.Keys(c.Products)) {
		product := c.Products[sku]
		a := product.Attributes
		if product.ProductFamily != "Lightsail Instance" || a.Group != "Lightsail Instance" {
			continue // excludes Lightsail for Research, stopped instances and add-ons
		}
		terms := c.Terms.OnDemand[sku]
		var price float64
		for _, term := range terms {
			for _, d := range term.PriceDimensions {
				if len(terms) != 1 || len(term.PriceDimensions) != 1 || d.Unit != "Hrs" || d.BeginRange != "0" || d.EndRange != "Inf" {
					return nil, fmt.Errorf("unexpected Lightsail rate for %s", sku)
				}
				price, _ = strconv.ParseFloat(d.PricePerUnit.USD, 64)
			}
		}
		cores, _ := strconv.Atoi(a.VCPU)
		ram := extractFirstFloat(a.Memory)
		disk := parseTotalDiskGB(a.Storage)
		plan := a.Operation + ":" + a.OperatingSystem
		if a.RegionCode != region || a.Operation == "" || a.OperatingSystem == "" || seen[plan] ||
			price <= 0 || math.IsNaN(price) || math.IsInf(price, 0) || cores < 1 || ram <= 0 || !strings.HasSuffix(a.Memory, "GB") || disk <= 0 {
			return nil, fmt.Errorf("incomplete or duplicate Lightsail bundle %s", sku)
		}
		seen[plan] = true
		ipv6 := strings.HasSuffix(a.Operation, "_IPv6")
		tags := []string{"vps", "catalog", strings.ToLower(a.OperatingSystem)}
		if ipv6 {
			tags = append(tags, "ipv6-only")
		}
		area := normalizeRegion(region)
		if strings.HasPrefix(region, "ap-") {
			area = normalizeRegion(a.Location)
		}
		offers = append(offers, model.RawOffer{
			ProviderSlug: src.Slug, Category: model.CategoryVPS, SubCategory: "instance",
			OfferKey: plan + ":" + region, Slug: slugify(plan + "-" + region),
			Title:  "Lightsail " + a.OperatingSystem + " " + strings.ReplaceAll(a.Operation, "_", " "),
			Region: area, Datacenter: region, Currency: "USD", PriceAmount: price,
			PriceBasis: "hour", BillingCycle: "hourly", UnitMetricLabel: "$/GB RAM",
			StockStatus: model.StockUnknown, SourceURL: src.WebsiteURL, Tags: tags,
			Specs: map[string]any{
				"plan_id": plan, "vcpu": cores, "ram_gb": ram, "disk_gb": disk,
				"bandwidth_gb": parseTotalDiskGB(a.DataTransferQuota),
				"ipv6_only":    ipv6, "has_ipv4": !ipv6, "hourly_usd": price,
			},
		})
	}
	if len(offers) == 0 {
		return nil, fmt.Errorf("no Lightsail bundles for %s", region)
	}
	return offers, nil
}
