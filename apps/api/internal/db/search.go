package db

import (
	"regexp"
	"strconv"
	"strings"
	"unicode"
)

// SearchToken represents one parsed user keyword plus its alias expansions.
type SearchToken struct {
	Raw      string
	Patterns []string // lowercase substring patterns matched with ILIKE ANY
	Region   string   // optional canonical region shortcut (e.g., "jp")
	Fuzzy    bool     // whether pg_trgm word_similarity fallback applies
}

// ParsedSearch holds normalized tokens and lightweight structured intents extracted from Query.
type ParsedSearch struct {
	Raw          string
	ExactTLD     string
	Tokens       []SearchToken
	BoostCat     string // soft ranking boost for global search ("vps" | "ai" | "esim" | "cloud")
	BoostSubCat  string // soft ranking boost ("domain" | "llm-api" | "gpu-cloud" | "dedicated")
	InferredMax  *float64
	InferredRAM  *float64
	InferredCPU  *int
	InferredGPU  *int
	InferredData *float64
	InferredDays *int
	InferredCtxK *int
	WantNVMe     bool
	WantRoute    bool
	WantNoSetup  bool
	WantOpen     bool
	WantCache    bool
	WantSMS      bool
	WantFree     bool
	WantB2C      bool
	WantNoIPv6   bool
}

// Longest-first Chinese keywords so unspaced CJK queries like "搬瓦工日本" or "香港不限量" split cleanly.
var cjkDictionary = []string{
	"免安装费", "优化线路", "国内优化", "无安装费", "云存储", "大模型", "拍卖机", "大盘鸡",
	"物理独服", "裸金属", "法兰克福", "洛杉矶", "新加坡", "澳大利亚", "深度求索", "搬瓦工",
	"流量卡", "不限量", "纯ipv6", "不要ipv6", "支持缓存", "多模态", "克劳德", "物理机",
	"瓦工", "日本", "东京", "大阪", "香港", "台湾", "韩国", "泰国", "美国", "美西", "美东",
	"欧洲", "德国", "法国", "英国", "荷兰", "芬兰", "加拿大", "悉尼", "狮城", "纽约",
	"独服", "杜甫", "开源", "缓存", "免费", "短信", "域名", "显卡", "算力", "软银",
	"线路", "月付", "年付", "季付", "零售", "批发", "千问", "谷歌", "硅谷",
}

