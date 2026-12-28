package httpfetch

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

type flakyRoundTripper struct {
	attempts atomic.Int32
	failOnce bool
	base     http.RoundTripper
}

func (f *flakyRoundTripper) RoundTrip(req *http.Request) (*http.Response, error) {
	if n := f.attempts.Add(1); f.failOnce && n == 1 {
		return nil, errors.New("simulated transient dial timeout")
	}
	return f.base.RoundTrip(req)
}

func TestClientRetriesGETOnceOnTransportError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	defer srv.Close()

	rt := &flakyRoundTripper{failOnce: true, base: srv.Client().Transport}
	c := New(RelayConfig{})
	c.retryDelay = time.Millisecond
	c.httpClient = &http.Client{Timeout: 5 * time.Second, Transport: rt}

	resp, err := c.Get(context.Background(), srv.URL, "none", nil)
	if err != nil {
		t.Fatalf("expected retry to succeed, got error: %v", err)
	}
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
	if got := rt.attempts.Load(); got != 2 {
		t.Fatalf("expected 2 attempts, got %d", got)
	}
}

func TestClientDoesNotRetryHTTP429OrPOST(t *testing.T) {
	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer srv.Close()

	c := New(RelayConfig{})
	c.retryDelay = time.Millisecond
	c.httpClient = srv.Client()

	resp, err := c.Get(context.Background(), srv.URL, "none", nil)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if resp.StatusCode != http.StatusTooManyRequests || hits.Load() != 1 {
		t.Fatalf("expected single 429 response without retry, status=%d hits=%d", resp.StatusCode, hits.Load())
	}

	rt := &flakyRoundTripper{failOnce: true, base: srv.Client().Transport}
	c.httpClient = &http.Client{Timeout: 5 * time.Second, Transport: rt}
	if _, err := c.PostJSON(context.Background(), srv.URL, []byte(`{}`), "none", nil); err == nil {
		t.Fatalf("expected POST transport error without retry")
	}
	if rt.attempts.Load() != 1 {
		t.Fatalf("POST must not retry, got %d attempts", rt.attempts.Load())
	}
}
