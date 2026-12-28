package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"

	"cloudtape/internal/httpfetch"
)

var (
	nonSlugRe     = regexp.MustCompile(`[^a-z0-9]+`)
	diskTermRe    = regexp.MustCompile(`(?i)(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(tb|tib|gb|gib)\b`)
	cpuCoresRe    = regexp.MustCompile(`(?i)\b(\d+)\s*(?:-?\s*cores?|c\s*/\s*\d+t)\b`)
	wordSplitRe   = regexp.MustCompile(`[^a-z0-9]+`)
)

func parseTotalDiskGB(storage string) int {
	matches := diskTermRe.FindAllStringSubmatch(storage, -1)
	if len(matches) == 0 {
		return 0
	}
	var total float64
	for _, m := range matches {
		mult := 1.0
		if m[1] != "" {
			if n, err := strconv.Atoi(m[1]); err == nil && n > 0 {
				mult = float64(n)
			}
		}
		val, err := strconv.ParseFloat(m[2], 64)
		if err != nil || val <= 0 {
			continue
		}
		unit := strings.ToLower(m[3])
		if strings.HasPrefix(unit, "t") {
			val *= 1000.0
		}
		total += mult * val
	}
	return int(math.Round(total))
}

func parseCPUCores(cpu string) int {
	if m := cpuCoresRe.FindStringSubmatch(cpu); len(m) >= 2 {
		if n, err := strconv.Atoi(m[1]); err == nil && n > 0 && n <= 256 {
			return n
		}
	}
	return 0
}

func hasWordToken(s string, targets ...string) bool {
	parts := wordSplitRe.Split(s, -1)
	for _, p := range parts {
		for _, t := range targets {
			if p == t {
				return true
			}
		}
	}
	return false
}

func slugify(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = nonSlugRe.ReplaceAllString(s, "-")
	s = strings.Trim(s, "-")
	if len(s) > 96 {
		s = strings.TrimRight(s[:96], "-")
	}
	if s == "" {
		return "item"
	}
	return s
}

func ptrFloat(v float64) *float64 {
	r := math.Round(v*1000000) / 1000000
	return &r
}

func parseFloatAny(v any) float64 {
	switch x := v.(type) {
	case float64:
		return x
	case int:
		return float64(x)
	case string:
		s := strings.TrimSpace(strings.ReplaceAll(x, ",", ""))
		f, _ := strconv.ParseFloat(s, 64)
		return f
	default:
		return 0
	}
}

func politePause(ctx context.Context, d time.Duration) error {
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-time.After(d):
		return nil
	}
}

