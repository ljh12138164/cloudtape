package api

import (
	"context"
	"encoding/xml"
	"fmt"
	"net/http"
	"strings"
	"time"

	"cloudtape/internal/db"
)

type feedMeta struct {
	Title       string
	Description string
	Language    string
	SitePrefix  string
}

var feedLocaleMeta = map[string]feedMeta{
	"en": {
		Title:       "CloudTape — Live Price Drops & Restock Feed",
		Description: "Public cloud infrastructure price drops, verified restocks, and in-stock offers across VPS, dedicated auctions, AI GPU/API, eSIM, and domains.",
		Language:    "en",
		SitePrefix:  "",
	},
	"zh": {
		Title:       "CloudTape 云价带 — 实时降价与补货订阅",
		Description: "汇总 VPS、独服拍卖、AI 算力/API、全球 eSIM 与域名的原币降价、补货异动和现货报价。",
		Language:    "zh-CN",
		SitePrefix:  "/zh",
	},
	"ja": {
		Title:       "CloudTape — 値下げ・再入荷リアルタイムフィード",
		Description: "VPS、専用サーバ、AI GPU/API、海外 eSIM、ドメインの公開価格と在庫変動を配信します。",
		Language:    "ja",
		SitePrefix:  "/ja",
	},
	"ko": {
		Title:       "CloudTape — 실시간 가격 인하·재입고 피드",
		Description: "VPS, 단독서버 경매, AI GPU/API, 글로벌 eSIM, 도메인의 가격 인하와 재입고 소식을 제공합니다.",
		Language:    "ko",
		SitePrefix:  "/ko",
	},
	"es": {
		Title:       "CloudTape — Bajadas de precio y reposiciones",
		Description: "Cambios de precio y stock verificado en VPS, subastas dedicadas, IA GPU/API, eSIM y dominios.",
		Language:    "es",
		SitePrefix:  "/es",
	},
	"de": {
		Title:       "CloudTape — Live-Preissenkungen & Restocks",
		Description: "Verifizierte Preissenkungen und Bestandsmeldungen für VPS, Dedicated-Börse, KI-GPU/API, eSIM und Domains.",
		Language:    "de",
		SitePrefix:  "/de",
	},
}

type feedEntry struct {
	ID          string
	Title       string
	Link        string
	Description string
	Category    string
	PublishedAt time.Time
}

func (s *Server) collectFeedEntries(ctx context.Context, r *http.Request) ([]feedEntry, time.Time, feedMeta, error) {
	q := r.URL.Query()
	lang := strings.ToLower(strings.TrimSpace(q.Get("lang")))
	meta, ok := feedLocaleMeta[lang]
	if !ok {
		meta = feedLocaleMeta["en"]
	}
	category := strings.TrimSpace(q.Get("category"))
	if category == "all" {
		category = ""
	}
	provider := strings.TrimSpace(q.Get("provider"))
	region := strings.TrimSpace(q.Get("region"))
	if region == "all" {
		region = ""
	}
	maxUSD := parseQueryFloatPtr(q.Get("max_usd"))
	eventType := strings.TrimSpace(q.Get("event_type"))
	if eventType == "all" {
		eventType = ""
	}

	includeAuctions := parseQueryBool(q.Get("include_auctions"))
	events, err := s.store.GetRecentAlerts(ctx, category, provider, region, eventType, maxUSD, 50, 0, includeAuctions)
	if err != nil {
		return nil, time.Time{}, meta, err
	}

	origin := s.publicOrigin(r)
	entries := make([]feedEntry, 0, len(events)+12)
	for _, e := range events {
		priceText := fmt.Sprintf("%s %.4g", e.Currency, e.NewPrice)
		if e.OldPrice != nil && *e.OldPrice != e.NewPrice {
			priceText = fmt.Sprintf("%s %.4g -> %.4g", e.Currency, *e.OldPrice, e.NewPrice)
		}
		entries = append(entries, feedEntry{
			ID:          fmt.Sprintf("%s/alerts#%d", origin, e.ID),
			Title:       fmt.Sprintf("[%s] %s · %s (%s)", strings.ToUpper(e.EventType), e.ProviderName, e.OfferTitle, priceText),
			Link:        e.SourceURL,
			Description: fmt.Sprintf("Category: %s | Region: %s | Event: %s | Price: %s | Stock: %s", e.Category, strings.ToUpper(e.Region), e.EventType, priceText, e.NewStock),
			Category:    e.Category,
			PublishedAt: e.RecordedAt,
		})
	}

	// If no/few transition alerts exist yet and caller did not pin a specific event_type, supplement with in-stock offers
	if eventType == "" && len(entries) < 8 {
		offers, _, qErr := s.store.QueryOffers(ctx, db.OfferFilter{
			Category: category,
			Provider: provider,
			Region:   region,
			Stock:    "in_stock",
			MaxUSD:   maxUSD,
			Sort:     "updated_desc",
			Limit:    40,
		})
		if qErr == nil {
			added := 0
			for _, o := range offers {
				if !includeAuctions && provider == "" && o.ProviderSlug == "hetzner_auction" {
					continue
				}
				priceText := fmt.Sprintf("%s %.4g/%s", o.Currency, o.PriceAmount, o.BillingCycle)
				entries = append(entries, feedEntry{
					ID:          fmt.Sprintf("%s/plan?id=%d", origin, o.ID),
					Title:       fmt.Sprintf("[IN STOCK] %s · %s (%s)", o.ProviderName, o.Title, priceText),
					Link:        o.SourceURL,
					Description: fmt.Sprintf("Category: %s | Region: %s (%s) | Price: %s | Stock: %s", o.Category, strings.ToUpper(o.Region), o.Datacenter, priceText, o.StockStatus),
					Category:    o.Category,
					PublishedAt: o.LastSeenAt,
				})
				added++
				if added >= 25 {
					break
				}
			}
		}
	}

	updated := time.Now().UTC()
	if len(entries) > 0 {
		updated = entries[0].PublishedAt
	}
	return entries, updated, meta, nil
}