// Alias expansion dictionary: maps Chinese & shorthand terms to database English tokens.
var searchAliases = map[string][]string{
	// Providers
	"搬瓦工":   {"bandwagonhost", "bandwagon", "bwh"},
	"瓦工":    {"bandwagonhost", "bandwagon", "bwh"},
	"bwh":   {"bandwagonhost", "bwh"},
	"拍卖机":   {"hetzner", "auction", "sb-"},
	"大盘鸡":   {"hetzner", "auction", "hdd"},
	"hz":    {"hetzner"},
	"ovh":   {"ovh", "ovhcloud", "eco"},
	"linode": {"linode", "akamai"},
	"akamai": {"linode", "akamai"},
	"cf":    {"cloudflare"},
	"猪肉包":   {"porkbun"},
	"小猪":    {"porkbun"},
	// Regions / Cities
	"日本":   {"japan", "jp", "nrt", "tokyo", "osaka", "ap-northeast", "jpty", "jpos"},
	"东京":   {"tokyo", "nrt", "ap-northeast", "jpty", "japan"},
	"大阪":   {"osaka", "jpos", "japan"},
	"新加坡":  {"singapore", "sg", "sgp", "ap-south"},
	"狮城":   {"singapore", "sg", "sgp", "ap-south"},
	"香港":   {"hong kong", "hk", "hkhk"},
	"台湾":   {"taiwan", "tw"},
	"韩国":   {"korea", "kr"},
	"泰国":   {"thailand", "th"},
	"澳大利亚": {"australia", "au", "sydney", "ap-southeast"},
	"悉尼":   {"sydney", "australia", "ap-southeast"},
	"美国":   {"united states", "usa", "us-west", "us-east", "lax", "ewr", "usca", "usny"},
	"美西":   {"us-west", "lax", "los angeles", "fremont", "usca"},
	"洛杉矶":  {"los angeles", "lax", "usca"},
	"硅谷":   {"fremont", "us-west", "usca"},
	"美东":   {"us-east", "ewr", "new york", "usny", "bhs"},
	"纽约":   {"new york", "ewr", "usny"},
	"欧洲":   {"europe", "eu", "fra", "fsn1", "nbg1", "hel1", "gra", "rbx", "sbg", "eunl", "waw", "germany"},
	"德国":   {"germany", "fra", "fsn1", "nbg1", "eu-central"},
	"法兰克福": {"frankfurt", "fra", "eu-central"},
	"法国":   {"france", "gra", "rbx", "sbg"},
	"英国":   {"united kingdom", "uk", "lon", "london"},
	"荷兰":   {"netherlands", "amsterdam", "eunl"},
	"芬兰":   {"finland", "helsinki", "hel1"},
	"加拿大":  {"canada", "bhs", "cabc"},
	// Routes & Hardware
	"cn2":  {"cn2", "gia"},
	"gia":  {"cn2", "gia"},
	"9929": {"9929", "cmin2"},
	"软银":   {"softbank"},
	"独服":   {"dedicated", "auction", "bare-metal", "dedicated-eco"},
	"物理独服": {"dedicated", "auction", "bare-metal", "dedicated-eco"},
	"物理机":  {"dedicated", "auction", "bare-metal", "dedicated-eco"},
	"杜甫":   {"dedicated", "auction", "bare-metal", "dedicated-eco"},
	"裸金属":  {"dedicated", "auction", "bare-metal", "dedicated-eco"},
	// AI Models
	"深度求索": {"deepseek"},
	"千问":   {"qwen"},
	"克劳德":  {"claude"},
	"谷歌":   {"google", "gemini"},
	"多模态":  {"image", "vision", "audio"},
	"不限量":  {"unlimited"},
}

var aliasRegionMap = map[string]string{
	"日本": "jp", "东京": "jp", "大阪": "jp",
	"新加坡": "sg", "狮城": "sg",
	"香港": "hk",
	"美西": "us-west", "洛杉矶": "us-west", "硅谷": "us-west",
	"美东": "us-east", "纽约": "us-east",
	"欧洲": "eu", "德国": "eu", "法兰克福": "eu", "法国": "eu", "荷兰": "eu", "芬兰": "eu",
	"澳大利亚": "au", "悉尼": "au",
}

var (
	reBudget    = regexp.MustCompile(`^(?:<=?|<)?(?:\$|usd)?(\d+(?:\.\d+)?)(?:刀|美元|美金|usd|\$|元以下)?$`)
	reBudgetPfx = regexp.MustCompile(`^(?:<=?|<|\$|under)(\d+(?:\.\d+)?)(?:\$|usd|刀|美元)?$`)
	reRamGB     = regexp.MustCompile(`^(\d+(?:\.\d+)?)(?:g|gb)(?:内存|ram)?$`)
	reCPU       = regexp.MustCompile(`^(\d+)(?:c|核|vcpu|core|cores)$`)
	reGPUCount  = regexp.MustCompile(`^(\d+)(?:卡|x|gpu|gpus)$`)
	reDays      = regexp.MustCompile(`^(\d+)(?:天|日|d|days?)$`)
	reCtxK      = regexp.MustCompile(`^(\d+)k$`)
	reExactTLD  = regexp.MustCompile(`^\.[a-z0-9-]{2,16}$`)
	reBareTLD   = regexp.MustCompile(`^(?:com|net|org|io|dev|ai|xyz|co|app|me|cc|tv|gg|sh|top|vip|uk|de|jp|cn|cloud|site|online|tech|store|blog|info|biz|pro|page|link|work|life|run|fun|icu)$`)
)

