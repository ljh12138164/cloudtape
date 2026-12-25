package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"cloudtape/internal/db"
	"cloudtape/internal/model"

	"github.com/jackc/pgx/v5"
)

const (
	mcpMaxBodyBytes = 16 * 1024
	mcpReadTimeout  = 2500 * time.Millisecond
)

var mcpSupportedProtocols = []string{"2025-11-25", "2025-06-18", "2025-03-26"}

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

func (s *Server) mcpServerCard(origin string) map[string]any {
	return map[string]any{
		"$schema":     "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
		"name":        "cloudtape/public-radar",
		"title":       "CloudTape",
		"version":     "1.0.0",
		"description": "Read-only real-time price and stock radar across VPS, dedicated server auctions, AI GPU/API, global eSIM, and domains.",
		"websiteUrl":  origin + "/mcp-guide/",
		"remotes": []map[string]any{
			{
				"type":                      "streamable-http",
				"url":                       origin + "/mcp",
				"supportedProtocolVersions": mcpSupportedProtocols,
			},
		},
	}
}

func (s *Server) handleMCPServerCard(w http.ResponseWriter, r *http.Request) {
	origin := s.publicOrigin(r)
	w.Header().Set("Content-Type", "application/mcp-server-card+json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(s.mcpServerCard(origin))
}

func (s *Server) handleMCP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex")

	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}

	body, err := io.ReadAll(io.LimitReader(r.Body, mcpMaxBodyBytes+1))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, rpcResponse{
			JSONRPC: "2.0",
			Error:   &rpcError{Code: -32700, Message: "failed to read request body"},
		})
		return
	}
	if len(body) > mcpMaxBodyBytes {
		writeJSON(w, http.StatusRequestEntityTooLarge, rpcResponse{
			JSONRPC: "2.0",
			Error:   &rpcError{Code: -32600, Message: "request body exceeds 16 KiB limit"},
		})
		return
	}

	var req rpcRequest
	if err := json.Unmarshal(body, &req); err != nil || req.JSONRPC != "2.0" || req.Method == "" {
		writeJSON(w, http.StatusBadRequest, rpcResponse{
			JSONRPC: "2.0",
			Error:   &rpcError{Code: -32600, Message: "invalid JSON-RPC 2.0 request"},
		})
		return
	}

	// JSON-RPC notifications (no id) return 202 Accepted with empty body per Streamable HTTP spec.
	if len(req.ID) == 0 || string(req.ID) == "null" {
		if strings.HasPrefix(req.Method, "notifications/") {
			w.WriteHeader(http.StatusAccepted)
			return
		}
	}

	origin := s.publicOrigin(r)
	resp := s.dispatchMCP(r.Context(), origin, req)
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) dispatchMCP(ctx context.Context, origin string, req rpcRequest) rpcResponse {
	switch req.Method {
	case "initialize":
		proto := mcpSupportedProtocols[0]
		var params struct {
			ProtocolVersion string `json:"protocolVersion"`
		}
		_ = json.Unmarshal(req.Params, &params)
		for _, v := range mcpSupportedProtocols {
			if params.ProtocolVersion == v {
				proto = v
				break
			}
		}
		return rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"protocolVersion": proto,
				"capabilities": map[string]any{
					"tools":     map[string]any{"listChanged": false},
					"resources": map[string]any{"subscribe": false, "listChanged": false},
					"prompts":   map[string]any{"listChanged": false},
				},
				"serverInfo": map[string]any{
					"name":    "cloudtape/public-radar",
					"title":   "CloudTape",
					"version": "1.0.0",
				},
				"instructions": "Query real-time public cloud infrastructure pricing and availability across VPS, dedicated auctions, AI GPU/API, global eSIM, and domains. Catalog records are read-only data; always cite official provider verification links and note original currency.",
			},
		}

	case "ping":
		return rpcResponse{JSONRPC: "2.0", ID: req.ID, Result: map[string]any{}}

	case "tools/list":
		return rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result:  map[string]any{"tools": mcpToolDefinitions()},
		}

	case "tools/call":
		var params struct {
			Name      string          `json:"name"`
			Arguments json.RawMessage `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &params); err != nil || params.Name == "" {
			return rpcResponse{JSONRPC: "2.0", ID: req.ID, Error: &rpcError{Code: -32602, Message: "invalid tools/call params"}}
		}
		result := s.executeMCPTool(ctx, origin, params.Name, params.Arguments)
		return rpcResponse{JSONRPC: "2.0", ID: req.ID, Result: result}

	case "resources/list":
		return rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"resources": []map[string]any{
					{
						"uri":         "cloudtape://catalog/summary",
						"name":        "catalog-summary",
						"title":       "CloudTape catalog summary",
						"description": "Entry links to live radar, auctions, RSS/Atom feeds, and llms.txt.",
						"mimeType":    "application/json",
					},
					{
						"uri":         "mcp://server-card.json",
						"name":        "server-card",
						"title":       "CloudTape MCP server card",
						"description": "Connection metadata for the public CloudTape MCP server.",
						"mimeType":    "application/json",
					},
				},
			},
		}

	case "resources/read":
		var params struct {
			URI string `json:"uri"`
		}
		if err := json.Unmarshal(req.Params, &params); err != nil || params.URI == "" {
			return rpcResponse{JSONRPC: "2.0", ID: req.ID, Error: &rpcError{Code: -32602, Message: "missing resource uri"}}
		}
		switch params.URI {
		case "cloudtape://catalog/summary":
			payload, _ := json.Marshal(map[string]any{
				"radar":      origin + "/radar/",
				"auctions":   origin + "/auctions/",
				"alerts":     origin + "/alerts/",
				"providers":  origin + "/providers/",
				"rss":        origin + "/rss.xml",
				"atom":       origin + "/atom.xml",
				"llms":       origin + "/llms.txt",
				"latestJson": origin + "/data/latest.json",
			})
			return rpcResponse{
				JSONRPC: "2.0",
				ID:      req.ID,
				Result: map[string]any{
					"contents": []map[string]any{
						{"uri": params.URI, "mimeType": "application/json", "text": string(payload)},
					},
				},
			}
		case "mcp://server-card.json":
			payload, _ := json.Marshal(s.mcpServerCard(origin))
			return rpcResponse{
				JSONRPC: "2.0",
				ID:      req.ID,
				Result: map[string]any{
					"contents": []map[string]any{
						{"uri": params.URI, "mimeType": "application/json", "text": string(payload)},
					},
				},
			}
		default:
			return rpcResponse{JSONRPC: "2.0", ID: req.ID, Error: &rpcError{Code: -32002, Message: "resource not found"}}
		}

	case "prompts/list":
		return rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"prompts": []map[string]any{
					{
						"name":        "compare_cloud_offers",
						"description": "Compare live VPS, dedicated server, AI GPU/API, eSIM, or domain offers for a workload and budget.",
						"arguments": []map[string]any{
							{"name": "category", "description": "vps | ai | esim | cloud", "required": true},
							{"name": "region", "description": "Optional canonical region: us-west, us-east, eu, jp, sg, hk", "required": false},
							{"name": "budgetUsd", "description": "Optional maximum budget in USD", "required": false},
						},
					},
				},
			},
		}

	case "prompts/get":
		var params struct {
			Name      string            `json:"name"`
			Arguments map[string]string `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &params); err != nil || params.Name != "compare_cloud_offers" {
			return rpcResponse{JSONRPC: "2.0", ID: req.ID, Error: &rpcError{Code: -32602, Message: "unknown prompt"}}
		}
		argJSON, _ := json.Marshal(params.Arguments)
		return rpcResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"description": "Compare live CloudTape offers and cite verification links.",
				"messages": []map[string]any{
					{
						"role": "user",
						"content": map[string]any{
							"type": "text",
							"text": fmt.Sprintf("Search and compare live in-stock cloud offers using CloudTape MCP tools for this request (data): %s. Report original currency pricing, unit value, billing cycle, and official provider verification URLs.", string(argJSON)),
						},
					},
				},
			},
		}

	default:
		return rpcResponse{JSONRPC: "2.0", ID: req.ID, Error: &rpcError{Code: -32601, Message: "method not found"}}
	}
}

