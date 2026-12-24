package httpfetch

import (
	"bytes"
	"compress/gzip"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	DefaultMaxBytes = 12 * 1024 * 1024 // 12 MiB cap to protect 2C2G memory
	UserAgent       = "CloudTapeRadar/1.0 (+https://cloudtape.example.com; read-only public catalog)"
)

type RelayConfig struct {
	CFRelayURL        string
	CFRelaySecret     string
	VercelRelayURL    string
	VercelRelaySecret string
}

type Client struct {
	httpClient *http.Client
	relay      RelayConfig
	maxBytes   int64
}

type Response struct {
	StatusCode   int
	Body         []byte
	LastModified string
	ETag         string
	ContentType  string
	ViaRelay     string
}

func New(relay RelayConfig) *Client {
	transport := &http.Transport{
		MaxIdleConns:        10,
		MaxIdleConnsPerHost: 4,
		IdleConnTimeout:     45 * time.Second,
		DisableCompression:  false,
	}
	return &Client{
		httpClient: &http.Client{
			Timeout:   25 * time.Second,
			Transport: transport,
		},
		relay:    relay,
		maxBytes: DefaultMaxBytes,
	}
}

func (c *Client) Get(ctx context.Context, rawURL string, relayMode string, extraHeaders map[string]string) (*Response, error) {
	return c.Do(ctx, http.MethodGet, rawURL, nil, relayMode, extraHeaders)
}

func (c *Client) PostJSON(ctx context.Context, rawURL string, payload []byte, relayMode string, extraHeaders map[string]string) (*Response, error) {
	hdrs := map[string]string{"Content-Type": "application/json"}
	for k, v := range extraHeaders {
		hdrs[k] = v
	}
	return c.Do(ctx, http.MethodPost, rawURL, payload, relayMode, hdrs)
}

func (c *Client) Do(ctx context.Context, method, rawURL string, body []byte, relayMode string, extraHeaders map[string]string) (*Response, error) {
	targetURL := rawURL
	via := "direct"
	relaySecret := ""

	switch strings.ToLower(strings.TrimSpace(relayMode)) {
	case "cf_worker":
		if c.relay.CFRelayURL != "" {
			targetURL = buildRelayURL(c.relay.CFRelayURL, rawURL)
			relaySecret = c.relay.CFRelaySecret
			via = "cf_worker"
		}
	case "vercel":
		if c.relay.VercelRelayURL != "" {
			targetURL = buildRelayURL(c.relay.VercelRelayURL, rawURL)
			relaySecret = c.relay.VercelRelaySecret
			via = "vercel"
		}
	}

	var reader io.Reader
	if len(body) > 0 {
		reader = bytes.NewReader(body)
	}
	req, err := http.NewRequestWithContext(ctx, method, targetURL, reader)
	if err != nil {
		return nil, fmt.Errorf("build request: %w", err)
	}
	req.Header.Set("User-Agent", UserAgent)
	req.Header.Set("Accept", "application/json, text/markdown, text/plain, */*")
	req.Header.Set("Accept-Encoding", "gzip")
	for k, v := range extraHeaders {
		req.Header.Set(k, v)
	}
	if relaySecret != "" {
		req.Header.Set("X-Relay-Secret", relaySecret)
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("http %s %s (%s): %w", method, rawURL, via, err)
	}
	defer resp.Body.Close()

	var stream io.Reader = io.LimitReader(resp.Body, c.maxBytes+1)
	if strings.EqualFold(resp.Header.Get("Content-Encoding"), "gzip") {
		gz, gzErr := gzip.NewReader(stream)
		if gzErr == nil {
			defer gz.Close()
			stream = io.LimitReader(gz, c.maxBytes+1)
		}
	}

	data, err := io.ReadAll(stream)
	if err != nil {
		return nil, fmt.Errorf("read body %s: %w", rawURL, err)
	}
	if int64(len(data)) > c.maxBytes {
		return nil, fmt.Errorf("response exceeds %d byte cap: %s", c.maxBytes, rawURL)
	}

	return &Response{
		StatusCode:   resp.StatusCode,
		Body:         data,
		LastModified: resp.Header.Get("Last-Modified"),
		ETag:         resp.Header.Get("ETag"),
		ContentType:  resp.Header.Get("Content-Type"),
		ViaRelay:     via,
	}, nil
}

func buildRelayURL(baseRelay, target string) string {
	sep := "?"
	if strings.Contains(baseRelay, "?") {
		sep = "&"
	}
	return baseRelay + sep + "target=" + url.QueryEscape(target)
}

func Snippet(b []byte, maxLen int) string {
	s := strings.TrimSpace(string(b))
	s = strings.ReplaceAll(s, "\r", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	if len(s) > maxLen {
		return s[:maxLen] + "..."
	}
	return s
}