type rssDocument struct {
	XMLName xml.Name   `xml:"rss"`
	Version string     `xml:"version,attr"`
	AtomNS  string     `xml:"xmlns:atom,attr"`
	Channel rssChannel `xml:"channel"`
}

type rssChannel struct {
	Title         string       `xml:"title"`
	Link          string       `xml:"link"`
	AtomLink      rssAtomLink  `xml:"atom:link"`
	Description   string       `xml:"description"`
	Language      string       `xml:"language"`
	LastBuildDate string       `xml:"lastBuildDate"`
	TTL           int          `xml:"ttl"`
	Items         []rssItem    `xml:"item"`
}

type rssAtomLink struct {
	Href string `xml:"href,attr"`
	Rel  string `xml:"rel,attr"`
	Type string `xml:"type,attr"`
}

type rssGUID struct {
	IsPermaLink bool   `xml:"isPermaLink,attr"`
	Value       string `xml:",chardata"`
}

type rssItem struct {
	Title       string  `xml:"title"`
	Link        string  `xml:"link"`
	GUID        rssGUID `xml:"guid"`
	PubDate     string  `xml:"pubDate"`
	Category    string  `xml:"category,omitempty"`
	Description string  `xml:"description"`
}

func (s *Server) handleRSSFeed(w http.ResponseWriter, r *http.Request) {
	entries, updated, meta, err := s.collectFeedEntries(r.Context(), r)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}

	origin := s.publicOrigin(r)
	siteLink := origin + meta.SitePrefix + "/"
	if meta.SitePrefix == "" {
		siteLink = origin + "/"
	}
	selfURL := origin + r.URL.RequestURI()

	doc := rssDocument{
		Version: "2.0",
		AtomNS:  "http://www.w3.org/2005/Atom",
		Channel: rssChannel{
			Title:         meta.Title,
			Link:          siteLink,
			AtomLink:      rssAtomLink{Href: selfURL, Rel: "self", Type: "application/rss+xml"},
			Description:   meta.Description,
			Language:      meta.Language,
			LastBuildDate: updated.UTC().Format(time.RFC1123Z),
			TTL:           15,
		},
	}

	for _, e := range entries {
		doc.Channel.Items = append(doc.Channel.Items, rssItem{
			Title:       e.Title,
			Link:        e.Link,
			GUID:        rssGUID{IsPermaLink: false, Value: e.ID},
			PubDate:     e.PublishedAt.UTC().Format(time.RFC1123Z),
			Category:    e.Category,
			Description: e.Description,
		})
	}

	w.Header().Set("Content-Type", "application/rss+xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=60")
	_, _ = w.Write([]byte(xml.Header))
	_ = xml.NewEncoder(w).Encode(doc)
}

type atomAuthor struct {
	Name string `xml:"name"`
}

type atomFeed struct {
	XMLName  xml.Name    `xml:"http://www.w3.org/2005/Atom feed"`
	Title    string      `xml:"title"`
	Subtitle string      `xml:"subtitle"`
	ID       string      `xml:"id"`
	Updated  string      `xml:"updated"`
	Author   atomAuthor  `xml:"author"`
	Links    []atomLink  `xml:"link"`
	Entries  []atomEntry `xml:"entry"`
}

