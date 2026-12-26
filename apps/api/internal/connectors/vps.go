package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// ==================== 1. Hetzner Server Auction ====================

type HetznerAuctionConnector struct{ Client *httpfetch.Client }

func (c *HetznerAuctionConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("hetzner auction HTTP %d", resp.StatusCode)
	}

	var payload struct {
		Server []struct {
			ID       int64 `json:"Id"`
			Hardware struct {
				CPU struct {
					Name      string `json:"Name"`
					CoreCount int    `json:"CoreCount"`
				} `json:"CPU"`
				RAM struct {
					Size int  `json:"Size"`
					ECC  bool `json:"ecc"`
				} `json:"RAM"`
				Storage struct {
					RealSize int      `json:"RealSize"`
					Disks    []string `json:"Disks"`
					Details  struct {
						NVMe []int `json:"nvme"`
						SATA []int `json:"sata"`
						HDD  []int `json:"hdd"`
					} `json:"Details"`
				} `json:"Storage"`
			} `json:"Hardware"`
			Prices struct {
				Monthly struct {
					EUR float64 `json:"EUR"`
					USD float64 `json:"USD"`
				} `json:"monthly"`
				Setup struct {
					EUR float64 `json:"EUR"`
				} `json:"setup"`
				Fixed bool `json:"fixed"`
			} `json:"Prices"`
			IPPrices struct {
				Monthly struct {
					EUR float64 `json:"EUR"`
					USD float64 `json:"USD"`
				} `json:"monthly"`
			} `json:"IPPrices"`
			Details struct {
				Bandwidth  int      `json:"Bandwidth"`
				Traffic    string   `json:"Traffic"`
				Specials   []string `json:"Specials"`
				Datacenter struct {
					Name string `json:"Name"`
				} `json:"Datacenter"`
			} `json:"Details"`
			Timer struct {
				ReduceNext int `json:"ReduceNext"`
			} `json:"Timer"`
		} `json:"server"`
	}
	if err := json.Unmarshal(resp.Body, &payload); err != nil {
		return res, fmt.Errorf("parse hetzner auction json: %w", err)
	}

	offers := make([]model.RawOffer, 0, len(payload.Server))
	for _, s := range payload.Server {
		// Monthly cap with default IPv4 (excl. VAT), matching Hetzner Markdown table
		eurPrice := s.Prices.Monthly.EUR + s.IPPrices.Monthly.EUR
		usdPrice := s.Prices.Monthly.USD + s.IPPrices.Monthly.USD
		dc := s.Details.Datacenter.Name
		ramGB := s.Hardware.RAM.Size
		diskGB := s.Hardware.Storage.RealSize
		diskSummary := strings.Join(s.Hardware.Storage.Disks, " + ")
		if len(diskSummary) > 80 {
			diskSummary = diskSummary[:80]
		}

		tags := []string{"dedicated", "auction"}
		if s.Hardware.RAM.ECC {
			tags = append(tags, "ecc")
		}
		if len(s.Hardware.Storage.Details.NVMe) > 0 {
			tags = append(tags, "nvme")
		}
		if s.Prices.Fixed {
			tags = append(tags, "fixed-price")
		}

		var unitUSD *float64
		if ramGB > 0 && usdPrice > 0 {
			unitUSD = ptrFloat(usdPrice / float64(ramGB))
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryVPS,
			SubCategory:          "auction",
			OfferKey:             fmt.Sprintf("sb-%d", s.ID),
			Slug:                 fmt.Sprintf("auction-%d", s.ID),
			Title:                fmt.Sprintf("Hetzner #%d · %s", s.ID, s.Hardware.CPU.Name),
			Region:               normalizeRegion(dc),
			Datacenter:           dc,
			Currency:             "EUR",
			PriceAmount:          eurPrice,
			SetupFee:             s.Prices.Setup.EUR,
			PriceBasis:           "monthly_cap",
			BillingCycle:         "monthly",
			NormalizedMonthlyUSD: ptrFloat(usdPrice),
			UnitMetricUSD:        unitUSD,
			UnitMetricLabel:      "$/GB RAM",
			StockStatus:          model.StockInStock,
			IsEphemeral:          true,
			SourceURL:            fmt.Sprintf("https://www.hetzner.com/sb/#search=%d", s.ID),
			Specs: map[string]any{
				"auction_id":     s.ID,
				"cpu":            s.Hardware.CPU.Name,
				"cpu_cores":      s.Hardware.CPU.CoreCount,
				"ram_gb":         ramGB,
				"ecc":            s.Hardware.RAM.ECC,
				"disk_gb":        diskGB,
				"disk_summary":   diskSummary,
				"has_nvme":       len(s.Hardware.Storage.Details.NVMe) > 0,
				"has_ipv4":       true,
				"bandwidth_mbps": s.Details.Bandwidth,
				"traffic":        s.Details.Traffic,
				"specials":       s.Details.Specials,
				"price_usd":      usdPrice,
				"fixed_price":    s.Prices.Fixed,
				"reduce_next_s":  s.Timer.ReduceNext,
			},
			Tags: tags,
		})
	}
	res.Offers = offers
	return res, nil
}

