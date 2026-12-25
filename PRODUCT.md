# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary users are Chinese and global independent developers, self-hosters, and cost-conscious VPS / dedicated server buyers comparing live availability, renewal/setup TCO, datacenters, network routes, and restock timing across mainstream providers (Vultr, Akamai Linode, BandwagonHost, Hetzner Auction & Dedicated, OVH Eco). Secondary audiences visit for LLM API token pricing, cloud GPU hourly rates, travel eSIM plans, and domain registration/renewal totals.

## Product Purpose
CloudTape (云价带) tracks live cloud infrastructure prices, inventory, and price/restock deltas in one read-only, zero-login radar so buyers avoid fake lowest prices (such as IPv6-only traps, B2B wholesale eSIM rates, or hidden setup/annual-lock fees) and spot real restocks and price drops quickly. Success means visitors can trust the displayed price and stock state on first glance, narrow down VPS/dedicated candidates without friction, compare plans side by side, and subscribe via RSS/Atom or query via read-only MCP.

## Positioning
Original-currency accounting (native USD/EUR deltas only, never false FX-drift alerts) combined with SKU-grouped VPS availability, transparent TCO/setup/IPv4/cycle-lock signals, Hetzner Dutch-auction tracking separated from global restock feeds, and zero-key machine-readable outputs (`llms.txt`, `latest.json`, RSS/Atom, Streamable HTTP MCP).

## Operating Context
- Public web site deployed at `https://cloud.ljhboard.cn` behind Nginx, serving Astro 5 static builds hydrated against a lightweight Go API + PostgreSQL 18 on a 2C2G Alibaba Cloud ECS host.
- Strict serial collection (`SCHEDULER_MAX_CONCURRENCY=1`) with restock double-confirmation.
- Used during real purchasing windows (checking stock before buying, comparing 2–4 plans side by side, copying Markdown tables for forum/team notes, or feeding live prices into AI coding agents via MCP).

## Capabilities and Constraints
- **Priority hierarchy (confirmed)**: VPS & Dedicated servers lead the homepage and core navigation flow; AI LLM APIs, Cloud GPUs, Global eSIM (with B2B/B2C distinction and `<1GB` micro-packs filtered), and Domains/Cloud storage remain accessible as distinct secondary channels.
- **6 locales required**: `en`, `zh`, `ja`, `ko`, `es`, `de` kept in sync in `apps/web/src/i18n/dict.ts` and `marketStrings.ts`.
- **Theme modes**: Supports `light`, `system`, and `dark` via `data-theme` and `color-scheme`.
- **UI component & font constraints**: Astro 5 + React 19 islands using unified Radix UI primitives (no raw `<select>`), Lucide icons, and self-hosted `Inter` + `JetBrains Mono` (plus cross-OS CJK fallbacks).
- **Public surface discipline**: Never expose internal `/status` health pages in public nav/footer/sitemap; never list ephemeral auction IDs in sitemap; keep MCP strictly read-only.
- **Redesign scope**: Full visual-world research and replacement exploration (comparing multiple distinct visual directions before committing code).

## Brand Commitments
- Brand name: **CloudTape / 云价带**.
- Approved logo mark: **Logo #2** (`apps/web/public/favicon.svg`, three horizontal rounded tape bars on dark slate/indigo base). Preserve the logo mark's identity; color tuning to fit the chosen direction is allowed.
- Visual direction commitment (confirmed): **B (Graphite Hairline)** monochrome minimalism (`#FAFAFA` / `#09090B` canvas, crisp `1px` `#E4E4E7` / `#27272A` hairlines, monochrome `#18181B` / `#FAFAFA` primary actions, color reserved strictly for state dots/IPv6/cycle-lock warnings and 7px rail provider dots) paired with **C (Nordic Slate Workbench)** sticky `52px` global topbar, persistent `216px` left sidebar rail, and full-width direct tables. Direct, plain human copy (no AI slogans).
- Keep factual copy accurate and concise (no fabricated benchmarks, discounts, user counts, or testimonials).

## Evidence on Hand
- Live local API (`http://127.0.0.1:8090`, mirrored at `https://cloud.ljhboard.cn/api/v1/`) returning ~7,143 tracked offers, ~6,608 in-stock offers, 16 public sources, 128 live Hetzner auction servers (as of 2026-12-25 local snapshot).
- Existing provider roster: Vultr, Akamai Linode, BandwagonHost, Hetzner Auction, Hetzner Dedicated, OVH Eco, OpenRouter, DeepInfra, RunPod, Shadeform, eSIM Access, Airalo, Porkbun, Cloudflare Registrar, Cloudflare R2/D1, Linode DB/Storage.
- Production screenshot evidence and prior audit report highlighting previous weaknesses: box-in-box black wireframes, missing provider visual distinction, right-edge clipping at 1440px in `/zh/radar/`, and uneven density/contrast.
- Absence: no verified customer testimonials, third-party speed/latency benchmarks, or affiliate performance claims exist — never fabricate them.

## Product Principles
1. **VPS truth first**: Surface real payable terms (IPv4 vs IPv6-only, setup fees, billing lock, SKU-grouped datacenter counts) ahead of headline-bait micro-prices.
2. **Original-currency integrity**: Never invent currency-driven drops; show FX conversions strictly as labeled secondary reference.
3. **Zero-friction read-only utility**: First visit delivers working live search, filtering, and side-by-side comparison without sign-up walls.
4. **High signal, low noise**: Keep routine Dutch-auction price ticks separate from scarce restocks and genuine price drops.
5. **Respectful machine ergonomics**: Keep public RSS, Atom, JSON, `llms.txt`, and read-only MCP clean and discoverable without cluttering human buyer workflows.

## Accessibility & Inclusion
- Clear color contrast across both light and dark modes (never rely on color alone for stock/error states — pair dots with text labels).
- Keyboard-accessible controls, visible focus states, and `prefers-reduced-motion` support for skeleton/motion transitions.