type atomLink struct {
	Href string `xml:"href,attr"`
	Rel  string `xml:"rel,attr,omitempty"`
	Type string `xml:"type,attr,omitempty"`
}

type atomEntry struct {
	Title   string   `xml:"title"`
	ID      string   `xml:"id"`
	Updated string   `xml:"updated"`
	Link    atomLink `xml:"link"`
	Summary string   `xml:"summary"`
}

func (s *Server) handleAtomFeed(w http.ResponseWriter, r *http.Request) {
	entries, updated, meta, err := s.collectFeedEntries(r.Context(), r)
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}

	origin := s.publicOrigin(r)
	siteLink := origin + meta.SitePrefix + "/"
	if meta.SitePrefix == "" {
		siteLink = origin + "/"
	}

	feed := atomFeed{
		Title:    meta.Title,
		Subtitle: meta.Description,
		ID:       origin + "/atom.xml",
		Updated:  updated.UTC().Format(time.RFC3339),
		Author:   atomAuthor{Name: "CloudTape"},
		Links: []atomLink{
			{Href: origin + r.URL.RequestURI(), Rel: "self", Type: "application/atom+xml"},
			{Href: siteLink, Rel: "alternate", Type: "text/html"},
		},
	}

	for _, e := range entries {
		feed.Entries = append(feed.Entries, atomEntry{
			Title:   e.Title,
			ID:      e.ID,
			Updated: e.PublishedAt.UTC().Format(time.RFC3339),
			Link:    atomLink{Href: e.Link, Rel: "alternate"},
			Summary: e.Description,
		})
	}

	w.Header().Set("Content-Type", "application/atom+xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=60")
	_, _ = w.Write([]byte(xml.Header))
	_ = xml.NewEncoder(w).Encode(feed)
}

func (s *Server) handleLLMsTxt(w http.ResponseWriter, r *http.Request) {
	origin := s.publicOrigin(r)
	mode := fmt.Sprintf("serial (max=%d, gap=%ds)", s.cfg.MaxConcurrency, int(s.cfg.GapBetweenJobs.Seconds()))
	meta, _ := s.store.GetMeta(r.Context(), mode)

	var b strings.Builder
	b.WriteString("# CloudTape\n\n")
	b.WriteString("> Public, read-only cloud infrastructure price and restock radar covering VPS & dedicated servers, AI GPU & LLM APIs, global eSIMs, and domains & cloud primitives.\n\n")
	if meta != nil {
		b.WriteString(fmt.Sprintf("- Tracked offers: %d (%d verified in stock, %d live dedicated auctions)\n", meta.TotalOffers, meta.InStockOffers, meta.LiveAuctions))
		for _, c := range meta.Categories {
			b.WriteString(fmt.Sprintf("  - %s: %d total / %d in stock (%d sources)\n", c.Category, c.TotalOffers, c.InStockCount, c.Providers))
		}
		b.WriteString("\n")
	}
	b.WriteString("## Pages\n")
	b.WriteString(fmt.Sprintf("- [Home](%s/)\n", origin))
	b.WriteString(fmt.Sprintf("- [Live Radar](%s/radar/)\n", origin))
	b.WriteString(fmt.Sprintf("- [Dedicated Auctions](%s/auctions/)\n", origin))
	b.WriteString(fmt.Sprintf("- [Curated Collections](%s/collections/)\n", origin))
	b.WriteString(fmt.Sprintf("- [Side-by-Side Compare](%s/compare/)\n", origin))
	b.WriteString(fmt.Sprintf("- [Price Drops & Alerts](%s/alerts/)\n", origin))
	b.WriteString(fmt.Sprintf("- [Providers Directory](%s/providers/)\n", origin))
	b.WriteString(fmt.Sprintf("- [About & Methodology](%s/about/)\n", origin))
	b.WriteString(fmt.Sprintf("- [MCP Guide](%s/mcp-guide/)\n\n", origin))

	b.WriteString("## Machine-Readable Endpoints\n")
	b.WriteString(fmt.Sprintf("- Markdown Views: Send `Accept: text/markdown` on any public page (or use `%s/index.md`, `%s/radar.md`, `%s/auctions.md`, `%s/alerts.md`, `%s/providers.md`, `%s/providers/{slug}.md`)\n", origin, origin, origin, origin, origin, origin))
	b.WriteString(fmt.Sprintf("- Full Catalog Index: %s/llms-full.txt (supports ?lang=en|zh|ja|ko|es|de)\n", origin))
	b.WriteString(fmt.Sprintf("- MCP Streamable HTTP: `%s/mcp` (read-only, no API key required)\n", origin))
	b.WriteString(fmt.Sprintf("- MCP Server Card: %s/mcp/server-card\n", origin))
	b.WriteString(fmt.Sprintf("- RSS 2.0 Feed: %s/rss.xml (supports ?category=&region=&provider=&event_type=&max_usd=&include_auctions=&lang=)\n", origin))
	b.WriteString(fmt.Sprintf("- Atom 1.0 Feed: %s/atom.xml (alias: /feed.atom)\n", origin))
	b.WriteString(fmt.Sprintf("- Latest JSON Snapshot: %s/data/latest.json\n", origin))
	b.WriteString(fmt.Sprintf("- Sitemap Index: %s/sitemap.xml\n", origin))

	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write([]byte(b.String()))
}

