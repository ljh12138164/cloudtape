package api

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"cloudtape/internal/db"
	"cloudtape/internal/model"

	"github.com/jackc/pgx/v5"
)

var validMarkdownLocales = map[string]bool{
	"en": true, "zh": true, "ja": true, "ko": true, "es": true, "de": true,
}

var validMarkdownRegions = map[string]string{
	"us-west": "US West",
	"us-east": "US East",
	"eu":      "Europe",
	"jp":      "Japan",
	"sg":      "Singapore",
	"hk":      "Hong Kong",
	"au":      "Australia",
}

func wantsMarkdown(r *http.Request) bool {
	return strings.Contains(strings.ToLower(r.Header.Get("Accept")), "text/markdown")
}

// tryServeMarkdown handles both explicit *.md URLs and Accept: text/markdown page negotiation.
// It returns false for non-page routes (API, feeds, MCP, status, unknown paths) so normal handlers or 404 apply.
func (s *Server) tryServeMarkdown(w http.ResponseWriter, r *http.Request, explicitMD bool) bool {
	rawPath := r.URL.Path
	if explicitMD && !strings.HasSuffix(rawPath, ".md") {
		return false
	}
	// Never intercept API, internal diagnostics, feeds, sitemaps, or MCP endpoints.
	for _, blocked := range []string{"/api/", "/health", "/mcp/", "/rss.xml", "/feed.", "/atom.xml", "/data/", "/llms", "/sitemap", "/indexnow-key.txt", "/status"} {
		if strings.HasPrefix(rawPath, blocked) || rawPath == "/mcp" || rawPath == "/status" {
			return false
		}
	}

	trimmed := strings.TrimPrefix(rawPath, "/")
	if explicitMD {
		trimmed = strings.TrimSuffix(trimmed, ".md")
	} else {
		trimmed = strings.TrimSuffix(trimmed, "/")
	}

	lang := "en"
	if trimmed != "" {
		first, rest, hasRest := strings.Cut(trimmed, "/")
		if validMarkdownLocales[first] {
			lang = first
			if hasRest {
				trimmed = rest
			} else {
				trimmed = ""
			}
		}
	}
	if trimmed == "index" {
		trimmed = ""
	}
	// Also block localized /status attempts.
	if trimmed == "status" {
		return false
	}

	parts := []string{}
	if trimmed != "" {
		parts = strings.Split(trimmed, "/")
	}

	switch {
	case len(parts) == 0:
		s.serveMarkdownHome(w, r, lang)
		return true
	case len(parts) == 1 && parts[0] == "radar":
		s.serveMarkdownRadar(w, r, lang)
		return true
	case len(parts) == 1 && parts[0] == "auctions":
		s.serveMarkdownAuctions(w, r, lang)
		return true
	case len(parts) == 1 && parts[0] == "alerts":
		s.serveMarkdownAlerts(w, r, lang)
		return true
	case len(parts) == 1 && parts[0] == "providers":
		s.serveMarkdownProviders(w, r, lang)
		return true
	case len(parts) == 2 && parts[0] == "providers" && parts[1] != "":
		s.serveMarkdownProviderDetail(w, r, lang, parts[1])
		return true
	case len(parts) == 1 && parts[0] == "plan":
		s.serveMarkdownPlanByQuery(w, r, lang)
		return true
	case len(parts) == 3 && parts[0] == "plans" && parts[1] != "" && parts[2] != "":
		s.serveMarkdownPlanBySlug(w, r, lang, parts[1], parts[2])
		return true
	case len(parts) == 2 && parts[0] == "regions" && parts[1] != "":
		s.serveMarkdownRegion(w, r, lang, parts[1])
		return true
	case len(parts) == 1 && parts[0] == "collections":
		s.serveMarkdownCollections(w, r, lang)
		return true
	case len(parts) == 2 && parts[0] == "collections" && parts[1] != "":
		s.serveMarkdownCollectionDetail(w, r, lang, parts[1])
		return true
	case len(parts) == 1 && parts[0] == "about":
		s.serveMarkdownAbout(w, r, lang)
		return true
	case len(parts) == 1 && parts[0] == "mcp-guide":
		s.serveMarkdownMCPGuide(w, r, lang)
		return true
	default:
		if explicitMD {
			http.NotFound(w, r)
			return true
		}
		return false
	}
}