func isCJK(r rune) bool {
	return unicode.Is(unicode.Han, r) || unicode.Is(unicode.Hiragana, r) || unicode.Is(unicode.Katakana, r) || unicode.Is(unicode.Hangul, r)
}

func tokenizeQuery(raw string) []string {
	s := strings.TrimSpace(strings.ToLower(raw))
	if s == "" {
		return nil
	}
	// Normalize common separators to spaces while keeping '.', '<', '=', '$', '-' inside tokens.
	var norm strings.Builder
	for _, r := range s {
		switch r {
		case '　', ',', '，', '、', ';', '；', '/', '|', '(', ')', '（', '）', '[', ']':
			norm.WriteRune(' ')
		default:
			norm.WriteRune(r)
		}
	}

	rawParts := strings.Fields(norm.String())
	var out []string
	for _, part := range rawParts {
		// Preserve compact numeric+CJK intent tokens like "5刀", "10美元", "2核", "8卡", "30天", "4g内存".
		if reBudget.MatchString(part) || reBudgetPfx.MatchString(part) || reRamGB.MatchString(part) || reCPU.MatchString(part) || reGPUCount.MatchString(part) || reDays.MatchString(part) {
			out = append(out, part)
			continue
		}
		// Split mixed CJK / ASCII boundaries (e.g., "搬瓦工cn2" -> "搬瓦工", "cn2"; "vultr日本2g" -> "vultr", "日本", "2g").
		chunks := splitCJKASCII(part)
		for _, ch := range chunks {
			if ch == "" {
				continue
			}
			runes := []rune(ch)
			if len(runes) > 0 && isCJK(runes[0]) {
				out = append(out, splitCJKDict(ch)...)
			} else {
				out = append(out, ch)
			}
		}
	}
	return out
}

func splitCJKASCII(s string) []string {
	var out []string
	var cur strings.Builder
	prevCJK := false
	hasPrev := false
	for _, r := range s {
		cjk := isCJK(r)
		if hasPrev && cjk != prevCJK {
			seg := cur.String()
			// Keep glued unit suffixes like "5" + "刀" / "2" + "核" / "8" + "卡" / "30" + "天" attached!
			if !prevCJK && cjk && isUnitSuffix(s, seg) {
				cur.WriteRune(r)
				continue
			}
			out = append(out, seg)
			cur.Reset()
		}
		cur.WriteRune(r)
		prevCJK = cjk
		hasPrev = true
	}
	if cur.Len() > 0 {
		out = append(out, cur.String())
	}
	return out
}

func isUnitSuffix(full, prefix string) bool {
	if len(prefix) == 0 {
		return false
	}
	last := prefix[len(prefix)-1]
	if last < '0' || last > '9' {
		return false
	}
	idx := strings.Index(full, prefix)
	if idx < 0 || idx+len(prefix) >= len(full) {
		return false
	}
	rest := full[idx+len(prefix):]
	for _, u := range []string{"刀", "美元", "美金", "核", "卡", "天", "日"} {
		if strings.HasPrefix(rest, u) {
			return true
		}
	}
	return false
}

func splitCJKDict(s string) []string {
	var out []string
	rem := s
	for len(rem) > 0 {
		matched := false
		for _, kw := range cjkDictionary {
			if strings.HasPrefix(rem, kw) {
				out = append(out, kw)
				rem = rem[len(kw):]
				matched = true
				break
			}
		}
		if !matched {
			// Take remaining unknown CJK sequence until next known dict word or end.
			runes := []rune(rem)
			end := 1
			for end < len(runes) {
				sub := string(runes[end:])
				hit := false
				for _, kw := range cjkDictionary {
					if strings.HasPrefix(sub, kw) {
						hit = true
						break
					}
				}
				if hit {
					break
				}
				end++
			}
			out = append(out, string(runes[:end]))
			rem = string(runes[end:])
		}
	}
	return out
}

