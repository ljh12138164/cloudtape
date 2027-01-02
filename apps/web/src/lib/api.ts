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
  buy_url?: string;
  is_affiliate?: boolean;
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

export function formatCurrency(amount: number, currency: string, hourly = false): string {
  const sym: Record<string, string> = { USD: "$", EUR: "€", CNY: "¥", GBP: "£", HKD: "HK$" };
  const prefix = sym[currency?.toUpperCase()] ?? `${currency} `;
  if (hourly) return `${prefix}${Number(amount.toFixed(6))}`;
  if (amount === 0) return `${prefix}0`;
  if (amount < 0.01) return `${prefix}${amount.toFixed(4)}`;
  if (amount < 0.1) return `${prefix}${amount.toFixed(3)}`;
  return `${prefix}${amount.toFixed(2)}`;
}

const CYCLE_LABELS: Record<string, { mo: string; yr: string; half: string; qtr: string; hr: string; tok: string; gbMo: string; day: string }> = {
  zh: { mo: "/月", yr: "/年", half: "/半年", qtr: "/季", hr: "/时", tok: "/百万输出", gbMo: "/GB·月", day: "天" },
  en: { mo: "/mo", yr: "/yr", half: "/6mo", qtr: "/3mo", hr: "/hr", tok: "/1M out", gbMo: "/GB·mo", day: "d" },
  ja: { mo: "/月", yr: "/年", half: "/半年", qtr: "/3ヶ月", hr: "/時", tok: "/1M出力", gbMo: "/GB·月", day: "日" },
  ko: { mo: "/월", yr: "/년", half: "/6개월", qtr: "/3개월", hr: "/시간", tok: "/1M 출력", gbMo: "/GB·월", day: "일" },
  es: { mo: "/mes", yr: "/año", half: "/6m", qtr: "/3m", hr: "/h", tok: "/1M sal.", gbMo: "/GB·mes", day: "d" },
  de: { mo: "/Mon.", yr: "/Jahr", half: "/6M.", qtr: "/3M.", hr: "/Std.", tok: "/1M Out", gbMo: "/GB·Mon.", day: "T." },
};

export function formatCycle(basis: string, cycle: string, locale?: string): string {
  const l = CYCLE_LABELS[locale || "en"] || CYCLE_LABELS.en!;
  if (basis === "per_1m_tokens") return l.tok;
  if (basis === "hour") return l.hr;
  if (basis === "gb_month") return l.gbMo;
  if (basis === "year") return l.yr;
  if (basis === "plan") {
    const clean = (cycle || "").trim();
    if (!clean) return "";
    const m = clean.match(/^(\d+)\s*(?:d|days?)$/i);
    if (m) return `/${m[1]}${l.day}`;
    return `/${clean}`;
  }
  switch (cycle) {
    case "annual": return l.yr;
    case "semiannual": return l.half;
    case "quarterly": return l.qtr;
    default: return l.mo;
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
