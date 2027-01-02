package submit

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	MaxBodyBytes     = 1 << 20 // 1 MiB
	ProbeTimeout     = 10 * time.Second
	MaxConcurrency   = 2
	RateLimitPerHour = 5
)

var (
	ErrUnsafeURL   = errors.New("only public HTTPS URLs are allowed")
	ErrRateLimited = errors.New("too many submissions from this IP; please retry later")
)

type SubmissionInput struct {
	ProviderName        string `json:"provider_name"`
	WebsiteURL          string `json:"website_url"`
	Category            string `json:"category"`
	FeedType            string `json:"feed_type"`
	FeedURL             string `json:"feed_url"`
	ContactEmail        string `json:"contact_email"`
	AffiliateProgramURL string `json:"affiliate_program_url"`
	Notes               string `json:"notes"`
}

type ProbeResult struct {
	OK           bool     `json:"ok"`
	HTTPStatus   int      `json:"http_status"`
	FeedType     string   `json:"feed_type"`
	OfferCount   int      `json:"offer_count"`
	SampleTitles []string `json:"sample_titles,omitempty"`
	Warnings     []string `json:"warnings,omitempty"`
	Error        string   `json:"error,omitempty"`
}

type MerchantFeedV1 struct {
	Provider string `json:"provider"`
	Currency string `json:"currency"`
	Offers   []struct {
		Title        string  `json:"title"`
		Category     string  `json:"category"`
		Region       string  `json:"region"`
		Price        float64 `json:"price"`
		BillingCycle string  `json:"billing_cycle"`
		StockStatus  string  `json:"stock_status"`
		URL          string  `json:"url"`
	} `json:"offers"`
}

// SchemaJSON returns the open merchant-json v1 JSON Schema + example payload.
func SchemaJSON() map[string]any {
	return map[string]any{
		"$schema":     "https://json-schema.org/draft/2020-12/schema",
		"title":       "CloudTape Merchant Feed v1",
		"description": "Public zero-auth HTTPS JSON feed format for cloud/VPS/GPU/eSIM/domain providers to self-submit pricing.",
		"type":        "object",
		"required":    []string{"provider", "currency", "offers"},
		"properties": map[string]any{
			"provider": map[string]any{"type": "string", "minLength": 2, "maxLength": 80},
			"currency": map[string]any{"type": "string", "enum": []string{"USD", "EUR", "CNY", "GBP", "HKD"}},
			"offers": map[string]any{
				"type": "array",
				"items": map[string]any{
					"type":     "object",
					"required": []string{"title", "category", "price", "billing_cycle", "url"},
					"properties": map[string]any{
						"title":         map[string]any{"type": "string"},
						"category":      map[string]any{"type": "string", "enum": []string{"vps", "ai", "esim", "cloud"}},
						"region":        map[string]any{"type": "string"},
						"price":         map[string]any{"type": "number", "minimum": 0},
						"billing_cycle": map[string]any{"type": "string", "enum": []string{"monthly", "hourly", "annual", "quarterly", "one_time", "per_1m"}},
						"stock_status":  map[string]any{"type": "string", "enum": []string{"in_stock", "low_stock", "out_of_stock", "unknown"}},
						"url":           map[string]any{"type": "string", "format": "uri"},
					},
				},
			},
		},
		"example": map[string]any{
			"provider": "Example Cloud",
			"currency": "USD",
			"offers": []map[string]any{
				{
					"title":         "Starter 2 vCPU / 4 GB NVMe",
					"category":      "vps",
					"region":        "us-west",
					"price":         6.0,
					"billing_cycle": "monthly",
					"stock_status":  "in_stock",
					"url":           "https://example.com/plans/starter-4g",
				},
			},
		},
	}
}

type Prober struct {
	sem     chan struct{}
	mu      sync.Mutex
	hits    map[string][]time.Time
	lookup  func(ctx context.Context, host string) ([]net.IPAddr, error)
}

func NewProber() *Prober {
	return &Prober{
		sem:    make(chan struct{}, MaxConcurrency),
		hits:   make(map[string][]time.Time),
		lookup: net.DefaultResolver.LookupIPAddr,
	}
}

func HashIP(ip string) string {
	sum := sha256.Sum256([]byte(strings.TrimSpace(ip)))
	return hex.EncodeToString(sum[:16])
}

func (p *Prober) AllowIP(ipHash string, now time.Time) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	cutoff := now.Add(-1 * time.Hour)
	prev := p.hits[ipHash]
	kept := prev[:0]
	for _, ts := range prev {
		if ts.After(cutoff) {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= RateLimitPerHour {
		p.hits[ipHash] = kept
		return false
	}
	p.hits[ipHash] = append(kept, now)
	return true
}

func IsPublicIP(ip net.IP) bool {
	if ip == nil {
		return false
	}
	addr, ok := netip.AddrFromSlice(ip)
	if !ok {
		return false
	}
	addr = addr.Unmap()
	if addr.IsLoopback() || addr.IsPrivate() || addr.IsLinkLocalUnicast() ||
		addr.IsLinkLocalMulticast() || addr.IsMulticast() || addr.IsUnspecified() {
		return false
	}
	// Block CGNAT 100.64.0.0/10 and documentation/benchmark ranges
	if addr.Is4() {
		b := addr.As4()
		if b[0] == 100 && b[1] >= 64 && b[1] <= 127 {
			return false
		}
		if b[0] == 0 || b[0] >= 240 {
			return false
		}
	}
	return true
}

// ValidatePublicHTTPSURL checks scheme, host, and resolves DNS to verify all IPs are public.
func (p *Prober) ValidatePublicHTTPSURL(ctx context.Context, rawURL string) (*url.URL, net.IP, error) {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil || u.Scheme != "https" || u.Hostname() == "" {
		return nil, nil, ErrUnsafeURL
	}
	host := strings.ToLower(u.Hostname())
	if host == "localhost" || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return nil, nil, ErrUnsafeURL
	}
	if literal := net.ParseIP(host); literal != nil {
		if !IsPublicIP(literal) {
			return nil, nil, ErrUnsafeURL
		}
		return u, literal, nil
	}
	addrs, err := p.lookup(ctx, host)
	if err != nil || len(addrs) == 0 {
		return nil, nil, fmt.Errorf("resolve host %q: %w", host, err)
	}
	var chosen net.IP
	for _, a := range addrs {
		if !IsPublicIP(a.IP) {
			return nil, nil, ErrUnsafeURL
		}
		if chosen == nil {
			chosen = a.IP
		}
	}
	return u, chosen, nil
}