// ParseSearchQuery parses raw query text into tokens, alias expansions, and optional structured intents.
func ParseSearchQuery(raw, category, subCategory string) ParsedSearch {
	trimmed := strings.TrimSpace(raw)
	ps := ParsedSearch{Raw: trimmed}
	if trimmed == "" {
		return ps
	}

	rawTokens := tokenizeQuery(trimmed)
	if len(rawTokens) == 0 {
		return ps
	}

	// Quick pre-scan for domain/eSIM/GPU/LLM context hints inside the query itself.
	hasEsimHint := category == "esim"
	hasGPUHint := subCategory == "gpu-cloud"
	hasLLMHint := subCategory == "llm-api"
	hasDomainHint := subCategory == "domain"
	for _, tk := range rawTokens {
		switch tk {
		case "esim", "流量卡", "流量":
			hasEsimHint = true
			ps.BoostCat = "esim"
		case "gpu", "显卡", "算力", "vram", "显存", "4090", "5090", "h100", "h200", "a100", "b200", "l40s", "a6000":
			hasGPUHint = true
			ps.BoostCat = "ai"
			ps.BoostSubCat = "gpu-cloud"
		case "llm", "大模型", "api", "deepseek", "claude", "gpt", "gemini", "qwen", "llama", "openrouter", "deepinfra":
			hasLLMHint = true
			ps.BoostCat = "ai"
			ps.BoostSubCat = "llm-api"
		case "域名", "后缀", "domain", "porkbun":
			hasDomainHint = true
			ps.BoostCat = "cloud"
			ps.BoostSubCat = "domain"
		case "vps", "独服", "物理独服", "杜甫", "拍卖机", "搬瓦工", "瓦工", "vultr", "linode", "hetzner":
			if ps.BoostCat == "" {
				ps.BoostCat = "vps"
			}
		}
		if reExactTLD.MatchString(tk) {
			hasDomainHint = true
			ps.ExactTLD = tk
			ps.BoostCat = "cloud"
			ps.BoostSubCat = "domain"
		}
	}
	if len(rawTokens) == 1 && reBareTLD.MatchString(rawTokens[0]) {
		ps.ExactTLD = "." + rawTokens[0]
	}

	seenTok := map[string]bool{}
	for _, tk := range rawTokens {
		if tk == "" {
			continue
		}

		// Category noise words when paired with other concrete terms (e.g., "com 域名" or "日本 vps").
		if len(rawTokens) > 1 {
			switch tk {
			case "域名", "后缀", "domain", "vps", "大模型", "显卡", "算力", "流量卡", "esim", "便宜", "推荐", "报价", "有货", "现货":
				continue
			}
		}

		// Structured boolean intents.
		switch tk {
		case "免安装费", "无安装费", "nosetup":
			ps.WantNoSetup = true
			continue
		case "优化线路", "国内优化", "线路机":
			ps.WantRoute = true
			continue
		case "开源", "openweight":
			ps.WantOpen = true
			continue
		case "缓存", "支持缓存":
			ps.WantCache = true
			continue
		case "短信":
			ps.WantSMS = true
			continue
		case "免费":
			ps.WantFree = true
			continue
		case "零售":
			ps.WantB2C = true
			continue
		case "不要ipv6", "含ipv4", "带ipv4":
			ps.WantNoIPv6 = true
			continue
		}

		// Price budget: "5刀", "$5", "<5", "under10", "10美元" (avoid catching plain numbers like "4090" or "9929").
		if strings.ContainsAny(tk, "$<") || strings.HasSuffix(tk, "刀") || strings.HasSuffix(tk, "美元") || strings.HasSuffix(tk, "美金") || strings.HasSuffix(tk, "usd") || strings.HasPrefix(tk, "under") {
			if m := reBudgetPfx.FindStringSubmatch(tk); len(m) == 2 {
				if v, err := strconv.ParseFloat(m[1], 64); err == nil && v > 0 {
					ps.InferredMax = &v
					continue
				}
			}
			if m := reBudget.FindStringSubmatch(tk); len(m) == 2 {
				if v, err := strconv.ParseFloat(m[1], 64); err == nil && v > 0 {
					ps.InferredMax = &v
					continue
				}
			}
		}

		// CPU cores: "2核", "4vcpu"
		if m := reCPU.FindStringSubmatch(tk); len(m) == 2 {
			if v, err := strconv.Atoi(m[1]); err == nil && v > 0 && v <= 256 {
				ps.InferredCPU = &v
				continue
			}
		}

		// GPU count: "8卡", "4x"
		if m := reGPUCount.FindStringSubmatch(tk); len(m) == 2 && (hasGPUHint || strings.HasSuffix(tk, "卡") || strings.HasSuffix(tk, "gpu") || strings.HasSuffix(tk, "gpus")) {
			if v, err := strconv.Atoi(m[1]); err == nil && v >= 1 && v <= 16 {
				ps.InferredGPU = &v
				continue
			}
		}

		// Days: "7天", "30天"
		if m := reDays.FindStringSubmatch(tk); len(m) == 2 && (hasEsimHint || strings.HasSuffix(tk, "天") || strings.HasSuffix(tk, "日")) {
			if v, err := strconv.Atoi(m[1]); err == nil && v >= 1 && v <= 365 {
				ps.InferredDays = &v
				continue
			}
		}

		// Context length: "128k", "200k"
		if m := reCtxK.FindStringSubmatch(tk); len(m) == 2 && hasLLMHint {
			if v, err := strconv.Atoi(m[1]); err == nil && v >= 8 {
				ps.InferredCtxK = &v
				continue
			}
		}

		// Memory / Data / VRAM: "2g", "4gb", "64gb" (skip "5g" on eSIM since "5G" is network speed!).
		if m := reRamGB.FindStringSubmatch(tk); len(m) == 2 {
			if v, err := strconv.ParseFloat(m[1], 64); err == nil && v > 0 {
				if hasEsimHint {
					if tk != "5g" && tk != "4g" {
						ps.InferredData = &v
						continue
					}
				} else if hasGPUHint {
					ps.InferredRAM = nil // VRAM handled below
					// Keep 24g/48g/80g as text or VRAM? Only infer VRAM if >= 12.
					if v >= 12 {
						// Treated as MinVRAMGB in QueryOffers when gpu context is active.
						ps.InferredRAM = &v
						continue
					}
				} else if !hasLLMHint && !hasDomainHint && tk != "5g" && tk != "4g" {
					ps.InferredRAM = &v
					continue
				}
			}
		}

		if tk == "nvme" && len(rawTokens) > 1 {
			ps.WantNVMe = true
			continue
		}

		// If bare TLD accompanied by "域名" (e.g., "com 域名"), upgrade exact TLD & search ".com".
		if hasDomainHint && reBareTLD.MatchString(tk) {
			ps.ExactTLD = "." + tk
			tk = "." + tk
		}

		if seenTok[tk] {
			continue
		}
		seenTok[tk] = true

		patterns := []string{tk}
		if al, ok := searchAliases[tk]; ok {
			patterns = append([]string{}, al...)
			// Also include raw ASCII token if it wasn't pure CJK so original matches still hit.
			if len([]rune(tk)) > 0 && !isCJK([]rune(tk)[0]) {
				patterns = append(patterns, tk)
			}
		}
		// Dedupe patterns
		uniq := make([]string, 0, len(patterns))
		seenPat := map[string]bool{}
		for _, p := range patterns {
			if p != "" && !seenPat[p] {
				seenPat[p] = true
				uniq = append(uniq, "%"+p+"%")
			}
		}

		fuzzy := len(tk) >= 4 && !strings.HasPrefix(tk, ".") && !hasAnyCJK(tk)
		ps.Tokens = append(ps.Tokens, SearchToken{
			Raw:      tk,
			Patterns: uniq,
			Region:   aliasRegionMap[tk],
			Fuzzy:    fuzzy,
		})
	}

	return ps
}

func hasAnyCJK(s string) bool {
	for _, r := range s {
		if isCJK(r) {
			return true
		}
	}
	return false
}
