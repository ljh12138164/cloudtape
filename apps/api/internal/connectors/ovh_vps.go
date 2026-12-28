package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/model"
)

type OVHVPSConnector struct{ Client vpsClient }

type ovhVPSRate struct {
	Mode, IntervalUnit string
	Capacities         []string
	Commitment         *int
	Interval           int
	Price              *int64
	Promotions         []struct {
		Context, Type                                string
		Value                                        int
		Discount, Total                              struct{ Value *int64 }
		StartDate, EndDate                           *time.Time
		Duration                                     *int
		IsForTestingPurpose, IsGlobalQuantityLimited bool
	}
}

type ovhVPSPlan struct {
	PlanCode, InvoiceName, Product string
	Blobs                          struct {
		Tags       []string
		Commercial struct {
			Features []struct{ Name, Value string }
		}
	}
	AddonFamilies []struct {
		Name      string
		Mandatory bool
		Addons    []string
	}
	Pricings []ovhVPSRate
}

type ovhVPSSpec struct {
	CPU     struct{ Cores int }
	Memory  struct{ Size int }
	Storage struct {
		Disks []struct {
			Capacity  int
			Interface string
		}
	}
	Bandwidth struct{ Level int }
}

type ovhVPSLocation struct {
	Code, LinuxStatus string
	RemoteStorage     *bool
}

var ovhVPSCode = regexp.MustCompile(`^vps-[A-Za-z0-9._-]{1,72}$`)
var ovhBackup = regexp.MustCompile(`^option-auto-backup-[0-9]+-1-`)

// Keep the catalog's integer units until all mandatory charges are included.
// The headline website price can require 12 months paid up front.
func (p ovhVPSPlan) fees(now time.Time) (monthly, setup int64, err error) {
	found := false
	for _, v := range p.Pricings {
		if v.Mode != "default" || v.Commitment == nil || *v.Commitment != 0 {
			continue
		}
		switch {
		case slices.Contains(v.Capacities, "installation"):
			if v.Price == nil || *v.Price < 0 {
				return 0, 0, fmt.Errorf("invalid setup charge for %s", p.PlanCode)
			}
			setup += *v.Price
		case v.Interval == 1 && v.IntervalUnit == "month" && slices.Contains(v.Capacities, "renew"):
			if found || v.Price == nil || *v.Price < 0 {
				return 0, 0, fmt.Errorf("invalid monthly price for %s", p.PlanCode)
			}
			monthly, found = *v.Price, true
			// OVH includes the standard backup. Only accept a current, permanent
			// full rebate on this option, never a temporary or limited discount.
			if ovhBackup.MatchString(p.PlanCode) {
				for _, a := range v.Promotions {
					if a.Context == "standard" && a.Type == "percentage" && a.Value == 100 &&
						a.Duration == nil && a.EndDate == nil && (a.StartDate == nil || !a.StartDate.After(now)) &&
						!a.IsForTestingPurpose && !a.IsGlobalQuantityLimited && a.Total.Value != nil && *a.Total.Value == 0 &&
						a.Discount.Value != nil && *a.Discount.Value == monthly {
						monthly = 0
					}
				}
			}
		}
	}
	if !found {
		return 0, 0, fmt.Errorf("missing monthly price for %s", p.PlanCode)
	}
	return monthly, setup, nil
}

func (p ovhVPSPlan) linuxPrice(remote bool, addons map[string]ovhVPSPlan, now time.Time) (float64, float64, error) {
	monthly, setup, err := p.fees(now)
	if err != nil || monthly <= 0 {
		return 0, 0, fmt.Errorf("invalid monthly base price for %s", p.PlanCode)
	}
	storage := "option-storage-local-"
	if remote {
		storage = "option-storage-remote-"
	}
	selected := map[string]bool{}
	for _, family := range p.AddonFamilies {
		if !family.Mandatory {
			continue
		}
		var code string
		for _, item := range family.Addons {
			if (family.Name == "os" && item == "option-linux") ||
				(family.Name == "automatedBackup" && ovhBackup.MatchString(item)) ||
				(family.Name == "storage" && strings.HasPrefix(item, storage)) {
				if code != "" {
					return 0, 0, fmt.Errorf("ambiguous %s for %s", family.Name, p.PlanCode)
				}
				code = item
			}
		}
		option, ok := addons[code]
		if !ok || code == "" || selected[family.Name] {
			return 0, 0, fmt.Errorf("unresolved %s for %s", family.Name, p.PlanCode)
		}
		selected[family.Name] = true
		m, s, err := option.fees(now)
		if err != nil {
			return 0, 0, err
		}
		monthly += m
		setup += s
	}
	if !selected["os"] || !selected["storage"] || !selected["automatedBackup"] {
		return 0, 0, fmt.Errorf("incomplete mandatory options for %s", p.PlanCode)
	}
	return float64(monthly) / 1e8, float64(setup) / 1e8, nil
}

