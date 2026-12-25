// Build-time SSG & runtime API helpers for CloudTape

export interface OfferDTO {
  id: number;
  provider_slug: string;
  provider_name: string;
  category: "vps" | "ai" | "esim" | "cloud";
  sub_category: string;
  offer_key: string;
  slug: string;
  title: string;
  region: string;
  datacenter: string;
  currency: string;
  price_amount: number;
  setup_fee: number;
  price_basis: string;
  billing_cycle: string;
  normalized_monthly_usd: number | null;
  unit_metric_usd: number | null;
  unit_metric_label: string;
  stock_status: string;
  is_ephemeral: boolean;
  source_url: string;
  specs: Record<string, any>;
  tags: string[];
  last_seen_at: string;
}

export interface ProviderDTO {
  slug: string;
  name: string;
  category: string;
  connector_type: string;
  website_url: string;
  source_url: string;
  relay_mode: string;
  interval_minutes: number;
  enabled: boolean;
  is_ephemeral: boolean;
  consecutive_failures: number;
  last_status: string;
  last_error: string;
  last_offer_count: number;
  active_count: number;
  in_stock_count: number;
  last_run_at?: string;
  last_success_at?: string;
  notes: string;
}

export interface MetaDTO {
  service: string;
  generated_at: string;
  total_offers: number;
  in_stock_offers: number;
  live_auctions: number;
  recent_changes_24h: number;
  last_updated_at?: string;
  fx_rates: Record<string, number>;
  categories: Array<{
    category: string;
    total_offers: number;
    in_stock_count: number;
    providers: number;
  }>;
  scheduler_mode: string;
}

const BUILD_API_BASE = (
  (import.meta.env.BUILD_API_BASE as string | undefined) ||
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.BUILD_API_BASE ||
  "http://127.0.0.1:8090"
).replace(/\/+$/, "");

// Deduplicate build-time fetches across 6 locales so astro build hits the API once per endpoint.
const buildFetchCache = new Map<string, Promise<unknown>>();

export async function fetchBuildJSON<T>(path: string, fallback: T): Promise<T> {
  const url = `${BUILD_API_BASE}${path}`;
  let pending = buildFetchCache.get(url);
  if (!pending) {
    pending = (async () => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    })();
    buildFetchCache.set(url, pending);
  }
  const data = await pending;
  return (data ?? fallback) as T;
}

export function formatCurrency(amount: number, currency: string): string {
  const sym: Record<string, string> = { USD: "$", EUR: "€", CNY: "¥", GBP: "£", HKD: "HK$" };
  const prefix = sym[currency?.toUpperCase()] ?? `${currency} `;
  if (amount === 0) return `${prefix}0`;
  if (amount < 0.01) return `${prefix}${amount.toFixed(4)}`;
  if (amount < 0.1) return `${prefix}${amount.toFixed(3)}`;
  return `${prefix}${amount.toFixed(2)}`;
}

export function formatCycle(basis: string, cycle: string, locale?: string): string {
  const isZh = locale === "zh";
  if (basis === "per_1m_tokens") return isZh ? "/百万输出" : "/1M out";
  if (basis === "hour") return isZh ? "/时" : "/hr";
  if (basis === "gb_month") return isZh ? "/GB·月" : "/GB·mo";
  if (basis === "year") return isZh ? "/年" : "/yr";
  if (basis === "plan") {
    const clean = (cycle || "").trim();
    if (!clean) return "";
    if (isZh && /^\d+d$/i.test(clean)) return `/${clean.slice(0, -1)}天`;
    if (isZh && /^(\d+)\s*days?$/i.test(clean)) return `/${clean.match(/\d+/)![0]}天`;
    return `/${clean}`;
  }
  switch (cycle) {
    case "annual": return isZh ? "/年" : "/yr";
    case "semiannual": return isZh ? "/半年" : "/6mo";
    case "quarterly": return isZh ? "/季" : "/3mo";
    default: return isZh ? "/月" : "/mo";
  }
}

export function summarizeSpecs(o: OfferDTO): string {
  const s = o.specs || {};
  if (o.category === "vps") {
    const parts: string[] = [];
    if (s.vcpu) parts.push(`${s.vcpu} vCPU`);
    else if (s.cpu) parts.push(String(s.cpu).slice(0, 26));
    if (s.ram_gb) {
      const ram = `${Number(s.ram_gb) >= 1 ? Math.round(Number(s.ram_gb)) : Number(s.ram_gb).toFixed(1)} GB RAM`;
      parts.push(s.ecc ? `${ram} ECC` : ram);
    }
    if (s.disk_summary) parts.push(String(s.disk_summary).slice(0, 48));
    else if (s.disk_gb) parts.push(`${s.disk_gb} GB${s.has_nvme ? " NVMe" : ""}`);
    if (typeof s.bandwidth_gb === "number" && s.bandwidth_gb > 0) {
      parts.push(s.bandwidth_gb >= 1000 ? `${+(s.bandwidth_gb / 1000).toFixed(1)} TB` : `${Math.round(s.bandwidth_gb)} GB`);
    }
    if (s.route && s.route !== "Standard KVM") parts.push(String(s.route));
    return parts.join(" · ") || o.sub_category;
  }
  if (o.category === "ai") {
    if (o.sub_category === "llm-api") {
      const ctx = s.context_length ? `${Math.round(Number(s.context_length) / 1000)}K ctx` : "";
      const inp = typeof s.input_per_1m === "number" ? `In $${Number(s.input_per_1m).toFixed(2)}` : "";
      const out = typeof s.output_per_1m === "number" ? `Out $${Number(s.output_per_1m).toFixed(2)}` : "";
      return [ctx, inp, out].filter(Boolean).join(" · ");
    }
    return [s.gpu_type, s.vram_gb ? `${s.vram_gb} GB VRAM` : "", s.ram_gb ? `${s.ram_gb} GB RAM` : ""].filter(Boolean).join(" · ");
  }
  if (o.category === "esim") {
    return [s.data_label || (s.data_gb ? `${s.data_gb} GB` : ""), s.days ? `${s.days}d` : "", s.ip_route ? `IP: ${s.ip_route}` : "", s.sms === "Yes" ? "SMS" : ""].filter(Boolean).join(" · ");
  }
  if (o.category === "cloud") {
    if (o.sub_category === "domain") {
      return [
        typeof s.registration === "number" ? `Reg $${Number(s.registration).toFixed(2)}` : "",
        typeof s.renewal === "number" ? `Renew $${Number(s.renewal).toFixed(2)}` : "",
        typeof s.transfer === "number" ? `Xfer $${Number(s.transfer).toFixed(2)}` : "",
      ].filter(Boolean).join(" · ");
    }
    return [s.engine, s.free_tier, s.egress_fee, s.ram_gb ? `${s.ram_gb} GB RAM` : ""].filter(Boolean).join(" · ") || o.sub_category;
  }
  return o.sub_category;
}