func (s *Server) mdPrefix(lang string) string {
	if lang == "" || lang == "en" {
		return ""
	}
	return "/" + lang
}

func (s *Server) serveMarkdownHome(w http.ResponseWriter, r *http.Request, lang string) {
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	metaInfo := feedLocaleMeta[lang]
	if metaInfo.Title == "" {
		metaInfo = feedLocaleMeta["en"]
	}

	mode := fmt.Sprintf("serial (max=%d, gap=%ds)", s.cfg.MaxConcurrency, int(s.cfg.GapBetweenJobs.Seconds()))
	summary, err := s.store.GetMeta(r.Context(), mode)
	if err != nil {
		http.Error(w, "failed to load meta", http.StatusInternalServerError)
		return
	}

	var b strings.Builder
	fmt.Fprintf(&b, "# %s\n\n", metaInfo.Title)
	fmt.Fprintf(&b, "> %s\n\n", metaInfo.Description)
	if summary != nil {
		fmt.Fprintf(&b, "- Updated: `%s`\n", summary.GeneratedAt.UTC().Format(time.RFC3339))
		fmt.Fprintf(&b, "- Tracked offers: **%d** · Verified in stock: **%d** · Live auctions: **%d** · 24h changes: **%d**\n",
			summary.TotalOffers, summary.InStockOffers, summary.LiveAuctions, summary.RecentChanges)
	}
	fmt.Fprintf(&b, "- Markdown views: [Radar](%s%s/radar.md) · [Auctions](%s%s/auctions.md) · [Alerts](%s%s/alerts.md) · [Providers](%s%s/providers.md) · [Collections](%s%s/collections.md) · [MCP Guide](%s%s/mcp-guide.md)\n",
		origin, prefix, origin, prefix, origin, prefix, origin, prefix, origin, prefix, origin, prefix)
	fmt.Fprintf(&b, "- Machine endpoints: `%s/mcp` · %s/llms.txt · %s/llms-full.txt · %s/atom.xml\n\n", origin, origin, origin, origin)

	if summary != nil && len(summary.Categories) > 0 {
		b.WriteString("## Categories\n\n")
		b.WriteString("| Category | Total Offers | Verified In Stock | Sources | Live Radar |\n")
		b.WriteString("| --- | ---: | ---: | ---: | --- |\n")
		for _, c := range summary.Categories {
			fmt.Fprintf(&b, "| %s | %d | %d | %d | [View](%s%s/radar.md?category=%s) |\n",
				mdCell(c.Category), c.TotalOffers, c.InStockCount, c.Providers, origin, prefix, c.Category)
		}
	}

	min1GB := 1.0
	sections := []struct {
		title string
		flt   db.OfferFilter
	}{
		{"Lowest In-Stock VPS (IPv4, Grouped by SKU)", db.OfferFilter{Category: "vps", Stock: "in_stock", ExcludeIPv6Only: true, GroupSKU: true, Sort: "price_asc", Limit: 10}},
		{"Lowest LLM API Output Pricing", db.OfferFilter{Category: "ai", SubCategory: "llm-api", HideFree: true, Stock: "in_stock", Sort: "output_asc", Limit: 10}},
		{"Lowest On-Demand Cloud GPUs", db.OfferFilter{Category: "ai", SubCategory: "gpu-cloud", Stock: "in_stock", Sort: "price_asc", Limit: 10}},
		{"Lowest Global eSIM (>=1GB)", db.OfferFilter{Category: "esim", Stock: "in_stock", MinDataGB: &min1GB, Sort: "unit_asc", Limit: 10}},
		{"Lowest Domain Renewals", db.OfferFilter{Category: "cloud", SubCategory: "domain", Stock: "in_stock", Sort: "renewal_asc", Limit: 10}},
	}
	for _, sec := range sections {
		items, _, qErr := s.store.QueryOffers(r.Context(), sec.flt)
		if qErr != nil || len(items) == 0 {
			continue
		}
		fmt.Fprintf(&b, "\n## %s\n\n", sec.title)
		writeCloudTapeOffersTable(&b, origin, prefix, items)
	}

	canonical := origin + prefix + "/"
	mdURL := origin + prefix + "/index.md"
	writeCloudTapeMarkdown(w, canonical, mdURL, b.String())
}