// ==================== 2. Hetzner Regular Dedicated (Markdown) ====================

type HetznerDedicatedConnector struct{ Client *httpfetch.Client }

var (
	mdLinkRe = regexp.MustCompile(`\[([^\]]+)\]\(([^)]+)\)`)
	numRe    = regexp.MustCompile(`(\d+(?:\.\d+)?)`)
)

func (c *HetznerDedicatedConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("hetzner dedicated HTTP %d", resp.StatusCode)
	}

	var offers []model.RawOffer
	for _, line := range strings.Split(string(resp.Body), "\n") {
		line = strings.TrimSpace(line)
		if !strings.HasPrefix(line, "| [") {
			continue
		}
		cols := strings.Split(strings.Trim(line, "|"), "|")
		if len(cols) < 9 {
			continue
		}
		m := mdLinkRe.FindStringSubmatch(strings.TrimSpace(cols[0]))
		if len(m) < 3 {
			continue
		}
		modelName, pageURL := m[1], strings.TrimSpace(m[2])
		if !strings.HasPrefix(pageURL, "https://") && !strings.HasPrefix(pageURL, "http://") {
			pageURL = src.WebsiteURL
		}
		cpu := strings.TrimSpace(cols[1])
		ramStr := strings.TrimSpace(cols[2])
		storage := strings.TrimSpace(cols[3])
		gpu := strings.TrimSpace(cols[4])
		locs := strings.TrimSpace(cols[5])
		eurMonth := extractFirstFloat(cols[6])
		usdMonth := extractFirstFloat(cols[7])
		setupEUR := extractFirstFloat(cols[8])
		if eurMonth <= 0 {
			continue
		}

		ramGB := int(extractFirstFloat(ramStr))
		diskGB := parseTotalDiskGB(storage)
		cpuCores := parseCPUCores(cpu)
		var unitUSD *float64
		if ramGB > 0 && usdMonth > 0 {
			unitUSD = ptrFloat(usdMonth / float64(ramGB))
		}
		tags := []string{"dedicated", "bare-metal", "catalog"}
		if gpu != "" {
			tags = append(tags, "gpu")
		}
		hasECC := strings.Contains(strings.ToLower(ramStr), "ecc")
		hasNVMe := strings.Contains(strings.ToLower(storage), "nvme")
		if hasECC {
			tags = append(tags, "ecc")
		}
		if hasNVMe {
			tags = append(tags, "nvme")
		}

		specs := map[string]any{
			"cpu":          cpu,
			"ram_gb":       ramGB,
			"ram_raw":      ramStr,
			"ecc":          hasECC,
			"has_nvme":     hasNVMe,
			"has_ipv4":     true,
			"disk_summary": storage,
			"gpu":          gpu,
			"price_usd":    usdMonth,
		}
		if diskGB > 0 {
			specs["disk_gb"] = diskGB
		}
		if cpuCores > 0 {
			specs["cpu_cores"] = cpuCores
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryVPS,
			SubCategory:          "dedicated",
			OfferKey:             "finder-" + slugify(modelName),
			Slug:                 slugify(modelName),
			Title:                fmt.Sprintf("Hetzner %s Dedicated", modelName),
			Region:               "eu",
			Datacenter:           locs,
			Currency:             "EUR",
			PriceAmount:          eurMonth,
			SetupFee:             setupEUR,
			PriceBasis:           "month",
			BillingCycle:         "monthly",
			NormalizedMonthlyUSD: ptrFloat(usdMonth),
			UnitMetricUSD:        unitUSD,
			UnitMetricLabel:      "$/GB RAM",
			// Official Server Finder catalog lists orderable models without per-DC stock flags
			StockStatus:          model.StockInStock,
			IsEphemeral:          false,
			SourceURL:            pageURL,
			Specs:                specs,
			Tags:                 tags,
		})
	}
	res.Offers = offers
	return res, nil
}

func extractFirstFloat(s string) float64 {
	m := numRe.FindStringSubmatch(s)
	if len(m) < 2 {
		return 0
	}
	v, _ := strconv.ParseFloat(m[1], 64)
	return v
}

// ==================== 3. Akamai Linode (Types + Regional Availability) ====================

type vpsClient interface {
	Get(context.Context, string, string, map[string]string) (*httpfetch.Response, error)
}

// Secondary catalog requests share the source deadline. Never publish a partial
// snapshot if a region or a page is missing.
func readVPSPage(ctx context.Context, client vpsClient, src config.SourceConfig, res *model.FetchResult, endpoint string, dest any) error {
	if err := politePause(ctx, 200*time.Millisecond); err != nil {
		return err
	}
	resp, err := client.Get(ctx, endpoint, src.Relay, nil)
	if err != nil {
		return err
	}
	res.HTTPStatus = resp.StatusCode
	if resp.StatusCode != 200 {
		return fmt.Errorf("%s catalog HTTP %d", src.Slug, resp.StatusCode)
	}
	return json.Unmarshal(resp.Body, dest)
}