func (c *OVHVPSConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("ovh vps catalog HTTP %d", resp.StatusCode)
	}
	var catalog struct {
		Locale        struct{ CurrencyCode, Subsidiary string }
		Plans, Addons []ovhVPSPlan
		Products      []struct {
			Name  string
			Blobs struct{ Technical ovhVPSSpec }
		}
	}
	if err := json.Unmarshal(resp.Body, &catalog); err != nil {
		return res, fmt.Errorf("parse ovh vps: %w", err)
	}
	if catalog.Locale.CurrencyCode != "EUR" || catalog.Locale.Subsidiary != "FR" {
		return res, fmt.Errorf("unexpected ovh vps locale")
	}
	specs := make(map[string]ovhVPSSpec)
	for _, q := range catalog.Products {
		specs[q.Name] = q.Blobs.Technical
	}
	addons := make(map[string]ovhVPSPlan)
	for _, q := range catalog.Addons {
		addons[q.PlanCode] = q
	}
	plans := make(map[string]ovhVPSPlan)
	var codes []string
	for _, q := range catalog.Plans {
		if !slices.Contains(q.Blobs.Tags, "website:show") {
			continue
		}
		if !ovhVPSCode.MatchString(q.PlanCode) || q.InvoiceName == "" || plans[q.PlanCode].PlanCode != "" {
			return res, fmt.Errorf("invalid ovh vps plan")
		}
		plans[q.PlanCode] = q
		codes = append(codes, q.PlanCode)
	}
	if len(codes) == 0 || len(codes) > 50 {
		return res, fmt.Errorf("unexpected ovh vps plan count %d", len(codes))
	}
	slices.Sort(codes)
	var stock struct {
		Models []struct {
			PlanCode    string
			Datacenters []ovhVPSLocation
		}
	}
	endpoint := "https://api.eu.ovhcloud.com/1.0/vps/order/rule/datacenter/aggregated?ovhSubsidiary=FR&planCodes=" + strings.Join(codes, ",")
	if err := readVPSPage(ctx, c.Client, src, res, endpoint, &stock); err != nil {
		return res, err
	}
	var offers []model.RawOffer
	seen := make(map[string]bool)
	now := time.Now()
	for _, m := range stock.Models {
		plan, ok := plans[m.PlanCode]
		if !ok || len(m.Datacenters) == 0 {
			return res, fmt.Errorf("missing or duplicate ovh vps inventory for %s", m.PlanCode)
		}
		delete(plans, m.PlanCode)
		spec := specs[plan.Product]
		if spec.CPU.Cores <= 0 || spec.Memory.Size <= 0 || len(spec.Storage.Disks) != 1 || spec.Storage.Disks[0].Capacity <= 0 {
			return res, fmt.Errorf("incomplete ovh vps specs for %s", m.PlanCode)
		}
		for _, dc := range m.Datacenters {
			if dc.Code == "" || dc.RemoteStorage == nil || dc.LinuxStatus == "" {
				return res, fmt.Errorf("missing ovh vps location data for %s", m.PlanCode)
			}
			price, setup, err := plan.linuxPrice(*dc.RemoteStorage, addons, now)
			if err != nil {
				return res, err
			}
			disk := spec.Storage.Disks[0]
			storage, label := "local", disk.Interface
			if *dc.RemoteStorage {
				storage, label = "remote", "Remote Storage"
			}
			key := m.PlanCode + ":" + dc.Code + ":" + storage
			if seen[key] {
				return res, fmt.Errorf("duplicate ovh vps location %s", key)
			}
			seen[key] = true
			status := model.StockUnknown
			switch dc.LinuxStatus {
			case "available":
				status = model.StockInStock
			case "out-of-stock":
				status = model.StockOutOfStock
			}
			meta := map[string]any{
				"plan_code": m.PlanCode, "vcpu": spec.CPU.Cores, "ram_gb": spec.Memory.Size,
				"disk_gb": disk.Capacity, "disk_summary": fmt.Sprintf("%d GB %s", disk.Capacity, label),
				"has_nvme": label == "NVMe", "storage_type": storage, "bandwidth_mbps": spec.Bandwidth.Level,
				"os": "Linux", "subsidiary": "FR", "raw_avail": dc.LinuxStatus,
			}
			var features []string
			for _, f := range plan.Blobs.Commercial.Features {
				if f.Name == "IPv4 Address" {
					meta["has_ipv4"] = f.Value == "1"
				}
				name := strings.TrimSpace(f.Name)
				val := strings.TrimSpace(f.Value)
				if name != "" && val != "" && len(features) < 8 {
					features = append(features, name+": "+val)
				}
			}
			if len(features) > 0 {
				meta["features"] = features
			}
			offers = append(offers, model.RawOffer{
				ProviderSlug: src.Slug, Category: model.CategoryVPS, SubCategory: "kvm",
				OfferKey: key, Slug: slugify(key), Title: "OVHcloud " + plan.InvoiceName + " · " + label,
				Region: normalizeRegion(dc.Code), Datacenter: dc.Code, Currency: "EUR",
				PriceAmount: price, SetupFee: setup, PriceBasis: "month", BillingCycle: "monthly",
				UnitMetricLabel: "$/GB RAM", StockStatus: status, Specs: meta,
				SourceURL: src.WebsiteURL + "configurator/?planCode=" + m.PlanCode,
			})
		}
	}
	if len(plans) != 0 {
		return res, fmt.Errorf("missing stock for %d ovh vps plans", len(plans))
	}
	res.Offers = offers
	return res, nil
}
