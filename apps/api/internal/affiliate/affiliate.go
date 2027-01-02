package affiliate

import (
	"encoding/json"
	"net/url"
	"strings"
)

// Rule defines how a provider's outbound buy URL is rewritten when an approved
// affiliate program is configured via AFFILIATE_CONFIG_JSON.
type Rule struct {
	Enabled     bool   `json:"enabled"`
	Param       string `json:"param,omitempty"`
	Value       string `json:"value,omitempty"`
	UTMSource   string `json:"utm_source,omitempty"`
	URLTemplate string `json:"url_template,omitempty"` // optional template with {url} placeholder
}

// Rewriter maps provider slugs to optional affiliate URL rewriting rules.
type Rewriter struct {
	rules map[string]Rule
}

// NewFromJSON parses AFFILIATE_CONFIG_JSON. An empty string yields a no-op rewriter.
func NewFromJSON(raw string) (*Rewriter, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return &Rewriter{rules: map[string]Rule{}}, nil
	}
	var parsed map[string]Rule
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return nil, err
	}
	clean := make(map[string]Rule, len(parsed))
	for k, v := range parsed {
		slug := strings.ToLower(strings.TrimSpace(k))
		if slug != "" {
			clean[slug] = v
		}
	}
	return &Rewriter{rules: clean}, nil
}

// Rewrite returns (buyURL, isAffiliate). It never mutates non-HTTPS URLs and
// always falls back to (sourceURL, false) when disabled or unconfigured.
func (r *Rewriter) Rewrite(providerSlug, sourceURL string) (string, bool) {
	src := strings.TrimSpace(sourceURL)
	if r == nil || src == "" {
		return src, false
	}
	rule, ok := r.rules[strings.ToLower(strings.TrimSpace(providerSlug))]
	if !ok || !rule.Enabled {
		return src, false
	}
	parsed, err := url.Parse(src)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
		return src, false
	}

	if tpl := strings.TrimSpace(rule.URLTemplate); tpl != "" {
		if !strings.HasPrefix(tpl, "https://") {
			return src, false
		}
		if strings.Contains(tpl, "{pid}") {
			pid := strings.TrimSpace(parsed.Query().Get("pid"))
			if pid != "" {
				out := strings.ReplaceAll(tpl, "{pid}", url.QueryEscape(pid))
				out = strings.ReplaceAll(out, "{url}", url.QueryEscape(src))
				return out, true
			}
			// Degrade cleanly by removing any query key whose placeholder is {pid}
			tu, err := url.Parse(strings.ReplaceAll(tpl, "{url}", url.QueryEscape(src)))
			if err != nil {
				return src, false
			}
			tq := tu.Query()
			for k, vals := range tq {
				for _, v := range vals {
					if v == "{pid}" {
						tq.Del(k)
						break
					}
				}
			}
			tu.RawQuery = tq.Encode()
			return tu.String(), true
		}
		if strings.Contains(tpl, "{url}") {
			return strings.ReplaceAll(tpl, "{url}", url.QueryEscape(src)), true
		}
		return tpl, true
	}

	param := strings.TrimSpace(rule.Param)
	val := strings.TrimSpace(rule.Value)
	if param == "" || val == "" {
		return src, false
	}

	q := parsed.Query()
	if q.Get(param) == "" {
		q.Set(param, val)
	}
	if utm := strings.TrimSpace(rule.UTMSource); utm != "" && q.Get("utm_source") == "" {
		q.Set("utm_source", utm)
	}
	parsed.RawQuery = q.Encode()
	return parsed.String(), true
}
