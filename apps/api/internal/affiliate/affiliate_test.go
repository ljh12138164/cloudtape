package affiliate

import (
	"strings"
	"testing"
)

func TestRewriterEmptyAndDisabled(t *testing.T) {
	rw, err := NewFromJSON("")
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	u, aff := rw.Rewrite("vultr", "https://www.vultr.com/pricing/")
	if aff || u != "https://www.vultr.com/pricing/" {
		t.Fatalf("expected passthrough, got %q aff=%v", u, aff)
	}

	rw2, err := NewFromJSON(`{"vultr":{"enabled":false,"param":"ref","value":"123"}}`)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	u, aff = rw2.Rewrite("vultr", "https://www.vultr.com/pricing/")
	if aff || u != "https://www.vultr.com/pricing/" {
		t.Fatalf("disabled rule should passthrough, got %q aff=%v", u, aff)
	}
}

func TestRewriterParamAndTemplate(t *testing.T) {
	rw, err := NewFromJSON(`{
		"vultr": {"enabled": true, "param": "ref", "value": "99999", "utm_source": "cloudtape"},
		"bandwagonhost": {"enabled": true, "url_template": "https://bwh81.net/aff.php?aff=777&url={url}"}
	}`)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}

	u, aff := rw.Rewrite("vultr", "https://www.vultr.com/pricing/?plan=vc2")
	if !aff || !strings.Contains(u, "ref=99999") || !strings.Contains(u, "plan=vc2") || !strings.Contains(u, "utm_source=cloudtape") {
		t.Fatalf("unexpected vultr rewrite: %q aff=%v", u, aff)
	}

	// Non-HTTPS URLs must never be rewritten
	u, aff = rw.Rewrite("vultr", "http://www.vultr.com/pricing/")
	if aff || u != "http://www.vultr.com/pricing/" {
		t.Fatalf("http url should not rewrite, got %q aff=%v", u, aff)
	}

	// Template mode
	u, aff = rw.Rewrite("bandwagonhost", "https://bwh81.net/vps-hosting.php")
	if !aff || !strings.HasPrefix(u, "https://bwh81.net/aff.php?aff=777&url=https%3A%2F%2F") {
		t.Fatalf("unexpected template rewrite: %q aff=%v", u, aff)
	}
}

func TestRewriterBandwagonPIDTemplate(t *testing.T) {
	rw, err := NewFromJSON(`{"bandwagonhost":{"enabled":true,"url_template":"https://bwh81.net/aff.php?aff=87114&pid={pid}"}}`)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}

	u, aff := rw.Rewrite("bandwagonhost", "https://bwh81.net/cart.php?a=add&pid=45&billingcycle=annually&configoption%5B10%5D=39")
	if !aff || u != "https://bwh81.net/aff.php?aff=87114&pid=45" {
		t.Fatalf("unexpected pid rewrite: %q aff=%v", u, aff)
	}

	u, aff = rw.Rewrite("bandwagonhost", "https://bwh81.net/vps-hosting.php")
	if !aff || u != "https://bwh81.net/aff.php?aff=87114" {
		t.Fatalf("unexpected fallback rewrite without pid: %q aff=%v", u, aff)
	}
}
