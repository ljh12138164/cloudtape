# CloudTape (云价带)

Live, verifiable cloud infrastructure price & restock radar covering 4 markets in one Swiss Exchange Tape interface:
1. **VPS & Dedicated** (Hetzner Auction + Regular, Akamai Linode, Vultr, OVHcloud Eco, BandwagonHost)
2. **AI GPU & Inference API** (OpenRouter, DeepInfra, Shadeform 13-Cloud GPU, RunPod)
3. **Global eSIM** (eSIM Access 3,200+ plans, Airalo popular destinations)
4. **Domains & Cloud Infra** (Porkbun ICANN TLDs, Linode DB/Storage, Cloudflare R2 & D1)

## Monorepo Layout (Turborepo + pnpm)
```text
cloudtape/
├── apps/
│   ├── api/     # Go API, serial staggered collector, RSS 2.0 / Atom, Streamable HTTP MCP, SMTP alerts
│   ├── web/     # Astro 5 static frontend (6 locales), Radix UI + Lucide components, Nginx config
│   └── relay/   # Optional allowlisted Cloudflare Worker relay for CN-blocked upstreams
├── .github/workflows/ci.yml
├── AGENTS.md
├── docker-compose.yml
├── package.json
├── pnpm-workspace.yaml
└── turbo.json
```

## Quick Start (Local)
```powershell
cp .env.example .env
pnpm install
pnpm db:up

# Optional: run one serial collection pass
pnpm collect

# Run Go API (:8090) and Astro (:4321) together via Turborepo
pnpm dev
```

## Verification Commands
```powershell
pnpm check   # go vet + astro check
pnpm test    # go test ./...
pnpm build   # Go binary + 168-page static Astro dist
```

## Endpoints (`https://cloud.ljhboard.cn`)
- **Web**: `/` (Homepage), `/radar` (Full filter radar), `/auctions`, `/collections` & `/collections/:slug` (Curated shortlists), `/compare` (Side-by-side compare + Markdown export), `/alerts` (RSS/Atom builder), `/providers`, `/regions/:region`, `/about`, `/mcp-guide` (MCP setup guide) — prefixed by `/zh`, `/ja`, `/ko`, `/es`, `/de` with automatic browser language detection and `⌘K` quick search.
- **Feeds & SEO/GEO**: `/rss.xml`, `/atom.xml`, `/feed.atom`, `/llms.txt`, `/llms-full.txt`, `/data/latest.json`, `/sitemap.xml` (sitemap index + `/sitemap-{lang}.xml`), `/indexnow-key.txt`, `/og/og-{en,zh}.png`.
- **MCP (Streamable HTTP, read-only, no key)**: `POST /mcp` (7 tools incl. `compare_offers`), `GET /mcp/server-card`.

## Email Alerting (QQ Mail / 163 / Gmail / Generic SMTP)
Configure `SMTP_*` and `ALERT_TO_EMAILS` in `.env`, then test:
```powershell
cd apps/api
go run ./cmd/cloudtape test-mail
```