func mcpToolAnnotations() map[string]any {
	return map[string]any{
		"readOnlyHint":    true,
		"destructiveHint": false,
		"idempotentHint":  true,
		"openWorldHint":   false,
	}
}

func mcpToolDefinitions() []map[string]any {
	ann := mcpToolAnnotations()
	return []map[string]any{
		{
			"name":        "search_offers",
			"description": "Search live cloud offers across VPS/dedicated servers, AI GPU/LLM APIs, global eSIM plans, and domains/cloud storage with structured hardware, pricing, and sorting filters.",
			"annotations": ann,
			"inputSchema": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"properties": map[string]any{
					"category":      map[string]any{"type": "string", "enum": []string{"vps", "ai", "esim", "cloud"}, "description": "Market channel"},
					"sub_category":  map[string]any{"type": "string", "enum": []string{"vps_only", "dedicated", "llm-api", "gpu-cloud", "domain", "infra"}, "description": "Optional sub-market"},
					"q":             map[string]any{"type": "string", "maxLength": 100, "description": "Keyword matching title, provider, datacenter, or specs (supports Chinese/English aliases & intents)"},
					"region":        map[string]any{"type": "string", "enum": []string{"us-west", "us-east", "eu", "jp", "sg", "hk", "au", "global"}},
					"provider":      map[string]any{"type": "string", "maxLength": 64, "description": "Provider slug, e.g. hetzner_auction, vultr, openrouter, porkbun, cloudflare_registrar"},
					"stock":         map[string]any{"type": "string", "enum": []string{"in_stock", "all"}, "default": "in_stock"},
					"billing_cycle": map[string]any{"type": "string", "enum": []string{"monthly", "quarterly", "semiannual", "annual"}},
					"max_usd":       map[string]any{"type": "number", "minimum": 0, "description": "Upper price cap in USD"},
					"min_cpu":       map[string]any{"type": "integer", "minimum": 1, "description": "Minimum vCPU / physical cores"},
					"min_ram_gb":    map[string]any{"type": "number", "minimum": 0, "description": "Minimum RAM in GB"},
					"min_disk_gb":   map[string]any{"type": "number", "minimum": 0, "description": "Minimum disk in GB"},
					"nvme_only":     map[string]any{"type": "boolean", "description": "Only NVMe SSD offers"},
					"route_only":    map[string]any{"type": "boolean", "description": "Only CN2/9929/optimized network routes"},
					"no_setup":      map[string]any{"type": "boolean", "description": "Zero one-time setup fee"},
					"exclude_ipv6":  map[string]any{"type": "boolean", "description": "Exclude IPv6-only plans without IPv4"},
					"group_sku":     map[string]any{"type": "boolean", "description": "Deduplicate multi-datacenter VPS plans by SKU"},
					"min_ctx_k":     map[string]any{"type": "integer", "minimum": 1, "description": "Minimum LLM context length in K tokens"},
					"open_weight":   map[string]any{"type": "boolean", "description": "Only open-weight LLM models"},
					"has_cache":     map[string]any{"type": "boolean", "description": "Only LLM models with prompt cache pricing"},
					"free_only":     map[string]any{"type": "boolean", "description": "Only free LLM tiers"},
					"hide_free":     map[string]any{"type": "boolean", "description": "Hide free LLM tiers"},
					"min_vram_gb":   map[string]any{"type": "number", "minimum": 0, "description": "Minimum GPU VRAM in GB"},
					"gpu_count":     map[string]any{"type": "integer", "minimum": 1, "description": "Exact GPU count (e.g. 1, 2, 4, 8)"},
					"min_data_gb":   map[string]any{"type": "number", "minimum": 0, "description": "Minimum eSIM data pack in GB"},
					"min_days":      map[string]any{"type": "integer", "minimum": 1, "description": "Minimum eSIM validity days"},
					"channel":       map[string]any{"type": "string", "enum": []string{"b2c", "b2b"}, "description": "eSIM retail (b2c) or wholesale (b2b) channel"},
					"sms_only":      map[string]any{"type": "boolean", "description": "Only eSIM plans supporting SMS"},
					"sort":          map[string]any{"type": "string", "enum": []string{"relevance", "price_asc", "price_desc", "unit_asc", "ram_desc", "disk_desc", "vram_desc", "output_asc", "input_asc", "ctx_desc", "renewal_asc", "tco3_asc", "updated_desc"}, "default": "price_asc"},
					"limit":         map[string]any{"type": "integer", "minimum": 1, "maximum": 20, "default": 10},
				},
			},
		},
		{
			"name":        "get_offer_detail",
			"description": "Get full structured specs and original-currency price/stock history for a specific offer by numeric id or provider+slug.",
			"annotations": ann,
			"inputSchema": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"properties": map[string]any{
					"id":       map[string]any{"type": "integer", "minimum": 1},
					"provider": map[string]any{"type": "string", "maxLength": 64},
					"slug":     map[string]any{"type": "string", "maxLength": 160},
				},
			},
		},
		{
			"name":        "list_auctions",
			"description": "List live Hetzner dedicated server auctions with optional NVMe, ECC, datacenter/CPU filter, and price-drop countdown.",
			"annotations": ann,
			"inputSchema": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"properties": map[string]any{
					"q":           map[string]any{"type": "string", "maxLength": 80, "description": "Filter by CPU model, datacenter (FSN1/HEL1/NBG1), or disk"},
					"nvme_only":   map[string]any{"type": "boolean", "default": false},
					"ecc_only":    map[string]any{"type": "boolean", "default": false},
					"min_ram_gb":  map[string]any{"type": "number", "minimum": 0},
					"min_disk_gb": map[string]any{"type": "number", "minimum": 0},
					"max_eur":     map[string]any{"type": "number", "minimum": 0},
					"limit":       map[string]any{"type": "integer", "minimum": 1, "maximum": 20, "default": 10},
				},
			},
		},
		{
			"name":        "list_alerts",
			"description": "List recent verified original-currency price drops, confirmed restocks, and newly listed plans.",
			"annotations": ann,
			"inputSchema": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"properties": map[string]any{
					"category":         map[string]any{"type": "string", "enum": []string{"vps", "ai", "esim", "cloud"}},
					"region":           map[string]any{"type": "string", "enum": []string{"us-west", "us-east", "eu", "jp", "sg", "hk", "au", "global"}},
					"provider":         map[string]any{"type": "string", "maxLength": 64},
					"event_type":       map[string]any{"type": "string", "enum": []string{"price_drop", "price_up", "price_rise", "restock", "new", "out_of_stock"}},
					"include_auctions": map[string]any{"type": "boolean", "default": false},
					"max_usd":          map[string]any{"type": "number", "minimum": 0},
					"limit":            map[string]any{"type": "integer", "minimum": 1, "maximum": 20, "default": 10},
					"offset":           map[string]any{"type": "integer", "minimum": 0, "default": 0},
				},
			},
		},
		{
			"name":        "list_providers",
			"description": "List tracked cloud infrastructure providers, their category, active offer count, in-stock count, and official URLs.",
			"annotations": ann,
			"inputSchema": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"properties": map[string]any{
					"category": map[string]any{"type": "string", "enum": []string{"vps", "ai", "esim", "cloud"}},
				},
			},
		},
		{
			"name":        "get_market_summary",
			"description": "Get overall CloudTape market totals across VPS, AI GPU/API, eSIM, and domains/cloud along with ECB FX rates.",
			"annotations": ann,
			"inputSchema": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"properties":           map[string]any{},
			},
		},
		{
			"name":        "compare_offers",
			"description": "Compare two to four distinct CloudTape offer IDs side by side with full specs, pricing, stock, and official links.",
			"annotations": ann,
			"inputSchema": map[string]any{
				"type":                 "object",
				"additionalProperties": false,
				"required":             []string{"ids"},
				"properties": map[string]any{
					"ids": map[string]any{
						"type":     "array",
						"minItems": 2,
						"maxItems": 4,
						"items":    map[string]any{"type": "integer", "minimum": 1},
					},
				},
			},
		},
	}
}

