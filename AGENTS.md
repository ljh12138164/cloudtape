# CloudTape Monorepo Guide & Coding Standards

## Architecture (Turborepo + pnpm Workspaces)
- `apps/api` (`@cloudtape/api`): Single Go binary serving the read-only JSON API, RSS 2.0 (`/rss.xml`), Atom 1.0 (`/atom.xml`, `/feed.atom`), `/llms.txt`, Streamable HTTP MCP server (`POST /mcp`, `GET /mcp/server-card`), serial staggered collector, and SMTP (`wneessen/go-mail`) alerts against PostgreSQL 18.
- `apps/web` (`@cloudtape/web`): Astro 5 static site (`output: "static"`) + React 19 interactive islands using unified Radix UI (`@radix-ui/react-select`, `@radix-ui/react-dropdown-menu`) + Lucide icons + self-hosted `@fontsource/inter` and `@fontsource/jetbrains-mono`. Served behind Nginx.
- `apps/relay` (`@cloudtape/relay`): Optional Cloudflare Worker allowlisted relay for China-blocked upstream catalogs (`X-Relay-Secret`).
- `deploy/`: Production ECS deployment bundle (`deploy/compose.yaml` + `deploy/server/deploy-cloudtape`, `cloudtape-deploy-gate`, `cloudtape-deploy.sudoers`, `cloud.ljhboard.cn.conf`, `test-release-packaging.py`). Production domain is `https://cloud.ljhboard.cn`. GitHub Actions packages the Go API image, static Astro `dist/`, and host Nginx vhost into `cloudtape-release.tar.gz` and syncs Nginx atomically under `/run/lock/ljhboard-nginx.lock`.

## Commands (run from repo root)
- `pnpm db:up`: Start dedicated low-memory PostgreSQL 18 container (`127.0.0.1:55433`).
- `pnpm dev`: Launch Go API (`:8090`) and Astro (`:4321`) together via Turborepo.
- `pnpm collect`: Run a single serial collection pass across enabled sources.
- `pnpm check`: Run `go vet ./...` and `astro check` via Turborepo.
- `pnpm test`: Run Go unit tests (`go test ./...`) via Turborepo.
- `pnpm build`: Build Go binary (`apps/api/bin/`) and 6-locale static Astro site (`apps/web/dist/`).

## Non-Negotiable Engineering Standards
1. **Strict Serial Collection**: Keep `SCHEDULER_MAX_CONCURRENCY=1` with inter-connector cooldowns and staggered boot offsets so 2C2G hosts stay flat on CPU/RAM. Never bypass CAPTCHAs, WAF challenges, or anti-bot gates.
2. **Original-Currency Accounting**: Store native currency (`USD`, `EUR`, etc.) and trigger price-drop/increase events strictly from original-currency deltas—never from FX drift. Restocks require double-confirmation.
3. **Public Surface Discipline**:
   - Do not expose internal collector status (`/status`) in public navigation, footer, or `sitemap.xml`.
   - Never include ephemeral auction IDs or broken routes in `sitemap.xml`.
   - Public MCP (`POST /mcp`) must stay strictly read-only, capped at 16 KiB body size, `Cache-Control: no-store`, `X-Robots-Tag: noindex`, with bounded DB read concurrency and short statement/context timeouts.
4. **Frontend UI & Localization**:
   - All 6 locales (`en`, `zh`, `ja`, `ko`, `es`, `de`) must stay in sync in `apps/web/src/i18n/dict.ts`. Do not hardcode raw English labels, status codes (`IN_STOCK`), or event slugs (`PRICE_DROP`) into localized UI.
   - Use unified Radix UI components in `apps/web/src/components/ui/`—never introduce raw browser `<select>` elements in application views. Keep SSR default values populated to prevent blank pre-hydration flashes.
   - Use unified typography (`Inter` + `JetBrains Mono` + cross-OS CJK fallback) and support all 3 theme modes (`light`, `system`, `dark`) via `data-theme` and `color-scheme`.
5. **Security & Repository Hygiene**:
   - Never commit `.env`, credentials, SMTP auth codes, relay secrets, or compiled binaries (`apps/api/bin/`, `*.exe`).
   - Keep `apps/api/go.mod`, `apps/api/Dockerfile`, and `.github/workflows/ci.yml` aligned on Go version and paths.