func (s *Server) serveMarkdownRadar(w http.ResponseWriter, r *http.Request, lang string) {
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	q := r.URL.Query()
	limit := parseQueryInt(q.Get("limit"), 50)
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	stock := strings.TrimSpace(q.Get("stock"))
	if stock == "" {
		stock = "in_stock"
	}
	f := db.OfferFilter{
		Category:        q.Get("category"),
		SubCategory:     q.Get("sub_category"),
		Provider:        q.Get("provider"),
		Region:          q.Get("region"),
		Stock:           stock,
		Query:           strings.TrimSpace(q.Get("q")),
		ExcludeIPv6Only: parseQueryBool(q.Get("exclude_ipv6")),
		GroupSKU:        parseQueryBool(q.Get("group_sku")),
		Sort:            q.Get("sort"),
		Limit:           limit,
	}
	if v := parseQueryFloatPtr(q.Get("max_usd")); v != nil {
		f.MaxUSD = v
	}

	items, total, err := s.store.QueryOffers(r.Context(), f)
	if err != nil {
		http.Error(w, "failed to load radar", http.StatusInternalServerError)
		return
	}

	var b strings.Builder
	b.WriteString("# CloudTape Live Radar\n\n")
	fmt.Fprintf(&b, "- Showing **%d** of **%d** matching offers (stock=`%s`, category=`%s`, region=`%s`)\n",
		len(items), total, stock, emptyDash(f.Category), emptyDash(f.Region))
	fmt.Fprintf(&b, "- Supports query params: `?category=vps|ai|esim|cloud&region=us-west|eu|jp|sg&provider=&q=&max_usd=&sort=price_asc&limit=50`\n\n")
	if len(items) == 0 {
		b.WriteString("No matching offers found.\n")
	} else {
		writeCloudTapeOffersTable(&b, origin, prefix, items)
	}
	writeCloudTapeMarkdown(w, origin+prefix+"/radar/", origin+prefix+"/radar.md", b.String())
}

func (s *Server) serveMarkdownAuctions(w http.ResponseWriter, r *http.Request, lang string) {
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	limit := parseQueryInt(r.URL.Query().Get("limit"), 60)
	if limit <= 0 || limit > 100 {
		limit = 60
	}
	items, err := s.store.GetAuctions(r.Context(), limit)
	if err != nil {
		http.Error(w, "failed to load auctions", http.StatusInternalServerError)
		return
	}
	var b strings.Builder
	b.WriteString("# CloudTape Live Dedicated Server Auctions\n\n")
	fmt.Fprintf(&b, "- Live inventory shown: **%d** servers (ephemeral auction stock; verify directly on provider before ordering)\n\n", len(items))
	if len(items) == 0 {
		b.WriteString("No live auctions currently indexed.\n")
	} else {
		writeCloudTapeOffersTable(&b, origin, prefix, items)
	}
	writeCloudTapeMarkdown(w, origin+prefix+"/auctions/", origin+prefix+"/auctions.md", b.String())
}

func (s *Server) serveMarkdownAlerts(w http.ResponseWriter, r *http.Request, lang string) {
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	q := r.URL.Query()
	limit := parseQueryInt(q.Get("limit"), 50)
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	items, err := s.store.GetRecentAlerts(r.Context(), q.Get("category"), q.Get("provider"), q.Get("region"), q.Get("event_type"), parseQueryFloatPtr(q.Get("max_usd")), limit, 0, parseQueryBool(q.Get("include_auctions")))
	if err != nil {
		http.Error(w, "failed to load alerts", http.StatusInternalServerError)
		return
	}
	var b strings.Builder
	b.WriteString("# CloudTape Price Drops & Restock Alerts\n\n")
	fmt.Fprintf(&b, "- Events shown: **%d** (original-currency deltas only; restocks double-confirmed)\n", len(items))
	fmt.Fprintf(&b, "- Subscribe via Atom: %s/atom.xml · RSS: %s/rss.xml\n\n", origin, origin)
	if len(items) == 0 {
		b.WriteString("No recent alerts recorded.\n")
	} else {
		b.WriteString("| Time (UTC) | Event | Provider | Offer | Region | Price | Stock | Link |\n")
		b.WriteString("| --- | --- | --- | --- | --- | ---: | --- | --- |\n")
		for _, e := range items {
			price := fmt.Sprintf("%s %.4g", e.Currency, e.NewPrice)
			if e.OldPrice != nil && *e.OldPrice != e.NewPrice {
				price = fmt.Sprintf("%s %.4g -> %.4g", e.Currency, *e.OldPrice, e.NewPrice)
			}
			fmt.Fprintf(&b, "| %s | %s | %s | %s | %s | %s | %s | %s |\n",
				e.RecordedAt.UTC().Format("2006-01-02 15:04"),
				mdCell(strings.ToUpper(e.EventType)),
				mdCell(e.ProviderName),
				mdCell(e.OfferTitle),
				mdCell(strings.ToUpper(e.Region)),
				mdCell(price),
				mdCell(e.NewStock),
				mdLink("Official", e.SourceURL),
			)
		}
	}
	writeCloudTapeMarkdown(w, origin+prefix+"/alerts/", origin+prefix+"/alerts.md", b.String())
}

