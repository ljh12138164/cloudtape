package submit

import (
	"context"
	"net"
	"testing"
	"time"
)

func TestSSRFBlocksPrivateAndMetadataIPs(t *testing.T) {
	p := NewProber()
	badURLs := []string{
		"http://example.com/feed.json",
		"https://127.0.0.1/feed.json",
		"https://169.254.169.254/latest/meta-data/",
		"https://10.0.0.1/internal",
		"https://192.168.1.1/feed.json",
		"https://[::1]/feed.json",
		"https://localhost/feed.json",
		"https://metadata.internal/feed.json",
		"https://100.64.0.1/feed.json",
	}
	for _, raw := range badURLs {
		if _, _, err := p.ValidatePublicHTTPSURL(context.Background(), raw); err == nil {
			t.Fatalf("expected SSRF block for %q", raw)
		}
	}

	// DNS resolving to private IP must also be rejected
	p.lookup = func(ctx context.Context, host string) ([]net.IPAddr, error) {
		return []net.IPAddr{{IP: net.ParseIP("169.254.169.254")}}, nil
	}
	if _, _, err := p.ValidatePublicHTTPSURL(context.Background(), "https://evil.example/feed.json"); err == nil {
		t.Fatal("expected DNS rebinding / metadata IP to be blocked")
	}

	// Public IP passes validation
	p.lookup = func(ctx context.Context, host string) ([]net.IPAddr, error) {
		return []net.IPAddr{{IP: net.ParseIP("93.184.216.34")}}, nil
	}
	if _, ip, err := p.ValidatePublicHTTPSURL(context.Background(), "https://example.com/feed.json"); err != nil || ip.String() != "93.184.216.34" {
		t.Fatalf("expected public IP pass, got ip=%v err=%v", ip, err)
	}
}

func TestRateLimiter(t *testing.T) {
	p := NewProber()
	now := time.Now()
	h := HashIP("1.2.3.4")
	for i := 0; i < RateLimitPerHour; i++ {
		if !p.AllowIP(h, now) {
			t.Fatalf("request %d should be allowed", i)
		}
	}
	if p.AllowIP(h, now) {
		t.Fatal("request above hourly limit should be rejected")
	}
	if !p.AllowIP(h, now.Add(61*time.Minute)) {
		t.Fatal("request after window expiry should be allowed")
	}
}