func vpsRegion(id string) string {
	switch id {
	case "ap-northeast":
		return "jp"
	case "ap-south":
		return "sg"
	case "ap-southeast":
		return "au"
	case "se-sto", "es-mad", "it-mil", "cdg", "lhr", "mad", "man", "mxp", "sto":
		return "eu"
	case "yto":
		return "us-east" // Toronto follows ca-central.
	default:
		return normalizeRegion(id)
	}
}

type LinodeConnector struct{ Client vpsClient }

func (c *LinodeConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	tResp, err := c.Client.Get(ctx, "https://api.linode.com/v4/linode/types?page_size=500", src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: tResp.StatusCode, SourceVersion: tResp.LastModified, RawSnippet: httpfetch.Snippet(tResp.Body, 400)}
	if tResp.StatusCode != 200 {
		return res, fmt.Errorf("linode types HTTP %d", tResp.StatusCode)
	}

	var typesPayload struct {
		Pages   int `json:"pages"`
		Results int `json:"results"`
		Data    []struct {
			ID         string `json:"id"`
			Label      string `json:"label"`
			Class      string `json:"class"`
			Disk       int    `json:"disk"`   // MB
			Memory     int    `json:"memory"` // MB
			VCPUs      int    `json:"vcpus"`
			Transfer   int    `json:"transfer"`    // raw value (API docs vs pricing page differ; stored raw)
			NetworkOut int    `json:"network_out"` // Mbps outbound port speed
			Price      struct {
				Hourly  float64  `json:"hourly"`
				Monthly *float64 `json:"monthly"`
			} `json:"price"`
			RegionPrices []struct {
				ID      string   `json:"id"`
				Hourly  float64  `json:"hourly"`
				Monthly *float64 `json:"monthly"`
			} `json:"region_prices"`
		} `json:"data"`
	}
	if err := json.Unmarshal(tResp.Body, &typesPayload); err != nil {
		return res, fmt.Errorf("parse linode types: %w", err)
	}

	if typesPayload.Pages != 1 || typesPayload.Results != len(typesPayload.Data) {
		return res, fmt.Errorf("incomplete linode types")
	}
	var sites struct {
		Data []struct {
			ID           string   `json:"id"`
			SiteType     string   `json:"site_type"`
			Capabilities []string `json:"capabilities"`
		} `json:"data"`
		Pages   int `json:"pages"`
		Results int `json:"results"`
	}
	if err := readVPSPage(ctx, c.Client, src, res, "https://api.linode.com/v4/regions?page_size=500", &sites); err != nil {
		return res, err
	}
	if sites.Pages != 1 || sites.Results != len(sites.Data) {
		return res, fmt.Errorf("incomplete linode regions")
	}
	var regions []string
	for _, site := range sites.Data {
		if site.SiteType == "core" && slices.Contains(site.Capabilities, "Linodes") {
			regions = append(regions, site.ID)
		}
	}
	if len(regions) == 0 {
		return res, fmt.Errorf("no Linode core regions")
	}

	availMap := make(map[[2]string]bool)
	pages, results := 1, 0
	for i := 1; i <= pages; i++ {
		var page struct {
			Page    int `json:"page"`
			Pages   int `json:"pages"`
			Results int `json:"results"`
			Data    []struct {
				Plan      string `json:"plan"`
				Region    string `json:"region"`
				Available *bool  `json:"available"`
			} `json:"data"`
		}
		endpoint := fmt.Sprintf("https://api.linode.com/v4/regions/availability?page_size=500&page=%d", i)
		if err := readVPSPage(ctx, c.Client, src, res, endpoint, &page); err != nil {
			return res, err
		}
		if i == 1 {
			pages, results = page.Pages, page.Results
		}
		if page.Page != i || pages != page.Pages || pages < 1 || pages > 20 || page.Results != results || len(page.Data) == 0 {
			return res, fmt.Errorf("invalid linode availability page %d", i)
		}
		for _, row := range page.Data {
			key := [2]string{row.Plan, row.Region}
			if _, dup := availMap[key]; dup || row.Plan == "" || row.Region == "" || row.Available == nil {
				return res, fmt.Errorf("invalid linode availability entry on page %d", i)
			}
			availMap[key] = *row.Available
		}
	}
	if len(availMap) != results {
		return res, fmt.Errorf("incomplete linode availability")
	}

	var offers []model.RawOffer
	for _, t := range typesPayload.Data {
		if t.Class == "gpu" || t.Class == "accelerated" {
			continue
		}
		regOverride := map[string]struct {
			hourly  float64
			monthly *float64
		}{}
		for _, rp := range t.RegionPrices {
			regOverride[rp.ID] = struct {
				hourly  float64
				monthly *float64
			}{rp.Hourly, rp.Monthly}
		}

		ramGB := float64(t.Memory) / 1024.0
		diskGB := t.Disk / 1024

		for _, reg := range regions {
			avail, known := availMap[[2]string{t.ID, reg}]
			if !known {
				return res, fmt.Errorf("missing linode availability for %s in %s", t.ID, reg)
			}
			stock := model.StockOutOfStock
			if avail {
				stock = model.StockInStock
			}

			hourly := t.Price.Hourly
			monthly := t.Price.Monthly
			if ov, ok := regOverride[reg]; ok {
				hourly = ov.hourly
				monthly = ov.monthly
			}

			priceAmt := hourly
			basis := "hour"
			cycle := "hourly"
			var normUSD *float64
			if monthly != nil && *monthly > 0 {
				priceAmt = *monthly
				basis = "month"
				cycle = "monthly"
				normUSD = ptrFloat(*monthly)
			}
			var unitUSD *float64
			if normUSD != nil && ramGB > 0 {
				unitUSD = ptrFloat(*normUSD / ramGB)
			}

			offers = append(offers, model.RawOffer{
				ProviderSlug:         src.Slug,
				Category:             model.CategoryVPS,
				SubCategory:          t.Class,
				OfferKey:             fmt.Sprintf("%s:%s", t.ID, reg),
				Slug:                 slugify(t.ID + "-" + reg),
				Title:                fmt.Sprintf("Linode %s", t.Label),
				Region:               vpsRegion(reg),
				Datacenter:           reg,
				Currency:             "USD",
				PriceAmount:          priceAmt,
				PriceBasis:           basis,
				BillingCycle:         cycle,
				NormalizedMonthlyUSD: normUSD,
				UnitMetricUSD:        unitUSD,
				UnitMetricLabel:      "$/GB RAM",
				StockStatus:          stock,
				IsEphemeral:          false,
				SourceURL:            "https://www.linode.com/pricing/",
				Specs: map[string]any{
					"plan_id":         t.ID,
					"class":           t.Class,
					"vcpu":            t.VCPUs,
					"ram_gb":          ramGB,
					"disk_gb":         diskGB,
					"bandwidth_gb":    t.Transfer,
					"port_speed_mbps": t.NetworkOut,
					"has_ipv4":        true,
					"hourly_usd":      hourly,
					"transfer_raw":    t.Transfer,
				},
				Tags: []string{"vps", t.Class},
			})
		}
	}
	res.Offers = offers
	return res, nil
}