func (s *Server) serveMarkdownProviders(w http.ResponseWriter, r *http.Request, lang string) {
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	providers, _, err := s.store.GetProvidersStatus(r.Context())
	if err != nil {
		http.Error(w, "failed to load providers", http.StatusInternalServerError)
		return
	}
	var b strings.Builder
	b.WriteString("# CloudTape Tracked Providers\n\n")
	b.WriteString("| Provider | Category | In Stock | Active Offers | Website | Markdown |\n")
	b.WriteString("| --- | --- | ---: | ---: | --- | --- |\n")
	for _, raw := range providers {
		if !raw.Enabled {
			continue
		}
		p := sanitizePublicProvider(raw)
		mdURL := fmt.Sprintf("%s%s/providers/%s.md", origin, prefix, p.Slug)
		fmt.Fprintf(&b, "| %s | %s | %d | %d | %s | [Offers](%s) |\n",
			mdCell(p.Name), mdCell(p.Category), p.InStockCount, p.ActiveCount, mdLink(p.WebsiteURL, p.WebsiteURL), mdURL)
	}
	writeCloudTapeMarkdown(w, origin+prefix+"/providers/", origin+prefix+"/providers.md", b.String())
}

func (s *Server) serveMarkdownProviderDetail(w http.ResponseWriter, r *http.Request, lang, slug string) {
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	providers, _, err := s.store.GetProvidersStatus(r.Context())
	if err != nil {
		http.Error(w, "failed to load providers", http.StatusInternalServerError)
		return
	}
	var found *model.ProviderStatus
	for i := range providers {
		if providers[i].Slug == slug && providers[i].Enabled {
			clean := sanitizePublicProvider(providers[i])
			found = &clean
			break
		}
	}
	if found == nil {
		http.NotFound(w, r)
		return
	}
	items, total, err := s.store.QueryOffers(r.Context(), db.OfferFilter{
		Provider: slug,
		Stock:    r.URL.Query().Get("stock"),
		GroupSKU: found.Category == model.CategoryVPS,
		Sort:     "price_asc",
		Limit:    80,
	})
	if err != nil {
		http.Error(w, "failed to load provider offers", http.StatusInternalServerError)
		return
	}

	var b strings.Builder
	fmt.Fprintf(&b, "# %s — CloudTape Live Offers\n\n", found.Name)
	fmt.Fprintf(&b, "- Category: `%s` · Verified in stock: **%d** / **%d** active\n", found.Category, found.InStockCount, found.ActiveCount)
	if found.WebsiteURL != "" {
		fmt.Fprintf(&b, "- Official website: %s\n", found.WebsiteURL)
	}
	fmt.Fprintf(&b, "- All providers: [Providers Markdown](%s%s/providers.md)\n\n", origin, prefix)
	if len(items) == 0 {
		b.WriteString("No active offers currently listed.\n")
	} else {
		fmt.Fprintf(&b, "## Offers (showing %d of %d)\n\n", len(items), total)
		writeCloudTapeOffersTable(&b, origin, prefix, items)
	}
	canonical := fmt.Sprintf("%s%s/providers/%s/", origin, prefix, slug)
	mdURL := fmt.Sprintf("%s%s/providers/%s.md", origin, prefix, slug)
	writeCloudTapeMarkdown(w, canonical, mdURL, b.String())
}