func ValidateInput(in *SubmissionInput) error {
	in.ProviderName = strings.TrimSpace(in.ProviderName)
	in.WebsiteURL = strings.TrimSpace(in.WebsiteURL)
	in.Category = strings.ToLower(strings.TrimSpace(in.Category))
	in.FeedType = strings.ToLower(strings.TrimSpace(in.FeedType))
	in.FeedURL = strings.TrimSpace(in.FeedURL)
	in.ContactEmail = strings.TrimSpace(in.ContactEmail)
	in.AffiliateProgramURL = strings.TrimSpace(in.AffiliateProgramURL)
	in.Notes = strings.TrimSpace(in.Notes)

	if len(in.ProviderName) < 2 || len(in.ProviderName) > 80 {
		return errors.New("provider_name must be 2–80 characters")
	}
	switch in.Category {
	case "vps", "ai", "esim", "cloud":
	default:
		return errors.New("category must be one of vps, ai, esim, cloud")
	}
	switch in.FeedType {
	case "merchant_json", "public_api", "pricing_page":
	default:
		return errors.New("feed_type must be merchant_json, public_api, or pricing_page")
	}
	if !strings.Contains(in.ContactEmail, "@") || len(in.ContactEmail) > 120 {
		return errors.New("valid contact_email is required")
	}
	if len(in.Notes) > 800 {
		in.Notes = in.Notes[:800]
	}
	return nil
}

// Probe performs an SSRF-safe live HTTPS fetch and validates the feed payload.
func (p *Prober) Probe(ctx context.Context, feedURL, feedType string) ProbeResult {
	res := ProbeResult{FeedType: feedType}
	parsed, pinnedIP, err := p.ValidatePublicHTTPSURL(ctx, feedURL)
	if err != nil {
		res.Error = err.Error()
		return res
	}

	select {
	case p.sem <- struct{}{}:
		defer func() { <-p.sem }()
	case <-ctx.Done():
		res.Error = "probe cancelled"
		return res
	}

	port := parsed.Port()
	if port == "" {
		port = "443"
	}
	pinnedAddr := net.JoinHostPort(pinnedIP.String(), port)
	dialer := &net.Dialer{Timeout: 5 * time.Second}
	transport := &http.Transport{
		DialContext: func(dctx context.Context, network, _ string) (net.Conn, error) {
			return dialer.DialContext(dctx, network, pinnedAddr)
		},
	}
	client := &http.Client{
		Timeout:   ProbeTimeout,
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse // never follow redirects blindly in SSRF probe
		},
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, parsed.String(), nil)
	if err != nil {
		res.Error = err.Error()
		return res
	}
	req.Header.Set("User-Agent", "CloudTape-Submission-Prober/1.0 (+https://cloud.ljhboard.cn)")
	req.Header.Set("Accept", "application/json, text/plain, */*")

	resp, err := client.Do(req)
	if err != nil {
		res.Error = fmt.Sprintf("fetch failed: %v", err)
		return res
	}
	defer resp.Body.Close()
	res.HTTPStatus = resp.StatusCode
	if resp.StatusCode != http.StatusOK {
		res.Error = fmt.Sprintf("upstream returned HTTP %d", resp.StatusCode)
		return res
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, MaxBodyBytes))
	if err != nil {
		res.Error = "failed to read response body"
		return res
	}

	if feedType == "merchant_json" {
		var feed MerchantFeedV1
		if err := json.Unmarshal(body, &feed); err != nil {
			res.Error = fmt.Sprintf("invalid merchant-json payload: %v", err)
			return res
		}
		if strings.TrimSpace(feed.Provider) == "" {
			res.Warnings = append(res.Warnings, "missing top-level provider field")
		}
		validCount := 0
		for _, o := range feed.Offers {
			if strings.TrimSpace(o.Title) != "" && o.Price >= 0 && strings.HasPrefix(o.URL, "https://") {
				validCount++
				if len(res.SampleTitles) < 5 {
					res.SampleTitles = append(res.SampleTitles, strings.TrimSpace(o.Title))
				}
			}
		}
		res.OfferCount = validCount
		if validCount == 0 {
			res.Error = "merchant-json parsed but contained 0 valid offers (require title, price>=0, https url)"
			return res
		}
		res.OK = true
		return res
	}

	// public_api or pricing_page: verify non-empty body (and JSON validity for public_api)
	if feedType == "public_api" {
		if !json.Valid(body) {
			res.Error = "public_api endpoint did not return valid JSON"
			return res
		}
	}
	if len(bytesTrimSpace(body)) < 20 {
		res.Error = "response body too short"
		return res
	}
	res.OK = true
	return res
}

func bytesTrimSpace(b []byte) []byte {
	return []byte(strings.TrimSpace(string(b)))
}