// ==================== 4. Vultr (Cloud + Bare Metal + Regional Availability) ====================

type VultrConnector struct{ Client vpsClient }

type vultrMeta struct {
	Total int `json:"total"`
	Links struct {
		Next string `json:"next"`
	} `json:"links"`
}

func (m vultrMeta) complete(count int) bool {
	return count > 0 && m.Total == count && m.Links.Next == ""
}

var vultrRegionID = regexp.MustCompile(`^[a-z0-9-]{2,16}$`)

func (c *VultrConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	pResp, err := c.Client.Get(ctx, "https://api.vultr.com/v2/plans?per_page=500", src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: pResp.StatusCode, SourceVersion: pResp.LastModified, RawSnippet: httpfetch.Snippet(pResp.Body, 400)}
	if pResp.StatusCode != 200 {
		return res, fmt.Errorf("vultr plans HTTP %d", pResp.StatusCode)
	}

	type vultrPlan struct {
		GPUBrand        string   `json:"gpu_brand"`
		DeployOnDemand  bool     `json:"deploy_ondemand"`
		CPUModel        string   `json:"cpu_model"`
		CPUManufacturer string   `json:"cpu_manufacturer"`
		CPUCores        int      `json:"cpu_cores"`
		CPUThreads      int      `json:"cpu_threads"`
		ID              string   `json:"id"`
		VCPUCount       int      `json:"vcpu_count"`
		RAM             int      `json:"ram"`  // MB
		Disk            int      `json:"disk"` // GB
		DiskCount       int      `json:"disk_count"`
		Bandwidth       int      `json:"bandwidth"` // GB
		MonthlyCost     float64  `json:"monthly_cost"`
		HourlyCost      float64  `json:"hourly_cost"`
		Type            string   `json:"type"`
		InvoiceType     string   `json:"invoice_type"`
		Locations       []string `json:"locations"`
		LocationCost    map[string]struct {
			MonthlyCost float64 `json:"monthly_cost"`
			HourlyCost  float64 `json:"hourly_cost"`
		} `json:"location_cost"`
	}
	var plansPayload struct {
		Plans []vultrPlan `json:"plans"`
		Meta  vultrMeta   `json:"meta"`
	}
	if err := json.Unmarshal(pResp.Body, &plansPayload); err != nil {
		return res, fmt.Errorf("parse vultr plans: %w", err)
	}

	if !plansPayload.Meta.complete(len(plansPayload.Plans)) {
		return res, fmt.Errorf("incomplete vultr plans")
	}
	var sites struct {
		Regions []struct {
			ID string `json:"id"`
		} `json:"regions"`
		Meta vultrMeta `json:"meta"`
	}
	if err := readVPSPage(ctx, c.Client, src, res, "https://api.vultr.com/v2/regions?per_page=500", &sites); err != nil {
		return res, err
	}
	if !sites.Meta.complete(len(sites.Regions)) {
		return res, fmt.Errorf("incomplete vultr regions")
	}
	var bare struct {
		Plans []vultrPlan `json:"plans_metal"`
		Meta  vultrMeta   `json:"meta"`
	}
	if err := readVPSPage(ctx, c.Client, src, res, "https://api.vultr.com/v2/plans-metal?per_page=500", &bare); err != nil {
		return res, err
	}
	if !bare.Meta.complete(len(bare.Plans)) {
		return res, fmt.Errorf("incomplete vultr bare metal plans")
	}

	// A location advertised in plans alone is not evidence of regional stock.
	availByRegion := make(map[string]map[string]bool)
	for _, site := range sites.Regions {
		r := site.ID
		if !vultrRegionID.MatchString(r) || availByRegion[r] != nil {
			return res, fmt.Errorf("invalid vultr region")
		}
		var ap struct {
			AvailablePlans []string `json:"available_plans"`
		}
		endpoint := fmt.Sprintf("https://api.vultr.com/v2/regions/%s/availability", r)
		if err := readVPSPage(ctx, c.Client, src, res, endpoint, &ap); err != nil {
			return res, err
		}
		if len(ap.AvailablePlans) == 0 {
			return res, fmt.Errorf("empty vultr availability in %s", r)
		}
		set := make(map[string]bool, len(ap.AvailablePlans))
		for _, id := range ap.AvailablePlans {
			set[id] = true
		}
		availByRegion[r] = set
	}

	var offers []model.RawOffer
	for i, p := range append(plansPayload.Plans, bare.Plans...) {
		if p.MonthlyCost <= 0 || !p.DeployOnDemand || p.GPUBrand != "none" || strings.HasPrefix(p.ID, "vcg-") {
			continue
		}
		metal := i >= len(plansPayload.Plans)
		if p.ID == "" || metal != strings.HasPrefix(p.ID, "vbm-") {
			return res, fmt.Errorf("invalid vultr plan id")
		}
		ramGB := float64(p.RAM) / 1024.0
		for _, reg := range p.Locations {
			av, listed := availByRegion[reg]
			if !listed {
				continue
			}
			price, hourly := p.MonthlyCost, p.HourlyCost
			if lc, ok := p.LocationCost[reg]; ok {
				if lc.MonthlyCost > 0 {
					price = lc.MonthlyCost
				}
				if lc.HourlyCost > 0 {
					hourly = lc.HourlyCost
				}
			}
			stock := model.StockOutOfStock
			if av[p.ID] {
				stock = model.StockInStock
			}
			var unitUSD *float64
			if ramGB > 0 {
				unitUSD = ptrFloat(price / ramGB)
			}
			isIPv6Only := strings.HasSuffix(strings.ToLower(p.ID), "-v6")
			hasNVMe := strings.EqualFold(p.Type, "vhp") || strings.EqualFold(p.Type, "vhf")
			vTags := []string{"vps", p.Type}
			subCategory := p.Type
			if metal {
				vTags = []string{"dedicated", "bare-metal"}
				subCategory = "dedicated"
				hasNVMe = strings.EqualFold(p.Type, "NVMe")
			}
			if isIPv6Only {
				vTags = append(vTags, "ipv6-only")
			}
			if hasNVMe {
				vTags = append(vTags, "nvme")
			}
			offer := model.RawOffer{
				ProviderSlug:         src.Slug,
				Category:             model.CategoryVPS,
				SubCategory:          subCategory,
				OfferKey:             fmt.Sprintf("%s:%s", p.ID, reg),
				Slug:                 slugify(p.ID + "-" + reg),
				Title:                fmt.Sprintf("Vultr %s (%s)", p.ID, strings.ToUpper(p.Type)),
				Region:               vpsRegion(reg),
				Datacenter:           strings.ToUpper(reg),
				Currency:             "USD",
				PriceAmount:          price,
				PriceBasis:           "monthly_quote",
				BillingCycle:         "monthly",
				NormalizedMonthlyUSD: ptrFloat(price),
				UnitMetricUSD:        unitUSD,
				UnitMetricLabel:      "$/GB RAM",
				StockStatus:          stock,
				IsEphemeral:          false,
				SourceURL:            "https://www.vultr.com/pricing/",
				Specs: map[string]any{
					"plan_id":      p.ID,
					"vcpu":         p.VCPUCount,
					"ram_gb":       ramGB,
					"disk_gb":      p.Disk * maxInt1(p.DiskCount),
					"disk_count":   maxInt1(p.DiskCount),
					"bandwidth_gb": p.Bandwidth,
					"has_nvme":     hasNVMe,
					"ipv6_only":    isIPv6Only,
					"has_ipv4":     !isIPv6Only,
					"hourly_usd":   hourly,
					"invoice_type": p.InvoiceType,
				},
				Tags: vTags,
			}
			if metal {
				offer.Title = fmt.Sprintf("Vultr Bare Metal %s (%s)", p.ID, p.CPUModel)
				delete(offer.Specs, "vcpu")
				offer.Specs["cpu"] = strings.TrimSpace(p.CPUManufacturer + " " + p.CPUModel)
				offer.Specs["cpu_cores"] = p.CPUCores
				offer.Specs["cpu_threads"] = p.CPUThreads
			}
			offers = append(offers, offer)
		}
	}
	res.Offers = offers
	return res, nil
}