func (s *Server) serveMarkdownPlanByQuery(w http.ResponseWriter, r *http.Request, lang string) {
	id, err := strconv.ParseInt(strings.TrimSpace(r.URL.Query().Get("id")), 10, 64)
	if err != nil || id <= 0 {
		http.NotFound(w, r)
		return
	}
	offer, history, err := s.store.GetOfferByID(r.Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			http.NotFound(w, r)
			return
		}
		http.Error(w, "failed to load plan", http.StatusInternalServerError)
		return
	}
	s.renderMarkdownPlan(w, r, lang, offer, history)
}

func (s *Server) serveMarkdownPlanBySlug(w http.ResponseWriter, r *http.Request, lang, provider, slug string) {
	offer, history, err := s.store.GetOfferByProviderSlug(r.Context(), provider, slug)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			http.NotFound(w, r)
			return
		}
		http.Error(w, "failed to load plan", http.StatusInternalServerError)
		return
	}
	s.renderMarkdownPlan(w, r, lang, offer, history)
}

func (s *Server) renderMarkdownPlan(w http.ResponseWriter, r *http.Request, lang string, offer *model.Offer, history []model.OfferHistory) {
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	variants, _ := s.store.GetOfferVariants(r.Context(), offer)

	var b strings.Builder
	fmt.Fprintf(&b, "# %s (%s)\n\n", offer.Title, offer.ProviderName)
	fmt.Fprintf(&b, "- Category: `%s` / `%s` · Stock: **%s**\n", offer.Category, emptyDash(offer.SubCategory), offer.StockStatus)
	fmt.Fprintf(&b, "- Native price: **%s %.4g / %s**", offer.Currency, offer.PriceAmount, offer.BillingCycle)
	if offer.NormalizedMonthlyUSD != nil {
		fmt.Fprintf(&b, " (approx. `$%.2f/mo`)", *offer.NormalizedMonthlyUSD)
	}
	b.WriteString("\n")
	loc := offer.Datacenter
	if loc == "" {
		loc = strings.ToUpper(offer.Region)
	}
	fmt.Fprintf(&b, "- Region / DC: %s · Last seen: `%s`\n", emptyDash(loc), offer.LastSeenAt.UTC().Format(time.RFC3339))
	if offer.SourceURL != "" {
		fmt.Fprintf(&b, "- Official catalog URL: %s\n", offer.SourceURL)
	}
	if len(variants) > 1 {
		b.WriteString("\n## Variants & Regions\n\n")
		writeCloudTapeOffersTable(&b, origin, prefix, variants)
	}
	if len(history) > 0 {
		b.WriteString("\n## Recent Price & Stock Events\n\n")
		b.WriteString("| Time (UTC) | Event | Price | Stock |\n")
		b.WriteString("| --- | --- | ---: | --- |\n")
		limit := len(history)
		if limit > 20 {
			limit = 20
		}
		for _, h := range history[:limit] {
			price := fmt.Sprintf("%s %.4g", h.Currency, h.NewPrice)
			if h.OldPrice != nil && *h.OldPrice != h.NewPrice {
				price = fmt.Sprintf("%s %.4g -> %.4g", h.Currency, *h.OldPrice, h.NewPrice)
			}
			fmt.Fprintf(&b, "| %s | %s | %s | %s |\n",
				h.RecordedAt.UTC().Format("2006-01-02 15:04"), mdCell(h.EventType), mdCell(price), mdCell(h.NewStock))
		}
	}

	canonical := fmt.Sprintf("%s%s/plan/?id=%d", origin, prefix, offer.ID)
	mdURL := fmt.Sprintf("%s%s/plans/%s/%s.md", origin, prefix, offer.ProviderSlug, offer.Slug)
	writeCloudTapeMarkdown(w, canonical, mdURL, b.String())
}