func mcpToolResult(data map[string]any) map[string]any {
	raw, _ := json.Marshal(data)
	return map[string]any{
		"structuredContent": data,
		"content": []map[string]any{
			{"type": "text", "text": string(raw)},
		},
	}
}

func mcpToolErr(msg string) map[string]any {
	return map[string]any{
		"isError": true,
		"content": []map[string]any{
			{"type": "text", "text": msg},
		},
	}
}

func (s *Server) executeMCPTool(ctx context.Context, origin, name string, rawArgs json.RawMessage) map[string]any {
	select {
	case s.mcpGate <- struct{}{}:
		defer func() { <-s.mcpGate }()
	default:
		return mcpToolErr("Public catalog is busy; retry shortly.")
	}

	readCtx, cancel := context.WithTimeout(ctx, mcpReadTimeout)
	defer cancel()

	switch name {
	case "search_offers":
		var args struct {
			Category     string   `json:"category"`
			SubCategory  string   `json:"sub_category"`
			Q            string   `json:"q"`
			Region       string   `json:"region"`
			Provider     string   `json:"provider"`
			Stock        string   `json:"stock"`
			BillingCycle string   `json:"billing_cycle"`
			MaxUSD       *float64 `json:"max_usd"`
			MinCPU       *int     `json:"min_cpu"`
			MinRAMGB     *float64 `json:"min_ram_gb"`
			MinDiskGB    *float64 `json:"min_disk_gb"`
			NVMeOnly     bool     `json:"nvme_only"`
			RouteOnly    bool     `json:"route_only"`
			NoSetup      bool     `json:"no_setup"`
			ExcludeIPv6  bool     `json:"exclude_ipv6"`
			GroupSKU     bool     `json:"group_sku"`
			MinCtxK      *int     `json:"min_ctx_k"`
			OpenWeight   bool     `json:"open_weight"`
			HasCache     bool     `json:"has_cache"`
			FreeOnly     bool     `json:"free_only"`
			HideFree     bool     `json:"hide_free"`
			MinVRAMGB    *float64 `json:"min_vram_gb"`
			GPUCount     *int     `json:"gpu_count"`
			MinDataGB    *float64 `json:"min_data_gb"`
			MinDays      *int     `json:"min_days"`
			Channel      string   `json:"channel"`
			SMSOnly      bool     `json:"sms_only"`
			Sort         string   `json:"sort"`
			Limit        int      `json:"limit"`
		}
		if len(rawArgs) > 0 {
			if err := json.Unmarshal(rawArgs, &args); err != nil {
				return mcpToolErr("Invalid arguments for search_offers.")
			}
		}
		if args.Stock == "" {
			args.Stock = "in_stock"
		}
		if args.Limit <= 0 || args.Limit > 20 {
			args.Limit = 10
		}
		if args.Sort == "" {
			if strings.TrimSpace(args.Q) != "" {
				args.Sort = "relevance"
			} else {
				args.Sort = "price_asc"
			}
		}
		items, total, err := s.store.QueryOffers(readCtx, db.OfferFilter{
			Category:        args.Category,
			SubCategory:     args.SubCategory,
			Query:           strings.TrimSpace(args.Q),
			Region:          args.Region,
			Provider:        args.Provider,
			Stock:           args.Stock,
			BillingCycle:    args.BillingCycle,
			MaxUSD:          args.MaxUSD,
			MinCPU:          args.MinCPU,
			MinRAMGB:        args.MinRAMGB,
			MinDiskGB:       args.MinDiskGB,
			NVMeOnly:        args.NVMeOnly,
			RouteOnly:       args.RouteOnly,
			NoSetupFee:      args.NoSetup,
			ExcludeIPv6Only: args.ExcludeIPv6,
			GroupSKU:        args.GroupSKU,
			MinCtxK:         args.MinCtxK,
			OpenWeightOnly:  args.OpenWeight,
			HasCacheOnly:    args.HasCache,
			FreeOnly:        args.FreeOnly,
			HideFree:        args.HideFree,
			MinVRAMGB:       args.MinVRAMGB,
			GPUCount:        args.GPUCount,
			MinDataGB:       args.MinDataGB,
			MinDays:         args.MinDays,
			ChannelType:     args.Channel,
			SMSOnly:         args.SMSOnly,
			Sort:            args.Sort,
			Limit:           args.Limit,
		})
		if err != nil {
			return mcpToolErr("Failed to query offers.")
		}
		out := make([]map[string]any, 0, len(items))
		for _, o := range items {
			out = append(out, presentMCPOffer(o, origin))
		}
		return mcpToolResult(map[string]any{
			"total": total,
			"count": len(out),
			"items": out,
		})

	case "get_offer_detail":
		var args struct {
			ID       int64  `json:"id"`
			Provider string `json:"provider"`
			Slug     string `json:"slug"`
		}
		if err := json.Unmarshal(rawArgs, &args); err != nil {
			return mcpToolErr("Invalid arguments for get_offer_detail.")
		}
		var (
			offer   *model.Offer
			history []model.OfferHistory
			err     error
		)
		if args.ID > 0 {
			offer, history, err = s.store.GetOfferByID(readCtx, args.ID)
		} else if args.Provider != "" && args.Slug != "" {
			offer, history, err = s.store.GetOfferByProviderSlug(readCtx, args.Provider, args.Slug)
		} else {
			return mcpToolErr("Provide either numeric id or provider + slug.")
		}
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return mcpToolResult(map[string]any{"offer": nil, "history": []any{}})
			}
			return mcpToolErr("Failed to load offer detail.")
		}
		variants, _ := s.store.GetOfferVariants(readCtx, offer)
		varOut := make([]map[string]any, 0, len(variants))
		for _, v := range variants {
			varOut = append(varOut, presentMCPOffer(v, origin))
		}
		return mcpToolResult(map[string]any{
			"offer":    presentMCPOffer(*offer, origin),
			"history":  history,
			"variants": varOut,
		})

	case "list_auctions":
		var args struct {
			Q         string   `json:"q"`
			NVMeOnly  bool     `json:"nvme_only"`
			ECCOnly   bool     `json:"ecc_only"`
			MinRAMGB  *float64 `json:"min_ram_gb"`
			MinDiskGB *float64 `json:"min_disk_gb"`
			MaxEUR    *float64 `json:"max_eur"`
			Limit     int      `json:"limit"`
		}
		if len(rawArgs) > 0 {
			if err := json.Unmarshal(rawArgs, &args); err != nil {
				return mcpToolErr("Invalid arguments for list_auctions.")
			}
		}
		if args.Limit <= 0 || args.Limit > 20 {
			args.Limit = 10
		}
		items, err := s.store.GetAuctions(readCtx, 250)
		if err != nil {
			return mcpToolErr("Failed to query live auctions.")
		}
		q := strings.ToLower(strings.TrimSpace(args.Q))
		out := make([]map[string]any, 0, args.Limit)
		for _, o := range items {
			if args.NVMeOnly {
				if v, _ := o.Specs["has_nvme"].(bool); !v {
					continue
				}
			}
			if args.ECCOnly {
				if v, _ := o.Specs["ecc"].(bool); !v {
					continue
				}
			}
			if args.MinRAMGB != nil && *args.MinRAMGB > 0 {
				if r, _ := o.Specs["ram_gb"].(float64); r < *args.MinRAMGB {
					continue
				}
			}
			if args.MinDiskGB != nil && *args.MinDiskGB > 0 {
				if d, _ := o.Specs["disk_gb"].(float64); d < *args.MinDiskGB {
					continue
				}
			}
			if args.MaxEUR != nil && o.PriceAmount > *args.MaxEUR {
				continue
			}
			if q != "" {
				hay := strings.ToLower(o.Title + " " + o.Datacenter + " " + fmt.Sprint(o.Specs["disk_summary"]))
				if !strings.Contains(hay, q) {
					continue
				}
			}
			out = append(out, presentMCPOffer(o, origin))
			if len(out) >= args.Limit {
				break
			}
		}
		return mcpToolResult(map[string]any{
			"count": len(out),
			"items": out,
		})

	case "list_alerts":
		var args struct {
			Category        string   `json:"category"`
			Region          string   `json:"region"`
			Provider        string   `json:"provider"`
			EventType       string   `json:"event_type"`
			IncludeAuctions bool     `json:"include_auctions"`
			MaxUSD          *float64 `json:"max_usd"`
			Limit           int      `json:"limit"`
			Offset          int      `json:"offset"`
		}
		if len(rawArgs) > 0 {
			if err := json.Unmarshal(rawArgs, &args); err != nil {
				return mcpToolErr("Invalid arguments for list_alerts.")
			}
		}
		if args.Limit <= 0 || args.Limit > 20 {
			args.Limit = 10
		}
		if args.Offset < 0 {
			args.Offset = 0
		}
		items, err := s.store.GetRecentAlerts(readCtx, args.Category, args.Provider, args.Region, args.EventType, args.MaxUSD, args.Limit, args.Offset, args.IncludeAuctions || args.Provider == "hetzner_auction")
		if err != nil {
			return mcpToolErr("Failed to query alerts.")
		}
		return mcpToolResult(map[string]any{
			"count": len(items),
			"items": items,
		})

	case "list_providers":
		var args struct {
			Category string `json:"category"`
		}
		if len(rawArgs) > 0 {
			_ = json.Unmarshal(rawArgs, &args)
		}
		providers, _, err := s.store.GetProvidersStatus(readCtx)
		if err != nil {
			return mcpToolErr("Failed to load providers.")
		}
		out := make([]map[string]any, 0, len(providers))
		for _, p := range providers {
			if !p.Enabled {
				continue
			}
			if args.Category != "" && p.Category != args.Category {
				continue
			}
			out = append(out, map[string]any{
				"slug":           p.Slug,
				"name":           p.Name,
				"category":       p.Category,
				"active_count":   p.ActiveCount,
				"in_stock_count": p.InStockCount,
				"website_url":    p.WebsiteURL,
				"cloudtape_url":  origin + "/providers/" + p.Slug + "/",
				"rss_url":        origin + "/rss.xml?provider=" + p.Slug,
				"notes":          p.Notes,
			})
		}
		return mcpToolResult(map[string]any{
			"count":     len(out),
			"providers": out,
		})

	case "get_market_summary":
		mode := fmt.Sprintf("serial (max=%d, gap=%ds)", s.cfg.MaxConcurrency, int(s.cfg.GapBetweenJobs.Seconds()))
		meta, err := s.store.GetMeta(readCtx, mode)
		if err != nil {
			return mcpToolErr("Failed to load market summary.")
		}
		return mcpToolResult(map[string]any{
			"total_offers":       meta.TotalOffers,
			"in_stock_offers":    meta.InStockOffers,
			"live_auctions":      meta.LiveAuctions,
			"recent_changes_24h": meta.RecentChanges,
			"fx_rates":           meta.FXRates,
			"categories":         meta.Categories,
			"radar_url":          origin + "/radar/",
			"rss_url":            origin + "/rss.xml",
		})

	case "compare_offers":
		var args struct {
			IDs []int64 `json:"ids"`
		}
		if err := json.Unmarshal(rawArgs, &args); err != nil || len(args.IDs) < 2 || len(args.IDs) > 4 {
			return mcpToolErr("Provide between 2 and 4 offer IDs.")
		}
		seen := map[int64]bool{}
		clean := make([]int64, 0, len(args.IDs))
		for _, id := range args.IDs {
			if id <= 0 || seen[id] {
				continue
			}
			seen[id] = true
			clean = append(clean, id)
		}
		if len(clean) < 2 {
			return mcpToolErr("Provide at least 2 distinct positive offer IDs.")
		}
		items, err := s.store.GetOffersByIDs(readCtx, clean)
		if err != nil {
			return mcpToolErr("Failed to load offers for comparison.")
		}
		out := make([]map[string]any, 0, len(items))
		idStrs := make([]string, 0, len(clean))
		for _, id := range clean {
			idStrs = append(idStrs, fmt.Sprintf("%d", id))
		}
		for _, o := range items {
			out = append(out, presentMCPOffer(o, origin))
		}
		return mcpToolResult(map[string]any{
			"count":       len(out),
			"items":       out,
			"compare_url": origin + "/compare/?ids=" + strings.Join(idStrs, ","),
		})

	default:
		return mcpToolErr("Unknown tool: " + name)
	}
}