func maxInt1(v int) int {
	if v < 1 {
		return 1
	}
	return v
}

// ==================== 5. OVHcloud Eco Dedicated (FR, availability=all) ====================

type OVHEcoConnector struct{ Client vpsClient }

func (c *OVHEcoConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	url := src.SourceURL
	resp, err := c.Client.Get(ctx, url, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("ovh eco HTTP %d", resp.StatusCode)
	}

	var page ovhEcoPage
	if err := json.Unmarshal(resp.Body, &page); err != nil {
		return res, fmt.Errorf("parse ovh eco: %w", err)
	}
	total := page.Total
	var offers []model.RawOffer
	seen := make(map[[5]string]bool)
	byKey := make(map[string]int)
	for offset := 0; ; {
		if page.Total != total || page.Count != len(page.Servers) || page.Count <= 0 || offset+page.Count > total {
			return res, fmt.Errorf("incomplete ovh catalog at offset %d", offset)
		}
		for _, s := range page.Servers {
			key := [5]string{s.PlanCode, s.RAM.PlanCode, s.Storage.PlanCode, s.BandwidthAddon.PlanCode, s.VrackAddon.PlanCode}
			if seen[key] || key[0] == "" || key[1] == "" || key[2] == "" {
				return res, fmt.Errorf("duplicate or incomplete ovh configuration at offset %d", offset)
			}
			seen[key] = true
		}
		offers = page.appendOffers(src, offers, byKey)
		offset += page.Count
		if offset == total {
			break
		}
		page = ovhEcoPage{}
		// The configured FR catalog already specifies the subsidiary and page size.
		if err := readVPSPage(ctx, c.Client, src, res, fmt.Sprintf("%s&offset=%d", url, offset), &page); err != nil {
			return res, err
		}
	}
	res.Offers = offers
	return res, nil
}