func (s *Server) serveMarkdownRegion(w http.ResponseWriter, r *http.Request, lang, region string) {
	label, ok := validMarkdownRegions[region]
	if !ok {
		http.NotFound(w, r)
		return
	}
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	items, total, err := s.store.QueryOffers(r.Context(), db.OfferFilter{
		Region: region,
		Stock:  "in_stock",
		Sort:   "price_asc",
		Limit:  60,
	})
	if err != nil {
		http.Error(w, "failed to load region offers", http.StatusInternalServerError)
		return
	}
	var b strings.Builder
	fmt.Fprintf(&b, "# CloudTape %s (%s) In-Stock Offers\n\n", label, strings.ToUpper(region))
	fmt.Fprintf(&b, "- Showing **%d** of **%d** in-stock offers\n\n", len(items), total)
	if len(items) == 0 {
		b.WriteString("No in-stock offers currently tracked for this region.\n")
	} else {
		writeCloudTapeOffersTable(&b, origin, prefix, items)
	}
	writeCloudTapeMarkdown(w, fmt.Sprintf("%s%s/regions/%s/", origin, prefix, region), fmt.Sprintf("%s%s/regions/%s.md", origin, prefix, region), b.String())
}

func (s *Server) serveMarkdownCollections(w http.ResponseWriter, r *http.Request, lang string) {
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	var b strings.Builder
	b.WriteString("# CloudTape Curated Collections\n\n")
	for _, slug := range canonicalCollectionSlugs {
		fmt.Fprintf(&b, "- [%s](%s%s/collections/%s.md) (HTML: %s%s/collections/%s/)\n", slug, origin, prefix, slug, origin, prefix, slug)
	}
	writeCloudTapeMarkdown(w, origin+prefix+"/collections/", origin+prefix+"/collections.md", b.String())
}

func (s *Server) serveMarkdownCollectionDetail(w http.ResponseWriter, r *http.Request, lang, slug string) {
	max5 := 5.0
	max1 := 1.0
	min1GB := 1.0
	filters := map[string]db.OfferFilter{
		"budget-vps-under-5":    {Category: "vps", Stock: "in_stock", MaxUSD: &max5, ExcludeIPv6Only: true, GroupSKU: true, Sort: "price_asc", Limit: 40},
		"bandwagonhost-cn2-gia": {Category: "vps", Provider: "bandwagonhost", RouteOnly: true, Stock: "in_stock", Sort: "price_asc", Limit: 40},
		"japan-singapore-vps":   {Category: "vps", Region: "jp", Stock: "in_stock", ExcludeIPv6Only: true, GroupSKU: true, Sort: "price_asc", Limit: 40},
		"nvme-ecc-auctions":     {Category: "vps", Provider: "hetzner_auction", NVMeOnly: true, Stock: "in_stock", Sort: "price_asc", Limit: 40},
		"low-cost-llm-apis":     {Category: "ai", SubCategory: "llm-api", HideFree: true, Stock: "in_stock", Sort: "output_asc", Limit: 40},
		"spot-gpu-under-1":      {Category: "ai", SubCategory: "gpu-cloud", MaxUSD: &max1, Stock: "in_stock", Sort: "price_asc", Limit: 40},
		"asia-travel-esim":      {Category: "esim", Stock: "in_stock", MinDataGB: &min1GB, Sort: "unit_asc", Limit: 40},
		"cheap-domain-renewals": {Category: "cloud", SubCategory: "domain", Stock: "in_stock", Sort: "renewal_asc", Limit: 40},
	}
	flt, ok := filters[slug]
	if !ok {
		http.NotFound(w, r)
		return
	}
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	items, total, err := s.store.QueryOffers(r.Context(), flt)
	if err != nil {
		http.Error(w, "failed to load collection", http.StatusInternalServerError)
		return
	}
	var b strings.Builder
	fmt.Fprintf(&b, "# CloudTape Collection: %s\n\n", slug)
	fmt.Fprintf(&b, "- Showing **%d** of **%d** offers\n\n", len(items), total)
	if len(items) == 0 {
		b.WriteString("No matching in-stock offers right now.\n")
	} else {
		writeCloudTapeOffersTable(&b, origin, prefix, items)
	}
	writeCloudTapeMarkdown(w, fmt.Sprintf("%s%s/collections/%s/", origin, prefix, slug), fmt.Sprintf("%s%s/collections/%s.md", origin, prefix, slug), b.String())
}

