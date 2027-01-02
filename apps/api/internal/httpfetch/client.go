package httpfetch

import (
	"bytes"
	"compress/gzip"
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	DefaultMaxBytes   = 12 * 1024 * 1024 // 12 MiB cap to protect 2C2G memory
	DefaultRetryDelay = 1500 * time.Millisecond
	UserAgent         = "CloudTapeRadar/1.0 (+https://cloud.ljhboard.cn; read-only public catalog)"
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
	retryDelay time.Duration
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
	dialer := &net.Dialer{Timeout: 10 * time.Second, KeepAlive: 30 * time.Second}
	transport := &http.Transport{
		DialContext:           dialer.DialContext,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          10,
		MaxIdleConnsPerHost:   4,
		IdleConnTimeout:       45 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ResponseHeaderTimeout: 30 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
		DisableCompression:    false,
	}
	return &Client{
		httpClient: &http.Client{
			Timeout:   45 * time.Second,
			Transport: transport,
		},
		relay:      relay,
		maxBytes:   DefaultMaxBytes,
		retryDelay: DefaultRetryDelay,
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

	maxAttempts := 1
	// Retry once on pre-response transport failure for idempotent GET requests only.
	if method == http.MethodGet && len(body) == 0 {
		maxAttempts = 2
	}

	var resp *http.Response
	var err error
	for attempt := 1; attempt <= maxAttempts; attempt++ {
		var reader io.Reader
		if len(body) > 0 {
			reader = bytes.NewReader(body)
		}
		req, reqErr := http.NewRequestWithContext(ctx, method, targetURL, reader)
		if reqErr != nil {
			return nil, fmt.Errorf("build request: %w", reqErr)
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

		resp, err = c.httpClient.Do(req)
		if err == nil {
			break
		}
		if attempt == maxAttempts || ctx.Err() != nil {
			return nil, fmt.Errorf("http %s %s (%s): %w", method, rawURL, via, err)
		}
		if c.retryDelay > 0 {
			select {
			case <-ctx.Done():
				return nil, fmt.Errorf("http %s %s (%s): %w", method, rawURL, via, ctx.Err())
			case <-time.After(c.retryDelay):
			}
		}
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

// GetStream performs an HTTP GET (supporting relay + gzip) and streams the response body to fn
// without buffering the entire decompressed payload in memory.
func (c *Client) GetStream(
	ctx context.Context,
	rawURL string,
	relayMode string,
	extraHeaders map[string]string,
	maxDecompressedBytes int64,
	fn func(io.Reader, *Response) error,
) (*Response, error) {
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

	var resp *http.Response
	var err error
	for attempt := 1; attempt <= 2; attempt++ {
		req, reqErr := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
		if reqErr != nil {
			return nil, fmt.Errorf("build request: %w", reqErr)
		}
		req.Header.Set("User-Agent", UserAgent)
		req.Header.Set("Accept", "application/json, text/plain, */*")
		req.Header.Set("Accept-Encoding", "gzip")
		for k, v := range extraHeaders {
			req.Header.Set(k, v)
		}
		if relaySecret != "" {
			req.Header.Set("X-Relay-Secret", relaySecret)
		}
		resp, err = c.httpClient.Do(req)
		if err == nil {
			break
		}
		if attempt == 2 || ctx.Err() != nil {
			return nil, fmt.Errorf("http GET %s (%s): %w", rawURL, via, err)
		}
		if c.retryDelay > 0 {
			select {
			case <-ctx.Done():
				return nil, fmt.Errorf("http GET %s (%s): %w", rawURL, via, ctx.Err())
			case <-time.After(c.retryDelay):
			}
		}
	}
	defer resp.Body.Close()

	meta := &Response{
		StatusCode:   resp.StatusCode,
		LastModified: resp.Header.Get("Last-Modified"),
		ETag:         resp.Header.Get("ETag"),
		ContentType:  resp.Header.Get("Content-Type"),
		ViaRelay:     via,
	}

	var stream io.Reader = io.LimitReader(resp.Body, c.maxBytes)
	if strings.EqualFold(resp.Header.Get("Content-Encoding"), "gzip") {
		gz, gzErr := gzip.NewReader(stream)
		if gzErr == nil {
			defer gz.Close()
			stream = gz
		}
	}
	if maxDecompressedBytes > 0 {
		stream = io.LimitReader(stream, maxDecompressedBytes)
	}
	if fn != nil {
		if err := fn(stream, meta); err != nil {
			return meta, err
		}
	}
	return meta, nil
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