var ovhStorageUnits = strings.NewReplacer(",", ".", " Go", " GB", " To", " TB")

type ovhEcoPage struct {
	Count   int `json:"count"`
	Total   int `json:"total"`
	Servers []struct {
		BandwidthAddon struct {
			PlanCode string `json:"planCode"`
		} `json:"bandwidthAddon"`
		VrackAddon struct {
			PlanCode string `json:"planCode"`
		} `json:"vrackAddon"`
		PrivateBandwidthMbps     int               `json:"privateBandwidthMbps"`
		Name                     string            `json:"name"`
		PlanCode                 string            `json:"planCode"`
		CPU                      string            `json:"cpu"`
		BandwidthMbps            int               `json:"bandwidthMbps"`
		AvailabilityByDatacenter map[string]string `json:"availabilityByDatacenter"`
		CPUDetails               struct {
			Brand   string `json:"brand"`
			Model   string `json:"model"`
			Cores   int    `json:"cores"`
			Threads int    `json:"threads"`
		} `json:"cpuDetails"`
		RAM struct {
			Name     string `json:"name"`
			PlanCode string `json:"planCode"`
		} `json:"ram"`
		Storage struct {
			Name     string `json:"name"`
			PlanCode string `json:"planCode"`
		} `json:"storage"`
		PricesByDatacenter map[string]struct {
			Monthly float64 `json:"monthly"`
			Setup   float64 `json:"setup"`
		} `json:"pricesByDatacenter"`
		Price struct {
			Monthly float64 `json:"monthly"`
			Setup   float64 `json:"setup"`
		} `json:"price"`
	} `json:"servers"`
}