func (s *Server) serveMarkdownAbout(w http.ResponseWriter, r *http.Request, lang string) {
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	body := fmt.Sprintf(`# About CloudTape

CloudTape (%s) is a read-only public price and restock index for VPS, dedicated server auctions, AI GPU/LLM APIs, global eSIMs, and domains.

## Methodology
- **Original-currency accounting**: Prices are stored in each provider's native currency; price-drop alerts trigger only from native-currency deltas, never FX drift.
- **Double-confirmed restocks**: Out-of-stock transitions and restocks are verified against official provider catalogs.
- **Read-only public index**: No checkout, no accounts, and no affiliate distortion. Verify final availability and pricing directly on the provider website.
`, origin)
	writeCloudTapeMarkdown(w, origin+prefix+"/about/", origin+prefix+"/about.md", body)
}

func (s *Server) serveMarkdownMCPGuide(w http.ResponseWriter, r *http.Request, lang string) {
	origin := s.publicOrigin(r)
	prefix := s.mdPrefix(lang)
	body := fmt.Sprintf(`# CloudTape MCP & Agent Integration Guide

- **Streamable HTTP MCP Endpoint**: `+"`%s/mcp`"+` (read-only, no API key required)
- **MCP Server Card**: %s/mcp/server-card
- **Markdown Content Negotiation**: Send `+"`Accept: text/markdown`"+` on any CloudTape page URL (e.g. %s/, %s/radar/, %s/providers/hetzner/, %s/auctions/) or append `+"`.md`"+` (e.g. %s/index.md, %s/providers/hetzner.md).
- **Discovery Files**: %s/llms.txt · %s/llms-full.txt · %s/atom.xml · %s/data/latest.json
`, origin, origin, origin, origin, origin, origin, origin, origin, origin, origin, origin, origin)
	writeCloudTapeMarkdown(w, origin+prefix+"/mcp-guide/", origin+prefix+"/mcp-guide.md", body)
}

func writeCloudTapeOffersTable(b *strings.Builder, origin, prefix string, items []model.Offer) {
	b.WriteString("| Provider | Plan | Region / DC | Native Price | Est. Monthly USD | Stock | Updated (UTC) | Links |\n")
	b.WriteString("| --- | --- | --- | ---: | ---: | --- | --- | --- |\n")
	for _, o := range items {
		loc := o.Datacenter
		if loc == "" {
			loc = strings.ToUpper(o.Region)
		}
		nativePrice := fmt.Sprintf("%s %.4g/%s", o.Currency, o.PriceAmount, o.BillingCycle)
		monthly := "-"
		if o.NormalizedMonthlyUSD != nil {
			monthly = fmt.Sprintf("$%.2f", *o.NormalizedMonthlyUSD)
		}
		links := mdLink("Official", o.SourceURL)
		if !o.IsEphemeral && o.Slug != "" {
			links = fmt.Sprintf("[Detail](%s%s/plans/%s/%s.md) · %s", origin, prefix, o.ProviderSlug, o.Slug, links)
		}
		fmt.Fprintf(b, "| %s | %s | %s | %s | %s | %s | %s | %s |\n",
			mdCell(o.ProviderName),
			mdCell(o.Title),
			mdCell(loc),
			mdCell(nativePrice),
			monthly,
			mdCell(o.StockStatus),
			o.LastSeenAt.UTC().Format("2006-01-02 15:04"),
			links,
		)
	}
}

func writeCloudTapeMarkdown(w http.ResponseWriter, canonicalURL, contentLocation, body string) {
	w.Header().Set("Content-Type", "text/markdown; charset=utf-8")
	w.Header().Set("Vary", "Accept")
	w.Header().Set("Cache-Control", "public, max-age=30")
	if canonicalURL != "" {
		w.Header().Set("Link", fmt.Sprintf("<%s>; rel=\"canonical\"", canonicalURL))
	}
	if contentLocation != "" {
		w.Header().Set("Content-Location", contentLocation)
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(body))
}

func mdCell(s string) string {
	s = strings.ReplaceAll(s, "\r\n", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	s = strings.ReplaceAll(s, "\r", " ")
	s = strings.ReplaceAll(s, "|", `\|`)
	s = strings.TrimSpace(s)
	if s == "" {
		return "-"
	}
	return s
}

func mdLink(label, rawURL string) string {
	if strings.HasPrefix(rawURL, "https://") || strings.HasPrefix(rawURL, "http://") {
		return fmt.Sprintf("[%s](%s)", mdCell(label), rawURL)
	}
	return "-"
}

func emptyDash(s string) string {
	if strings.TrimSpace(s) == "" {
		return "-"
	}
	return s
}