func presentMCPOffer(o model.Offer, origin string) map[string]any {
	item := map[string]any{
		"id":                     o.ID,
		"provider_slug":          o.ProviderSlug,
		"provider_name":          o.ProviderName,
		"category":               o.Category,
		"sub_category":           o.SubCategory,
		"slug":                   o.Slug,
		"title":                  o.Title,
		"region":                 o.Region,
		"datacenter":             o.Datacenter,
		"currency":               o.Currency,
		"price_amount":           o.PriceAmount,
		"setup_fee":              o.SetupFee,
		"price_basis":            o.PriceBasis,
		"billing_cycle":          o.BillingCycle,
		"normalized_monthly_usd": o.NormalizedMonthlyUSD,
		"unit_metric_usd":        o.UnitMetricUSD,
		"unit_metric_label":      o.UnitMetricLabel,
		"stock_status":           o.StockStatus,
		"is_ephemeral":           o.IsEphemeral,
		"specs":                  o.Specs,
		"official_url":           o.SourceURL,
		"last_seen_at":           o.LastSeenAt,
	}
	if !o.IsEphemeral {
		item["cloudtape_url"] = fmt.Sprintf("%s/plan/?id=%d", origin, o.ID)
	} else {
		item["cloudtape_url"] = origin + "/auctions/"
	}
	return item
}