func (s *Server) handleLLMsFullTxt(w http.ResponseWriter, r *http.Request) {
	origin := s.publicOrigin(r)
	lang := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("lang")))
	metaInfo, ok := feedLocaleMeta[lang]
	if !ok {
		lang = "en"
		metaInfo = feedLocaleMeta["en"]
	}
	prefix := metaInfo.SitePrefix

	mode := fmt.Sprintf("serial (max=%d, gap=%ds)", s.cfg.MaxConcurrency, int(s.cfg.GapBetweenJobs.Seconds()))
	summary, _ := s.store.GetMeta(r.Context(), mode)
	providers, _, _ := s.store.GetProvidersStatus(r.Context())

	var b strings.Builder
	b.WriteString(fmt.Sprintf("# %s (Full Index)\n\n", metaInfo.Title))
	b.WriteString(fmt.Sprintf("> %s Summary guide: %s/llms.txt\n\n", metaInfo.Description, origin))
	if summary != nil {
		b.WriteString(fmt.Sprintf("- Total tracked: %d | Verified in stock: %d | Live auctions: %d\n\n", summary.TotalOffers, summary.InStockOffers, summary.LiveAuctions))
	}

	b.WriteString("## Curated Collections\n")
	for _, slug := range canonicalCollectionSlugs {
		b.WriteString(fmt.Sprintf("- %s%s/collections/%s/\n", origin, prefix, slug))
	}
	b.WriteString("\n## Providers\n")
	for _, p := range providers {
		if !p.Enabled {
			continue
		}
		b.WriteString(fmt.Sprintf("- [%s](%s%s/providers/%s/) (%s, %d/%d in stock) — %s\n", p.Name, origin, prefix, p.Slug, p.Category, p.InStockCount, p.ActiveCount, p.WebsiteURL))
	}

	min1GB := 1.0
	categories := []struct {
		title string
		flt   db.OfferFilter
	}{
		{"VPS & Dedicated (Lowest In-Stock IPv4, Grouped by SKU)", db.OfferFilter{Category: "vps", Stock: "in_stock", ExcludeIPv6Only: true, GroupSKU: true, Sort: "price_asc", Limit: 25}},
		{"LLM APIs (Lowest Output $/1M Tokens)", db.OfferFilter{Category: "ai", SubCategory: "llm-api", HideFree: true, Stock: "in_stock", Sort: "output_asc", Limit: 25}},
		{"Cloud GPUs (Lowest On-Demand Hourly)", db.OfferFilter{Category: "ai", SubCategory: "gpu-cloud", Stock: "in_stock", Sort: "price_asc", Limit: 25}},
		{"Global eSIM (>=1GB, Lowest $/GB)", db.OfferFilter{Category: "esim", Stock: "in_stock", MinDataGB: &min1GB, Sort: "unit_asc", Limit: 25}},
		{"Domains (Lowest Annual Renewal)", db.OfferFilter{Category: "cloud", SubCategory: "domain", Stock: "in_stock", Sort: "renewal_asc", Limit: 25}},
	}
	for _, cat := range categories {
		offers, _, err := s.store.QueryOffers(r.Context(), cat.flt)
		if err != nil || len(offers) == 0 {
			continue
		}
		b.WriteString(fmt.Sprintf("\n## %s\n", cat.title))
		for _, o := range offers {
			loc := o.Datacenter
			if loc == "" {
				loc = strings.ToUpper(o.Region)
			}
			link := o.SourceURL
			if !o.IsEphemeral {
				link = fmt.Sprintf("%s%s/plan/?id=%d", origin, prefix, o.ID)
			}
			b.WriteString(fmt.Sprintf("- [%s](%s) — %s | %s | %s %.4g (%s) | Official: %s\n", o.Title, link, o.ProviderName, loc, o.Currency, o.PriceAmount, o.BillingCycle, o.SourceURL))
		}
	}

	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write([]byte(b.String()))
}
