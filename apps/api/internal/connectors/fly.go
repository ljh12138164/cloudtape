package connectors

import (
	"context"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// FlyIOConnector parses Fly.io's official Markdown pricing table for Fly Machines.
type FlyIOConnector struct{ Client vpsClient }

var (
	flyMachineRowRe = regexp.MustCompile("(?i)Started Machine,\\s*`([^`]+)`\\s*with\\s*(\\d+(?:\\.\\d+)?)\\s*(MB|GB)\\s*RAM[^|]*\\|\\s*\\\\?\\$(\\d+(?:\\.\\d+)?)/month")
	flyVCPURe       = regexp.MustCompile(`(\d+)x`)
)

func (c *FlyIOConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	endpoint := strings.TrimSpace(src.SourceURL)
	if endpoint == "" {
		endpoint = "https://fly.io/docs/about/pricing.md"
	}
	resp, err := c.Client.Get(ctx, endpoint, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{
		HTTPStatus:    resp.StatusCode,
		SourceVersion: resp.LastModified,
		RawSnippet:    httpfetch.Snippet(resp.Body, 400),
	}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("fly.io pricing HTTP %d", resp.StatusCode)
	}

	offers, err := parseFlyPricingMD(src.Slug, string(resp.Body))
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseFlyPricingMD(providerSlug, text string) ([]model.RawOffer, error) {
	matches := flyMachineRowRe.FindAllStringSubmatch(text, -1)
	offers := make([]model.RawOffer, 0, len(matches))
	seen := make(map[string]bool)

	for _, m := range matches {
		preset := strings.TrimSpace(m[1])
		ramNum := parseFloatAny(m[2])
		ramUnit := strings.ToUpper(strings.TrimSpace(m[3]))
		monthly := parseFloatAny(m[4])
		if preset == "" || ramNum <= 0 || monthly <= 0 {
			continue
		}

		ramGB := ramNum
		if ramUnit == "MB" {
			ramGB = math.Round((ramNum/1024.0)*1000) / 1000
		}
		vcpu := 1
		if vm := flyVCPURe.FindStringSubmatch(preset); len(vm) > 1 {
			if n, err := strconv.Atoi(vm[1]); err == nil && n > 0 {
				vcpu = n
			}
		}

		cpuType := "Shared CPU"
		if strings.Contains(strings.ToLower(preset), "performance") {
			cpuType = "Performance Dedicated CPU"
		}
		ramLabel := fmt.Sprintf("%g%s", ramNum, ramUnit)
		offerKey := "fly:" + slugify(preset+"-"+ramLabel)
		if seen[offerKey] {
			continue
		}
		seen[offerKey] = true

		var unitUSD *float64
		if ramGB >= 0.25 {
			u := math.Round((monthly/ramGB)*1000) / 1000
			unitUSD = &u
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         providerSlug,
			Category:             model.CategoryVPS,
			SubCategory:          "cloud-vm",
			OfferKey:             offerKey,
			Slug:                 slugify("fly-" + preset + "-" + ramLabel),
			Title:                fmt.Sprintf("Fly.io %s (%d vCPU / %s RAM)", preset, vcpu, ramLabel),
			Region:               "us-east",
			Datacenter:           "US East (iad baseline) · 35+ Edge Regions",
			Currency:             "USD",
			PriceAmount:          monthly,
			PriceBasis:           "month",
			BillingCycle:         "monthly",
			NormalizedMonthlyUSD: ptrFloat(monthly),
			UnitMetricUSD:        unitUSD,
			UnitMetricLabel:      "$/GB RAM",
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            "https://fly.io/docs/about/pricing/",
			Specs: map[string]any{
				"vcpu":       vcpu,
				"ram_gb":     ramGB,
				"cpu_type":   cpuType,
				"preset":     preset,
				"free_tier":  "$5/mo Free plan credit",
				"egress_fee": "$0.02/GB NA/EU · $0.04/GB APAC",
			},
			Tags: []string{"fly-io", "cloud-vm", "edge", slugify(cpuType)},
		})
	}
	if len(offers) < 4 {
		return nil, fmt.Errorf("fly.io pricing markdown yielded only %d machine offers (expected >=4)", len(offers))
	}
	return offers, nil
}