func (payload *ovhEcoPage) appendOffers(src config.SourceConfig, offers []model.RawOffer, byKey map[string]int) []model.RawOffer {
	for _, s := range payload.Servers {
		ramName := strings.TrimSpace(s.RAM.Name)
		storageName := strings.TrimSpace(s.Storage.Name)
		ramGB := int(extractFirstFloat(ramName))
		diskGB := parseTotalDiskGB(ovhStorageUnits.Replace(storageName))
		for dc, avail := range s.AvailabilityByDatacenter {
			monthlyRaw := s.Price.Monthly
			setupRaw := s.Price.Setup
			if p, ok := s.PricesByDatacenter[dc]; ok && p.Monthly > 0 {
				monthlyRaw = p.Monthly
				setupRaw = p.Setup
			}
			// OVH formatted prices are integer scaled by 1e8
			monthlyEUR := monthlyRaw
			setupEUR := setupRaw
			if monthlyEUR > 100000 {
				monthlyEUR = monthlyEUR / 1e8
				setupEUR = setupEUR / 1e8
			}
			if monthlyEUR <= 0 {
				continue
			}

			stock := model.StockOutOfStock
			if strings.EqualFold(avail, "available") || strings.Contains(strings.ToLower(avail), "1h") || strings.Contains(strings.ToLower(avail), "24h") {
				stock = model.StockInStock
			}

			offerKey := fmt.Sprintf("fr:%s:%s:%s:%s", s.PlanCode, s.RAM.PlanCode, s.Storage.PlanCode, dc)
			// Keep the existing identity and history for each hardware/DC pair.
			// Prefer an orderable configuration, then the lowest monthly and setup fees.
			idx, found := byKey[offerKey]
			if found {
				prev := offers[idx]
				if prev.StockStatus != stock {
					if stock != model.StockInStock {
						continue
					}
				} else if monthlyEUR > prev.PriceAmount || (monthlyEUR == prev.PriceAmount && setupEUR >= prev.SetupFee) {
					continue
				}
			}
			specLabel := strings.Trim(strings.Join([]string{ramName, storageName}, " / "), " /")
			title := fmt.Sprintf("OVHcloud %s", s.Name)
			if specLabel != "" {
				title = fmt.Sprintf("OVHcloud %s (%s)", s.Name, specLabel)
			}

			specs := map[string]any{
				"plan_code":              s.PlanCode,
				"legacy_slug":            slugify(s.Name + "-" + dc + "-" + s.RAM.PlanCode),
				"cpu":                    strings.TrimSpace(s.CPUDetails.Brand + " " + s.CPUDetails.Model),
				"vcpu":                   s.CPUDetails.Cores,
				"cpu_threads":            s.CPUDetails.Threads,
				"ram_gb":                 ramGB,
				"ram_raw":                ramName,
				"ecc":                    strings.Contains(strings.ToLower(ramName), "ecc"),
				"has_nvme":               strings.Contains(strings.ToLower(storageName), "nvme"),
				"has_ipv4":               true,
				"disk_summary":           storageName,
				"bandwidth_mbps":         s.BandwidthMbps,
				"private_bandwidth_mbps": s.PrivateBandwidthMbps,
				"raw_avail":              avail,
				"subsidiary":             "FR",
			}
			if diskGB > 0 {
				specs["disk_gb"] = diskGB
			}

			offer := model.RawOffer{
				ProviderSlug: src.Slug,
				Category:     model.CategoryVPS,
				SubCategory:  "dedicated-eco",
				OfferKey:     offerKey,
				Slug:         slugify(dc + "-" + s.PlanCode + "-" + s.RAM.PlanCode + "-" + s.Storage.PlanCode),
				Title:        title,
				Region:       normalizeRegion(dc),
				Datacenter:   strings.ToUpper(dc),
				Currency:     "EUR",
				PriceAmount:  monthlyEUR,
				SetupFee:     setupEUR,
				PriceBasis:   "month",
				BillingCycle: "monthly",
				// UnitMetricUSD is computed from live FX rates in Store.ReconcileSnapshot.
				UnitMetricLabel: "$/GB RAM",
				StockStatus:     stock,
				IsEphemeral:     false,
				SourceURL:       fmt.Sprintf("https://eco.ovhcloud.com/en/?display=list&search=%s", s.Name),
				Specs:           specs,
				Tags:            []string{"dedicated", "ovh-eco"},
			}
			if found {
				offers[idx] = offer
			} else {
				byKey[offerKey] = len(offers)
				offers = append(offers, offer)
			}
		}
	}
	return offers
}

// ==================== 6. BandwagonHost (Official JSON Catalog) ====================

type BandwagonHostConnector struct{ Client *httpfetch.Client }