// normalizeRegion maps provider datacenter/country codes to CloudTape's canonical regions:
// us-west | us-east | eu | jp | sg | hk | au | global
func normalizeRegion(raw string) string {
	s := strings.ToLower(strings.TrimSpace(raw))
	switch {
	case strings.Contains(s, "lax") || strings.Contains(s, "los angeles") || strings.Contains(s, "sjc") ||
		strings.Contains(s, "san jose") || strings.Contains(s, "sea") || strings.Contains(s, "fremont") ||
		strings.Contains(s, "us-west") || strings.Contains(s, "us-southwest") || strings.Contains(s, "usca") || strings.Contains(s, "silicon") ||
		strings.Contains(s, "california") || strings.Contains(s, "oregon") || strings.Contains(s, "us-sea") ||
		strings.Contains(s, "vancouver") || strings.Contains(s, "cabc"):
		return "us-west"
	case strings.Contains(s, "us-east") || strings.Contains(s, "ewr") || strings.Contains(s, "iad") ||
		strings.Contains(s, "ord") || strings.Contains(s, "mia") || strings.Contains(s, "atl") ||
		strings.Contains(s, "dfw") || strings.Contains(s, "new york") || strings.Contains(s, "newark") ||
		strings.Contains(s, "ashburn") || strings.Contains(s, "virginia") || strings.Contains(s, "chicago") ||
		strings.Contains(s, "dallas") || strings.Contains(s, "bhs") || strings.Contains(s, "toronto") ||
		strings.Contains(s, "ca-central") || strings.Contains(s, "us-") || strings.Contains(s, "united states") ||
		hasWordToken(s, "us", "usa"):
		return "us-east"
	case strings.Contains(s, "nrt") || strings.Contains(s, "itm") || strings.Contains(s, "tokyo") ||
		strings.Contains(s, "osaka") || strings.Contains(s, "jp-") || strings.Contains(s, "jpos") ||
		strings.Contains(s, "jpty") || strings.Contains(s, "japan") || hasWordToken(s, "jp"):
		return "jp"
	case strings.Contains(s, "sgp") || strings.Contains(s, "sin") || strings.Contains(s, "singapore") ||
		(strings.Contains(s, "ap-south") && strings.Contains(s, "sg")) || hasWordToken(s, "sg"):
		return "sg"
	case strings.Contains(s, "hong kong") || strings.Contains(s, "hkhk") || hasWordToken(s, "hk"):
		return "hk"
	case strings.Contains(s, "syd") || strings.Contains(s, "mel") || strings.Contains(s, "sydney") ||
		strings.Contains(s, "ap-southeast") || strings.Contains(s, "australia") || strings.Contains(s, "oceania") || hasWordToken(s, "au"):
		return "au"
	case strings.Contains(s, "fra") || strings.Contains(s, "fsn") || strings.Contains(s, "nbg") ||
		strings.Contains(s, "hel") || strings.Contains(s, "ams") || strings.Contains(s, "lon") ||
		strings.Contains(s, "par") || strings.Contains(s, "gra") || strings.Contains(s, "rbx") ||
		strings.Contains(s, "sbg") || strings.Contains(s, "waw") || strings.Contains(s, "eu-") ||
		strings.Contains(s, "eunl") || strings.Contains(s, "germany") || strings.Contains(s, "finland") ||
		strings.Contains(s, "france") || strings.Contains(s, "italy") || strings.Contains(s, "spain") ||
		strings.Contains(s, "switzerland") || strings.Contains(s, "netherlands") || strings.Contains(s, "united kingdom") ||
		strings.Contains(s, "london") || strings.Contains(s, "europe") ||
		hasWordToken(s, "eu", "uk", "de", "fr", "gb", "fin"):
		return "eu"
	default:
		return "global"
	}
}

// FetchFXRates fetches zero-auth USD base exchange rates from Frankfurter (ECB) with open.er-api fallback.
func FetchFXRates(client *httpfetch.Client) func(ctx context.Context) (map[string]float64, string, error) {
	return func(ctx context.Context) (map[string]float64, string, error) {
		// 1. Frankfurter (ECB)
		if resp, err := client.Get(ctx, "https://api.frankfurter.dev/v1/latest?base=USD", "none", nil); err == nil && resp.StatusCode == 200 {
			var payload struct {
				Rates map[string]float64 `json:"rates"`
			}
			if json.Unmarshal(resp.Body, &payload) == nil && len(payload.Rates) > 0 {
				out := map[string]float64{"USD": 1.0}
				for _, cur := range []string{"EUR", "CNY", "GBP", "HKD", "JPY"} {
					if r := payload.Rates[cur]; r > 0 {
						out[cur] = 1.0 / r // rate_to_usd
					}
				}
				return out, "frankfurter.dev", nil
			}
		}

		// 2. Fallback: open.er-api.com
		resp, err := client.Get(ctx, "https://open.er-api.com/v6/latest/USD", "none", nil)
		if err != nil {
			return nil, "", err
		}
		if resp.StatusCode != 200 {
			return nil, "", fmt.Errorf("open.er-api HTTP %d", resp.StatusCode)
		}
		var payload struct {
			Rates map[string]float64 `json:"rates"`
		}
		if err := json.Unmarshal(resp.Body, &payload); err != nil {
			return nil, "", err
		}
		out := map[string]float64{"USD": 1.0}
		for _, cur := range []string{"EUR", "CNY", "GBP", "HKD", "JPY"} {
			if r := payload.Rates[cur]; r > 0 {
				out[cur] = 1.0 / r
			}
		}
		return out, "open.er-api.com", nil
	}
}
