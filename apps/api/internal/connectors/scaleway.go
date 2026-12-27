package connectors

import (
	"context"
	"fmt"
	"maps"
	"math"
	"slices"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/model"
)

type ScalewayConnector struct{ Client vpsClient }

type scalewayProduct struct {
	SKU, Product, Status string
	Category             string `json:"product_category"`
	Locality             struct{ Zone, Datacenter string }
	Unit                 struct {
		Unit string
		Size int
	} `json:"unit_of_measure"`
	Price struct {
		Retail struct {
			Currency     string `json:"currency_code"`
			Units, Nanos int64
		} `json:"retail_price"`
	}
	Properties struct {
		Hardware struct {
			GPU *struct{}
			CPU struct {
				Type     string
				Virtual  struct{ Count int }
				Physical struct {
					Sockets        int
					CoresPerSocket int `json:"cores_per_socket"`
				}
			}
			RAM     struct{ Size int64 }
			Storage struct {
				Total       int64
				Description string
			}
			Network struct {
				Public int64 `json:"public_bandwidth"`
			}
		}
	}
}

type scalewayPlan struct {
	offer              model.RawOffer
	monthlyOnly        bool
	hour, month, setup float64
}

// A single server can have separate hourly, monthly and setup SKUs.
func (p *scalewayProduct) addTo(plans map[string]*scalewayPlan) error {
	hw := p.Properties.Hardware
	// Mac minis include an integrated GPU. Ignore bandwidth and network add-ons.
	mac := p.Category == "Apple Silicon" && strings.HasPrefix(p.SKU, "/apple-silicon/") && strings.HasPrefix(p.Product, "Mac Mini ")
	if p.Status != "general_availability" || (hw.GPU != nil && !mac) {
		return nil
	}
	dedibox := p.Category == "Dedibox" && strings.HasPrefix(p.SKU, "/dedibox/")
	metal := p.Category == "Elastic Metal" && strings.HasPrefix(p.SKU, "/baremetal/em-")
	vm := p.Category == "Instance" && strings.HasPrefix(p.SKU, "/instance/server/") && p.Unit.Unit == "hour"
	if !vm && !metal && !dedibox && !mac {
		return nil
	}
	r := p.Price.Retail
	price := float64(r.Units) + float64(r.Nanos)/1e9
	zone, name := p.Locality.Zone, p.Product
	if dedibox {
		zone, name = p.Locality.Datacenter, "Dedibox "+p.Product
	}
	cores := hw.CPU.Physical.Sockets * hw.CPU.Physical.CoresPerSocket
	if r.Currency != "EUR" || price <= 0 || p.Unit.Size != 1 || zone == "" || p.Product == "" ||
		hw.RAM.Size <= 0 || (vm && hw.CPU.Virtual.Count <= 0) || (!vm && cores <= 0) {
		return fmt.Errorf("incomplete Scaleway product %s", p.SKU)
	}
	key := name + ":" + zone
	plan := plans[key]
	if plan == nil {
		specs := map[string]any{
			"plan_id": name, "ram_gb": float64(hw.RAM.Size) / (1 << 30),
			"cpu": hw.CPU.Type, "disk_summary": hw.Storage.Description,
			"bandwidth_mbps": hw.Network.Public / 1e6,
			"has_nvme":       strings.Contains(strings.ToLower(hw.Storage.Description), "nvme"),
		}
		if hw.Storage.Total > 0 {
			specs["disk_gb"] = math.Round(float64(hw.Storage.Total) / 1e9)
		}
		kind := "instance"
		tags := []string{"vps", "catalog"}
		if !vm {
			kind = "dedicated"
			tags = []string{"dedicated", "bare-metal", "catalog"}
			specs["cpu_cores"] = cores
		} else {
			specs["vcpu"] = hw.CPU.Virtual.Count
		}
		plan = &scalewayPlan{monthlyOnly: dedibox, offer: model.RawOffer{
			Category: model.CategoryVPS, SubCategory: kind, OfferKey: key,
			Slug: slugify(key), Title: "Scaleway " + name, Region: "eu", Datacenter: zone,
			Currency: "EUR", UnitMetricLabel: "$/GB RAM", StockStatus: model.StockUnknown,
			Specs: specs, Tags: tags,
		}}
		plans[key] = plan
	}
	var rate *float64
	switch p.Unit.Unit {
	case "hour":
		rate = &plan.hour
	case "month":
		rate = &plan.month
	case "setup":
		rate = &plan.setup
	default:
		return fmt.Errorf("unsupported Scaleway unit for %s", p.SKU)
	}
	if *rate != 0 {
		return fmt.Errorf("duplicate Scaleway rate for %s", key)
	}
	*rate = price
	return nil
}

func (c *ScalewayConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	res := &model.FetchResult{}
	plans := make(map[string]*scalewayPlan)
	seen := make(map[string]bool)
	total := 0
	for page := 1; ; page++ {
		var data struct {
			Total    int `json:"total_count"`
			Products []scalewayProduct
		}
		endpoint := fmt.Sprintf("%s&page=%d", src.SourceURL, page)
		if err := readVPSPage(ctx, c.Client, src, res, endpoint, &data); err != nil {
			return res, err
		}
		if page == 1 {
			total = data.Total
		}
		if data.Total != total || len(data.Products) == 0 || len(seen)+len(data.Products) > total {
			return res, fmt.Errorf("inconsistent Scaleway page %d", page)
		}
		for i := range data.Products {
			p := &data.Products[i]
			if p.SKU == "" || seen[p.SKU] {
				return res, fmt.Errorf("missing or repeated Scaleway SKU on page %d", page)
			}
			seen[p.SKU] = true
			if err := p.addTo(plans); err != nil {
				return res, err
			}
		}
		if len(seen) == total {
			break
		}
	}

	offers := make([]model.RawOffer, 0, len(plans))
	for _, key := range slices.Sorted(maps.Keys(plans)) {
		plan := plans[key]
		o := plan.offer
		if (!plan.monthlyOnly && plan.hour <= 0) || (o.SubCategory == "dedicated" && plan.month <= 0) {
			return res, fmt.Errorf("incomplete Scaleway billing for %s", key)
		}
		o.ProviderSlug, o.SourceURL = src.Slug, src.WebsiteURL
		if plan.hour > 0 {
			o.PriceBasis, o.BillingCycle, o.PriceAmount = "hour", "hourly", plan.hour
			o.Specs["hourly_eur"] = plan.hour
		}
		if plan.month > 0 {
			o.PriceBasis, o.BillingCycle, o.PriceAmount = "month", "monthly", plan.month
			o.SetupFee = plan.setup
			if plan.setup == 0 {
				o.Specs["setup_fee_unknown"] = true
			}
		}
		offers = append(offers, o)
	}
	if len(offers) == 0 {
		return res, fmt.Errorf("no Scaleway servers")
	}
	res.Offers = offers
	return res, nil
}