func (c *BandwagonHostConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	resp, err := c.Client.Get(ctx, src.SourceURL, src.Relay, nil)
	if err != nil {
		return nil, err
	}
	res := &model.FetchResult{HTTPStatus: resp.StatusCode, SourceVersion: resp.LastModified, RawSnippet: httpfetch.Snippet(resp.Body, 400)}
	if resp.StatusCode != 200 {
		return res, fmt.Errorf("bandwagonhost HTTP %d", resp.StatusCode)
	}

	var payload struct {
		Offers []struct {
			ProductID int      `json:"product_id"`
			Name      string   `json:"name"`
			TierIDs   []string `json:"tier_ids"`
			Location  struct {
				City           string `json:"city"`
				Country        string `json:"country"`
				CountryCode    string `json:"country_code"`
				DatacenterID   string `json:"datacenter_id"`
				DatacenterName string `json:"datacenter_name"`
			} `json:"location"`
			Specifications struct {
				StorageGB          int `json:"storage_gb"`
				RAMMB              int `json:"ram_mb"`
				VCPUCount          int `json:"vcpu_count"`
				TransferGBPerMonth int `json:"transfer_gb_per_month"`
				PortSpeedMbps      int `json:"port_speed_mbps"`
			} `json:"specifications"`
			Price struct {
				AmountCents   int    `json:"amount_cents"`
				Currency      string `json:"currency"`
				BillingPeriod string `json:"billing_period"`
			} `json:"price"`
			Available bool   `json:"available"`
			CartURL   string `json:"cart_url"`
		} `json:"offers"`
	}
	if err := json.Unmarshal(resp.Body, &payload); err != nil {
		return res, fmt.Errorf("parse bandwagonhost json: %w", err)
	}

	offers := make([]model.RawOffer, 0, len(payload.Offers))
	for _, o := range payload.Offers {
		amount := float64(o.Price.AmountCents) / 100.0
		if amount <= 0 {
			continue
		}
		cycle := normalizeCycle(o.Price.BillingPeriod)
		months := cycleMonths(cycle)
		monthlyEq := amount / months
		ramGB := float64(o.Specifications.RAMMB) / 1024.0

		var unitUSD *float64
		if ramGB > 0 {
			unitUSD = ptrFloat(monthlyEq / ramGB)
		}
		stock := model.StockOutOfStock
		if o.Available {
			stock = model.StockInStock
		}
		tags := append([]string{"vps"}, o.TierIDs...)
		routeLabel := detectBWHRoute(o.Name, o.Location.DatacenterID, o.Location.DatacenterName)
		if strings.Contains(strings.ToLower(routeLabel), "cn2") {
			tags = append(tags, "cn2-gia")
		}

		sourceURL := src.WebsiteURL
		if sourceURL == "" {
			sourceURL = "https://bwh81.net/vps-hosting.php"
		}
		if cu := strings.TrimSpace(o.CartURL); strings.HasPrefix(cu, "https://") {
			sourceURL = strings.Replace(cu, "://bandwagonhost.com/", "://bwh81.net/", 1)
		}

		offers = append(offers, model.RawOffer{
			ProviderSlug:         src.Slug,
			Category:             model.CategoryVPS,
			SubCategory:          "kvm",
			OfferKey:             fmt.Sprintf("%d:%s:%s", o.ProductID, o.Location.DatacenterID, cycle),
			Slug:                 slugify(fmt.Sprintf("%d-%s-%s", o.ProductID, o.Location.DatacenterID, cycle)),
			Title:                fmt.Sprintf("BandwagonHost %s", o.Name),
			Region:               normalizeRegion(o.Location.City + " " + o.Location.DatacenterID + " " + o.Location.CountryCode),
			Datacenter:           o.Location.DatacenterID,
			Currency:             strings.ToUpper(o.Price.Currency),
			PriceAmount:          amount,
			PriceBasis:           "term",
			BillingCycle:         cycle,
			NormalizedMonthlyUSD: ptrFloat(monthlyEq),
			UnitMetricUSD:        unitUSD,
			UnitMetricLabel:      "$/GB RAM",
			StockStatus:          stock,
			IsEphemeral:          false,
			SourceURL:            sourceURL,
			Specs: map[string]any{
				"product_id":      o.ProductID,
				"vcpu":            o.Specifications.VCPUCount,
				"ram_gb":          ramGB,
				"disk_gb":         o.Specifications.StorageGB,
				"has_nvme":        true,
				"has_ipv4":        true,
				"route":           routeLabel,
				"bandwidth_gb":    o.Specifications.TransferGBPerMonth,
				"port_speed_mbps": o.Specifications.PortSpeedMbps,
				"city":            o.Location.City,
				"datacenter_name": o.Location.DatacenterName,
			},
			Tags: tags,
		})
	}
	res.Offers = offers
	return res, nil
}

func detectBWHRoute(name, dcID, dcName string) string {
	s := strings.ToLower(name + " " + dcID + " " + dcName)
	switch {
	case strings.Contains(s, "jpty") || strings.Contains(s, "tokyo"):
		return "Japan CN2 GIA"
	case strings.Contains(s, "jpos") || strings.Contains(s, "softbank") || strings.Contains(s, "osaka"):
		return "Japan SoftBank"
	case strings.Contains(s, "hk") || strings.Contains(s, "hong kong"):
		return "HK CN2/CMI"
	case strings.Contains(s, "eunl") || strings.Contains(s, "amsterdam"):
		return "EU 9929/CMIN2"
	case strings.Contains(s, "gia-e") || strings.Contains(s, "dc6") || strings.Contains(s, "dc9"):
		return "CN2 GIA-E"
	case strings.Contains(s, "cn2") || strings.Contains(s, "gia"):
		return "CN2 GIA"
	default:
		return "Standard KVM"
	}
}

func normalizeCycle(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	switch {
	case strings.Contains(s, "annual") && !strings.Contains(s, "semi"):
		return "annual"
	case strings.Contains(s, "semi"):
		return "semiannual"
	case strings.Contains(s, "quarter"):
		return "quarterly"
	default:
		return "monthly"
	}
}

func cycleMonths(cycle string) float64 {
	switch cycle {
	case "annual":
		return 12.0
	case "semiannual":
		return 6.0
	case "quarterly":
		return 3.0
	default:
		return 1.0
	}
}
