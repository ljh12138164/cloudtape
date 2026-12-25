import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ExternalLink, Plus, RotateCcw, Search, X } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { CANONICAL_REGIONS, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, summarizeSpecs, type MetaDTO, type OfferDTO } from "@/lib/api";
import {
  COMPARE_EVENT,
  MAX_COMPARE_ITEMS,
  readCompareList,
  toggleCompareOffer,
  type CompareEntry,
} from "@/lib/compareStore";
import { formatBandwidth, formatCNY, formatDatacenter, formatSpecKey, formatSpecValue, toApproxCNY } from "@/lib/specLabels";
import { TableSkeletonRows } from "./SkeletonRows";
import { UiSelect } from "./UiSelect";

type MarketKey = "vps" | "llm" | "gpu" | "esim" | "domains";

interface ProviderBrief {
  slug: string;
  name: string;
  category: string;
}

interface RadarWorkspaceProps {
  locale: SupportedLocale;
  t: Dictionary;
  planBase: string;
  initialMeta: MetaDTO;
  initialOffers: OfferDTO[];
  initialTotal: number;
  providers: ProviderBrief[];
}

interface OfferDetailPayload {
  offer: OfferDTO;
  history: Array<{ id: number; new_price: number; event_type: string; recorded_at: string }>;
}

const CNY_STORAGE_KEY = "cloudtape-cny";

function getMarketStrings(isZh: boolean) {
  return isZh
    ? {
        tabs: {
          vps: "VPS / 独服",
          llm: "大模型 API",
          gpu: "云 GPU",
          esim: "全球 eSIM",
          domains: "域名 / 云存储",
        },
        vpsType: "机器类型",
        vpsTypes: { all: "全部", vps_only: "云 VPS", dedicated: "物理独服" },
        minCpu: "最低 vCPU",
        minRam: "最低内存",
        billingCycle: "付款周期",
        cycles: { all: "不限", monthly: "月付", quarterly: "季付", semiannual: "半年付", annual: "年付" },
        groupSku: "按机型折叠机房",
        excludeIpv6: "排除纯 IPv6",
        ipv6Badge: "仅 IPv6",
        cycleLock: { annual: "年付锁定", semiannual: "半年付", quarterly: "季付起" } as Record<string, string>,
        freeOnly: "只看免费模型",
        hideFree: "隐藏免费限速",
        runpodOverlap: "含 RunPod 聚合",
        b2bBadge: "B2B 批发价",
        b2cBadge: "C 端零售",
        esimNotice: "eSIM Access 为经销商批发参考价，已自动过滤 <1GB 微流量包",
        cfDnsHint: "需用 CF DNS",
        moreDcs: "机房",
        minVram: "最低显存",
        minData: "最低流量",
        minDays: "最少天数",
        cloudSub: "子分类",
        cloudSubs: { domain: "域名比价", infra: "云存储 / 数据库" },
        any: "不限",
        cnyBtn: "参考人民币 ¥",
        cnyHint: "原币 + 参考 ¥",
        setupFirstYr: "含安装费首年均",
        quickLabel: "快捷筛选",
        searchPh: {
          vps: "搜套餐、商家、机房（如 DC6 / 东京 / 搬瓦工）...",
          llm: "搜模型名（DeepSeek / Claude / GPT / Qwen）...",
          gpu: "搜显卡型号（4090 / H100 / A100 / L40S）...",
          esim: "搜国家或地区（Japan / Singapore / Europe）...",
          domains: "搜后缀或服务（.com / .ai / .dev / R2）...",
        },
        maxLbl: {
          vps: "月预算上限 (USD)",
          llm: "每百万 Token 上限 ($)",
          gpu: "时租上限 ($/hr)",
          esim: "套餐总价上限 (USD)",
          domains: "年费上限 (USD)",
        },
        cols: {
          vcpu: "vCPU",
          ram: "内存",
          disk: "硬盘",
          ctx: "上下文",
          in1m: "输入 $/1M",
          out1m: "输出 $/1M",
          extra: "缓存 / 量化",
          vram: "显存",
          hostSpec: "CPU / 内存",
          nodes: "可用节点",
          hourly: "时租",
          data: "流量",
          days: "天数",
          perGb: "每 GB 价",
          ipSms: "IP / 短信",
          totalPrice: "总价",
          reg: "首年注册",
          renew: "次年续费",
          transfer: "转入",
          tco3: "3 年总价",
          engine: "类型 / 引擎",
          freeTier: "免费额度 / 说明",
        },
        sorts: {
          price_asc: "价格从低到高",
          price_desc: "价格从高到低",
          unit_asc: "性价比单价优先",
          ram_desc: "内存从大到小",
          vram_desc: "显存从大到小",
          output_asc: "输出单价从低到高",
          input_asc: "输入单价从低到高",
          ctx_desc: "上下文从长到短",
          renewal_asc: "续费价从低到高",
          tco3_asc: "3 年总价从低到高",
          updated_desc: "最近更新",
        },
        freeBadge: "免费",
        daysUnit: "天",
        perMo: "/月",
        perHr: "/时",
        perYr: "/年",
      }
    : {
        tabs: {
          vps: "VPS & Dedicated",
          llm: "LLM APIs",
          gpu: "Cloud GPUs",
          esim: "Travel eSIM",
          domains: "Domains & Cloud",
        },
        vpsType: "Server Type",
        vpsTypes: { all: "All", vps_only: "Cloud VPS", dedicated: "Dedicated" },
        minCpu: "Min vCPU",
        minRam: "Min RAM",
        billingCycle: "Billing Cycle",
        cycles: { all: "Any", monthly: "Monthly", quarterly: "Quarterly", semiannual: "6-Month", annual: "Annual" },
        groupSku: "Group by SKU",
        excludeIpv6: "Exclude IPv6-only",
        ipv6Badge: "IPv6-only",
        cycleLock: { annual: "Annual lock", semiannual: "6-mo term", quarterly: "Quarterly" } as Record<string, string>,
        freeOnly: "Free models only",
        hideFree: "Hide free tier",
        runpodOverlap: "Via RunPod",
        b2bBadge: "B2B Wholesale",
        b2cBadge: "B2C Retail",
        esimNotice: "eSIM Access shows reseller wholesale rates; <1GB micro-packs filtered out.",
        cfDnsHint: "Requires CF DNS",
        moreDcs: "DCs",
        minVram: "Min VRAM",
        minData: "Min Data",
        minDays: "Min Validity",
        cloudSub: "Sub-Market",
        cloudSubs: { domain: "Domains", infra: "Storage & DB" },
        any: "Any",
        cnyBtn: "Approx. ¥ CNY",
        cnyHint: "Native + ¥ CNY",
        setupFirstYr: "1st-yr avg w/ setup",
        quickLabel: "Quick pick",
        searchPh: {
          vps: "Plan, provider, DC (DC6, Tokyo, Hetzner)...",
          llm: "Model (DeepSeek, Claude, GPT, Qwen)...",
          gpu: "GPU model (4090, H100, A100, L40S)...",
          esim: "Destination (Japan, Singapore, Europe)...",
          domains: "TLD or service (.com, .ai, .dev, R2)...",
        },
        maxLbl: {
          vps: "Max Monthly (USD)",
          llm: "Max $/1M Tokens",
          gpu: "Max Hourly ($/hr)",
          esim: "Max Plan Price (USD)",
          domains: "Max Annual (USD)",
        },
        cols: {
          vcpu: "vCPU",
          ram: "RAM",
          disk: "Storage",
          ctx: "Context",
          in1m: "Input /1M",
          out1m: "Output /1M",
          extra: "Cache / Quant",
          vram: "VRAM",
          hostSpec: "CPU / RAM",
          nodes: "Availability",
          hourly: "Hourly",
          data: "Data",
          days: "Days",
          perGb: "$/GB",
          ipSms: "IP / SMS",
          totalPrice: "Total",
          reg: "Register",
          renew: "Renew /yr",
          transfer: "Transfer",
          tco3: "3-Yr Total",
          engine: "Type / Engine",
          freeTier: "Free Tier / Notes",
        },
        sorts: {
          price_asc: "Price: Low to High",
          price_desc: "Price: High to Low",
          unit_asc: "Best Unit Value",
          ram_desc: "Most RAM First",
          vram_desc: "Most VRAM First",
          output_asc: "Output $/1M: Low",
          input_asc: "Input $/1M: Low",
          ctx_desc: "Largest Context",
          renewal_asc: "Lowest Renewal",
          tco3_asc: "Lowest 3-Yr Total",
          updated_desc: "Recently Updated",
        },
        freeBadge: "FREE",
        daysUnit: "d",
        perMo: "/mo",
        perHr: "/hr",
        perYr: "/yr",
      };
}

const LLM_PRESETS = ["DeepSeek", "Claude", "GPT", "Gemini", "Qwen", "Llama"];
const GPU_PRESETS = ["4090", "L40S", "A100", "H100", "H200"];
const ESIM_PRESETS = [
  { q: "Japan", zh: "日本", en: "Japan" },
  { q: "Singapore", zh: "新加坡", en: "Singapore" },
  { q: "Hong Kong", zh: "香港", en: "Hong Kong" },
  { q: "United States", zh: "美国", en: "US" },
  { q: "Europe", zh: "欧洲", en: "Europe" },
  { q: "Korea", zh: "韩国", en: "Korea" },
  { q: "Thailand", zh: "泰国", en: "Thailand" },
];
const DOMAIN_PRESETS = [".com", ".net", ".org", ".dev", ".ai", ".io", ".xyz"];

function marketToCategory(m: MarketKey): "vps" | "ai" | "esim" | "cloud" {
  if (m === "llm" || m === "gpu") return "ai";
  if (m === "domains") return "cloud";
  return m;
}

function defaultSortFor(m: MarketKey, cloudSub: "domain" | "infra"): string {
  if (m === "llm") return "output_asc";
  if (m === "esim") return "unit_asc";
  if (m === "domains" && cloudSub === "domain") return "renewal_asc";
  return "price_asc";
}

export function RadarWorkspace({
  locale,
  t,
  planBase,
  initialMeta,
  initialOffers,
  initialTotal,
  providers,
}: RadarWorkspaceProps) {
  const isZh = locale === "zh";
  const mStr = useMemo(() => getMarketStrings(isZh), [isZh]);

  const [meta, setMeta] = useState<MetaDTO>(initialMeta);
  const [metaLoaded, setMetaLoaded] = useState<boolean>(initialMeta.total_offers > 0);

  const [market, setMarket] = useState<MarketKey>("vps");
  const [vpsType, setVpsType] = useState<"all" | "vps_only" | "dedicated">("all");
  const [cloudSub, setCloudSub] = useState<"domain" | "infra">("domain");
  const [inStockOnly, setInStockOnly] = useState(true);
  const [region, setRegion] = useState<string>("all");
  const [minCpu, setMinCpu] = useState<string>("0");
  const [minRam, setMinRam] = useState<string>("0");
  const [billingCycle, setBillingCycle] = useState<string>("all");
  const [groupSku, setGroupSku] = useState<boolean>(true);
  const [excludeIpv6, setExcludeIpv6] = useState<boolean>(false);
  const [freeOnly, setFreeOnly] = useState<boolean>(false);
  const [hideFree, setHideFree] = useState<boolean>(false);
  const [minVram, setMinVram] = useState<string>("0");
  const [minDataGb, setMinDataGb] = useState<string>("0");
  const [minDays, setMinDays] = useState<string>("0");
  const [provider, setProvider] = useState<string>("");
  const [queryInput, setQueryInput] = useState<string>("");
  const [debouncedQuery, setDebouncedQuery] = useState<string>("");
  const [maxUsdInput, setMaxUsdInput] = useState<string>("");
  const [debouncedMaxUsd, setDebouncedMaxUsd] = useState<string>("");
  const [sort, setSort] = useState<string>("price_asc");
  const [showCny, setShowCny] = useState<boolean>(isZh);

  const [items, setItems] = useState<OfferDTO[]>(initialOffers);
  const [loadedKey, setLoadedKey] = useState<string>("vps:main");
  const [total, setTotal] = useState<number>(initialTotal);
  const [offset, setOffset] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(initialOffers.length === 0);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [detail, setDetail] = useState<OfferDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [compareIds, setCompareIds] = useState<Set<number>>(new Set());

  const urlReadyRef = useRef(false);
  const reqSeqRef = useRef(0);
  const currentKey = `${market}:${market === "domains" ? cloudSub : "main"}`;
  const limit = 40;

  useEffect(() => {
    const sync = (list?: CompareEntry[]) => setCompareIds(new Set((list ?? readCompareList()).map((x) => x.id)));
    sync();
    const onCustom = (e: Event) => sync((e as CustomEvent<CompareEntry[]>).detail);
    window.addEventListener(COMPARE_EVENT, onCustom);
    return () => window.removeEventListener(COMPARE_EVENT, onCustom);
  }, []);

  // Hydrate initial filters & CNY toggle from URL + localStorage
  useEffect(() => {
    try {
      const savedCny = localStorage.getItem(CNY_STORAGE_KEY);
      if (savedCny === "1") setShowCny(true);
      else if (savedCny === "0") setShowCny(false);
    } catch {}

    const params = new URLSearchParams(window.location.search);
    const mParam = params.get("market");
    const catParam = params.get("category");
    const qParam = (params.get("q") || "").trim();
    let initMarket: MarketKey = "vps";
    if (mParam === "vps" || mParam === "llm" || mParam === "gpu" || mParam === "esim" || mParam === "domains") {
      initMarket = mParam;
    } else if (catParam === "ai") {
      initMarket = params.get("sub_category") === "gpu-cloud" ? "gpu" : "llm";
    } else if (catParam === "esim") {
      initMarket = "esim";
    } else if (catParam === "cloud") {
      initMarket = "domains";
    } else if (qParam) {
      const ql = qParam.toLowerCase();
      if (/^\.[a-z0-9-]{2,16}$/.test(ql)) initMarket = "domains";
      else if (/\b(deepseek|claude|gpt|gemini|qwen|llama|mistral|sonnet|opus)\b/.test(ql)) initMarket = "llm";
      else if (/\b(4090|5090|h100|h200|a100|b200|l40s?|a6000|rtx|gpu)\b/.test(ql)) initMarket = "gpu";
      else if (ql.includes("esim")) initMarket = "esim";
    }
    setMarket(initMarket);
    if (initMarket !== "vps" || qParam || params.get("provider") || params.get("region") || params.get("sub") || params.get("max_usd")) {
      setItems([]);
      setLoading(true);
    }

    const sub = params.get("sub");
    if (sub === "vps_only" || sub === "dedicated" || sub === "all") setVpsType(sub);
    const initCloudSub: "domain" | "infra" = sub === "infra" ? "infra" : "domain";
    if (initMarket === "domains") setCloudSub(initCloudSub);

    const reg = params.get("region");
    if (reg) setRegion(reg);
    const prov = params.get("provider");
    if (prov) setProvider(prov);
    const q = params.get("q");
    if (q) {
      setQueryInput(q);
      setDebouncedQuery(q);
    }
    const maxUsd = params.get("max_usd");
    if (maxUsd) {
      setMaxUsdInput(maxUsd);
      setDebouncedMaxUsd(maxUsd);
    }
    if (params.get("cpu")) setMinCpu(params.get("cpu")!);
    if (params.get("ram")) setMinRam(params.get("ram")!);
    if (params.get("cycle")) setBillingCycle(params.get("cycle")!);
    if (params.get("group") === "0") setGroupSku(false);
    if (params.get("no_ipv6") === "1") setExcludeIpv6(true);
    if (params.get("vram")) setMinVram(params.get("vram")!);
    if (params.get("data")) setMinDataGb(params.get("data")!);
    if (params.get("days")) setMinDays(params.get("days")!);
    if (params.get("free") === "1") setFreeOnly(true);
    if (params.get("hide_free") === "1") setHideFree(true);
    if (params.get("stock") === "all") setInStockOnly(false);
    const sortParam = params.get("sort");
    setSort(sortParam || defaultSortFor(initMarket, initCloudSub));
    urlReadyRef.current = true;
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(queryInput.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedMaxUsd(maxUsdInput.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [maxUsdInput]);

  useEffect(() => {
    fetch("/api/v1/meta")
      .then((r) => (r.ok ? r.json() : null))
      .then((m: MetaDTO | null) => {
        if (m && typeof m.total_offers === "number") setMeta(m);
      })
      .catch(() => {})
      .finally(() => setMetaLoaded(true));
  }, []);

  // Sync active filters to URL so views are shareable & bookmarkable
  useEffect(() => {
    if (!urlReadyRef.current) return;
    const p = new URLSearchParams();
    if (market !== "vps") p.set("market", market);
    if (market === "vps" && vpsType !== "all") p.set("sub", vpsType);
    if (market === "domains" && cloudSub === "infra") p.set("sub", "infra");
    if (market === "vps" && region !== "all") p.set("region", region);
    if (market === "vps" && minCpu !== "0") p.set("cpu", minCpu);
    if (market === "vps" && minRam !== "0") p.set("ram", minRam);
    if (market === "vps" && billingCycle !== "all") p.set("cycle", billingCycle);
    if (market === "vps" && !groupSku) p.set("group", "0");
    if (market === "vps" && excludeIpv6) p.set("no_ipv6", "1");
    if (market === "llm" && freeOnly) p.set("free", "1");
    if (market === "llm" && hideFree) p.set("hide_free", "1");
    if (market === "gpu" && minVram !== "0") p.set("vram", minVram);
    if (market === "esim" && minDataGb !== "0") p.set("data", minDataGb);
    if (market === "esim" && minDays !== "0") p.set("days", minDays);
    if (provider) p.set("provider", provider);
    if (debouncedQuery) p.set("q", debouncedQuery);
    if (debouncedMaxUsd) p.set("max_usd", debouncedMaxUsd);
    if (!inStockOnly) p.set("stock", "all");
    if (sort !== defaultSortFor(market, cloudSub)) p.set("sort", sort);

    const qs = p.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (nextUrl !== window.location.pathname + window.location.search) {
      window.history.replaceState({}, "", nextUrl);
    }
  }, [market, vpsType, cloudSub, region, minCpu, minRam, billingCycle, groupSku, excludeIpv6, freeOnly, hideFree, minVram, minDataGb, minDays, provider, debouncedQuery, debouncedMaxUsd, inStockOnly, sort]);

  const loadOffers = useCallback(
    async (nextOffset: number, append: boolean) => {
      const seq = ++reqSeqRef.current;
      const key = `${market}:${market === "domains" ? cloudSub : "main"}`;
      setLoading(true);
      if (!append && loadedKey !== key) setItems([]);
      const p = new URLSearchParams();
      const cat = marketToCategory(market);
      p.set("category", cat);

      if (market === "vps" && vpsType !== "all") p.set("sub_category", vpsType);
      else if (market === "llm") p.set("sub_category", "llm-api");
      else if (market === "gpu") p.set("sub_category", "gpu-cloud");
      else if (market === "domains") p.set("sub_category", cloudSub === "infra" ? "infra" : "domain");

      if (inStockOnly && (market === "vps" || market === "gpu")) p.set("stock", "in_stock");
      if (market === "vps" && region !== "all") p.set("region", region);
      if (market === "vps" && minCpu !== "0") p.set("min_cpu", minCpu);
      if (market === "vps" && minRam !== "0") p.set("min_ram_gb", minRam);
      if (market === "vps" && billingCycle !== "all") p.set("billing_cycle", billingCycle);
      if (market === "vps" && groupSku) p.set("group_sku", "1");
      if (market === "vps" && excludeIpv6) p.set("exclude_ipv6", "1");
      if (market === "llm" && freeOnly) p.set("free_only", "1");
      if (market === "llm" && hideFree) p.set("hide_free", "1");
      if (market === "gpu" && minVram !== "0") p.set("min_vram_gb", minVram);
      if (market === "esim" && minDataGb !== "0") p.set("min_data_gb", minDataGb);
      if (market === "esim" && minDays !== "0") p.set("min_days", minDays);
      if (provider) p.set("provider", provider);
      if (debouncedQuery) p.set("q", debouncedQuery);
      if (debouncedMaxUsd) p.set("max_usd", debouncedMaxUsd);
      p.set("sort", sort);
      p.set("limit", String(limit));
      p.set("offset", String(nextOffset));

      try {
        const res = await fetch(`/api/v1/offers?${p.toString()}`);
        if (!res.ok || seq !== reqSeqRef.current) return;
        const data = (await res.json()) as { total?: number; items?: OfferDTO[] };
        if (seq !== reqSeqRef.current) return;
        setLoadedKey(key);
        setTotal(data.total ?? 0);
        setOffset(nextOffset);
        setItems((prev) => (append ? [...prev, ...(data.items || [])] : data.items || []));
      } catch {
      } finally {
        if (seq === reqSeqRef.current) setLoading(false);
      }
    },
    [market, vpsType, cloudSub, inStockOnly, region, minCpu, minRam, billingCycle, groupSku, excludeIpv6, freeOnly, hideFree, minVram, minDataGb, minDays, provider, debouncedQuery, debouncedMaxUsd, sort],
  );

  useEffect(() => {
    void loadOffers(0, false);
  }, [loadOffers]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const openInspector = async (offer: OfferDTO) => {
    setSelectedId(offer.id);
    setDrawerOpen(true);
    setDetail({ offer, history: [] });
    setDetailLoading(true);
    try {
      const r = await fetch(`/api/v1/offers/${offer.id}`);
      if (!r.ok) return;
      const payload = (await r.json()) as OfferDetailPayload;
      if (payload?.offer) {
        const mergedSpecs = {
          ...(offer.specs?.sku_count ? { sku_count: offer.specs.sku_count } : {}),
          ...(offer.specs?.sku_dcs ? { sku_dcs: offer.specs.sku_dcs } : {}),
          ...(offer.specs?.sku_cycles ? { sku_cycles: offer.specs.sku_cycles } : {}),
          ...(payload.offer.specs || {}),
        };
        setDetail({ offer: { ...payload.offer, specs: mergedSpecs }, history: payload.history || [] });
      }
    } catch {
    } finally {
      setDetailLoading(false);
    }
  };

  const switchMarket = (next: MarketKey) => {
    setItems([]);
    setLoading(true);
    setMarket(next);
    setProvider("");
    setQueryInput("");
    setDebouncedQuery("");
    setMaxUsdInput("");
    setDebouncedMaxUsd("");
    setFreeOnly(false);
    setHideFree(false);
    setSort(defaultSortFor(next, next === "domains" ? cloudSub : "domain"));
  };

  const handleToggleCny = () => {
    setShowCny((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(CNY_STORAGE_KEY, next ? "1" : "0");
      } catch {}
      return next;
    });
  };

  const handleReset = () => {
    setVpsType("all");
    setRegion("all");
    setMinCpu("0");
    setMinRam("0");
    setBillingCycle("all");
    setGroupSku(true);
    setExcludeIpv6(false);
    setFreeOnly(false);
    setHideFree(false);
    setMinVram("0");
    setMinDataGb("0");
    setMinDays("0");
    setProvider("");
    setQueryInput("");
    setDebouncedQuery("");
    setMaxUsdInput("");
    setDebouncedMaxUsd("");
    setInStockOnly(true);
    setSort(defaultSortFor(market, cloudSub));
  };

  const stockLabel = (status: string) => {
    if (status === "in_stock") return t.table.inStock;
    if (status === "low_stock") return t.table.lowStock;
    if (status === "out_of_stock") return t.table.outOfStock;
    return t.table.unknown;
  };
  const stockClass = (status: string) =>
    status === "in_stock" ? "stock-in" : status === "low_stock" ? "stock-low" : "stock-out";

  const visibleProviders = useMemo(() => {
    if (market === "vps") return providers.filter((p) => p.category === "vps");
    if (market === "llm") return providers.filter((p) => ["openrouter", "deepinfra"].includes(p.slug));
    if (market === "gpu") return providers.filter((p) => ["runpod", "shadeform"].includes(p.slug));
    if (market === "esim") return providers.filter((p) => p.category === "esim");
    if (cloudSub === "domain") return providers.filter((p) => ["porkbun", "cloudflare_registrar"].includes(p.slug));
    return providers.filter((p) => ["linode_infra", "cloudflare_infra"].includes(p.slug));
  }, [providers, market, cloudSub]);

  const sortOptions = useMemo(() => {
    if (market === "vps") {
      return [
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "unit_asc", label: mStr.sorts.unit_asc },
        { value: "ram_desc", label: mStr.sorts.ram_desc },
        { value: "price_desc", label: mStr.sorts.price_desc },
        { value: "updated_desc", label: mStr.sorts.updated_desc },
      ];
    }
    if (market === "llm") {
      return [
        { value: "output_asc", label: mStr.sorts.output_asc },
        { value: "input_asc", label: mStr.sorts.input_asc },
        { value: "ctx_desc", label: mStr.sorts.ctx_desc },
        { value: "price_asc", label: mStr.sorts.price_asc },
      ];
    }
    if (market === "gpu") {
      return [
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "unit_asc", label: mStr.sorts.unit_asc },
        { value: "vram_desc", label: mStr.sorts.vram_desc },
        { value: "price_desc", label: mStr.sorts.price_desc },
      ];
    }
    if (market === "esim") {
      return [
        { value: "unit_asc", label: mStr.sorts.unit_asc },
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "price_desc", label: mStr.sorts.price_desc },
      ];
    }
    if (cloudSub === "domain") {
      return [
        { value: "renewal_asc", label: mStr.sorts.renewal_asc },
        { value: "tco3_asc", label: mStr.sorts.tco3_asc },
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "price_desc", label: mStr.sorts.price_desc },
      ];
    }
    return [
      { value: "price_asc", label: mStr.sorts.price_asc },
      { value: "unit_asc", label: mStr.sorts.unit_asc },
      { value: "price_desc", label: mStr.sorts.price_desc },
    ];
  }, [market, cloudSub, mStr]);

  const renderApproxCny = (amount: number, currency: string, suffix: string) => {
    if (!showCny || amount <= 0) return null;
    const cny = toApproxCNY(amount, currency, meta.fx_rates);
    if (cny == null) return null;
    return <span className="price-sub">≈ {formatCNY(cny)}{suffix}</span>;
  };

  const renderRowActions = (o: OfferDTO) => (
    <td>
      <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
        <button
          type="button"
          className={compareIds.has(o.id) ? "compare-mini-btn active" : "compare-mini-btn"}
          disabled={!compareIds.has(o.id) && compareIds.size >= MAX_COMPARE_ITEMS}
          title={!compareIds.has(o.id) && compareIds.size >= MAX_COMPARE_ITEMS ? t.compare.maxTip : t.compare.addBtn}
          onClick={(e) => {
            e.stopPropagation();
            toggleCompareOffer(o);
          }}
        >
          {compareIds.has(o.id) ? <Check size={11.5} aria-hidden="true" /> : <Plus size={11.5} aria-hidden="true" />}
          <span>{compareIds.has(o.id) ? t.compare.addedBtn : t.compare.addBtn}</span>
        </button>
        <span className="inspect-link">
          {t.table.inspect}
          <ArrowRight size={12} aria-hidden="true" />
        </span>
      </div>
    </td>
  );

  const colCount = market === "vps" ? 8 : market === "gpu" || market === "esim" ? 7 : market === "domains" && cloudSub === "infra" ? 5 : 6;

  const renderSparkline = () => {
    if (!detail) return null;
    const { offer, history } = detail;
    const pts = (history || []).slice().reverse().map((h) => Number(h.new_price));
    if (!pts.length) pts.push(Number(offer.price_amount));
    if (pts.length === 1) pts.push(pts[0]!);
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = max - min || 1;
    const w = 360;
    const h = 84;
    const pad = 10;
    const coords = pts
      .map((v, i) => `${(pad + (i / (pts.length - 1)) * (w - pad * 2)).toFixed(1)},${(h - pad - ((v - min) / span) * (h - pad * 2)).toFixed(1)}`)
      .join(" ");
    const lastY = h - pad - ((pts[pts.length - 1]! - min) / span) * (h - pad * 2);
    return (
      <>
        <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="84" aria-label={t.drawer.historyTitle}>
          <line x1={pad} y1={h / 2} x2={w - pad} y2={h / 2} stroke="var(--border-hair)" strokeDasharray="3 3" />
          <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={coords} />
          <circle cx={w - pad} cy={Number(lastY.toFixed(1))} r="3.5" fill="var(--accent)" />
        </svg>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11.5px", color: "var(--ink-muted)", marginTop: "6px", gap: "8px" }}>
          <span>{history.length ? `${history.length} ${t.table.eventsUnit}` : t.drawer.noHistory}</span>
          <strong className="mono" style={{ color: "var(--ink)", whiteSpace: "nowrap" }}>
            {formatCurrency(offer.price_amount, offer.currency)}
            {formatCycle(offer.price_basis, offer.billing_cycle, locale)}
          </strong>
        </div>
      </>
    );
  };

  return (
    <>
      <section className="channel-strip" aria-label="Market channels">
        <div className="channel-tabs" role="tablist">
          {(["vps", "llm", "gpu", "esim", "domains"] as const).map((mk) => (
            <button
              key={mk}
              className={market === mk ? "channel-tab active" : "channel-tab"}
              role="tab"
              aria-selected={market === mk}
              type="button"
              onClick={() => switchMarket(mk)}
            >
              <span>{mStr.tabs[mk]}</span>
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className={showCny ? "chip-btn active" : "chip-btn"}
            aria-pressed={showCny}
            onClick={handleToggleCny}
          >
            {showCny ? mStr.cnyHint : mStr.cnyBtn}
          </button>
          <span className="tag-badge tag-blue mono">
            {metaLoaded ? `${total.toLocaleString()} / ${meta.in_stock_offers.toLocaleString()}` : <span className="sk sk-pill" style={{ width: "68px", height: "13px" }} />}
          </span>
        </div>
      </section>

      <section className="radar-shell" aria-label="Market comparison workspace">
        <aside className="filter-sidebar">
          <div className="filter-group">
            <label className="filter-label" htmlFor="ct-q">{t.filters.search}</label>
            <div className="ct-input-wrap">
              <Search size={14} className="ct-input-icon" aria-hidden="true" />
              <input
                id="ct-q"
                className="text-input"
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder={mStr.searchPh[market]}
                autoComplete="off"
              />
            </div>
          </div>

          {market === "vps" && (
            <>
              <div className="filter-group">
                <span className="filter-label">{mStr.vpsType}</span>
                <div className="chip-grid">
                  {(["all", "vps_only", "dedicated"] as const).map((vt) => (
                    <button
                      key={vt}
                      type="button"
                      className={vpsType === vt ? "chip-btn active" : "chip-btn"}
                      onClick={() => setVpsType(vt)}
                    >
                      {mStr.vpsTypes[vt]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="filter-group">
                <span className="filter-label">{t.filters.stock}</span>
                <div className="toggle-row">
                  <span>{t.filters.inStockOnly}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={inStockOnly}
                    aria-label={t.filters.inStockOnly}
                    className="ct-switch"
                    onClick={() => setInStockOnly((v) => !v)}
                  >
                    <span className="ct-switch-thumb" />
                  </button>
                </div>
                <div className="toggle-row">
                  <span>{mStr.groupSku}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={groupSku}
                    aria-label={mStr.groupSku}
                    className="ct-switch"
                    onClick={() => setGroupSku((v) => !v)}
                  >
                    <span className="ct-switch-thumb" />
                  </button>
                </div>
                <div className="toggle-row">
                  <span>{mStr.excludeIpv6}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={excludeIpv6}
                    aria-label={mStr.excludeIpv6}
                    className="ct-switch"
                    onClick={() => setExcludeIpv6((v) => !v)}
                  >
                    <span className="ct-switch-thumb" />
                  </button>
                </div>
              </div>

              <div className="filter-group">
                <span className="filter-label">{t.filters.region}</span>
                <div className="chip-grid">
                  <button type="button" className={region === "all" ? "chip-btn active" : "chip-btn"} onClick={() => setRegion("all")}>
                    {t.filters.all}
                  </button>
                  {CANONICAL_REGIONS.map((reg) => (
                    <button key={reg} type="button" className={region === reg ? "chip-btn active" : "chip-btn"} onClick={() => setRegion(reg)}>
                      {t.regions[reg] || reg.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="filter-group" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label className="filter-label" htmlFor="ct-cpu">{mStr.minCpu}</label>
                  <UiSelect
                    id="ct-cpu"
                    ariaLabel={mStr.minCpu}
                    value={minCpu}
                    onValueChange={setMinCpu}
                    options={[
                      { value: "0", label: mStr.any },
                      { value: "1", label: "1+ vCPU" },
                      { value: "2", label: "2+ vCPU" },
                      { value: "4", label: "4+ vCPU" },
                      { value: "8", label: "8+ vCPU" },
                    ]}
                  />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <label className="filter-label" htmlFor="ct-ram">{mStr.minRam}</label>
                  <UiSelect
                    id="ct-ram"
                    ariaLabel={mStr.minRam}
                    value={minRam}
                    onValueChange={setMinRam}
                    options={[
                      { value: "0", label: mStr.any },
                      { value: "1", label: "1 GB+" },
                      { value: "2", label: "2 GB+" },
                      { value: "4", label: "4 GB+" },
                      { value: "8", label: "8 GB+" },
                      { value: "16", label: "16 GB+" },
                      { value: "32", label: "32 GB+" },
                    ]}
                  />
                </div>
              </div>

              <div className="filter-group">
                <label className="filter-label" htmlFor="ct-cycle">{mStr.billingCycle}</label>
                <UiSelect
                  id="ct-cycle"
                  ariaLabel={mStr.billingCycle}
                  value={billingCycle}
                  onValueChange={setBillingCycle}
                  options={(["all", "monthly", "quarterly", "semiannual", "annual"] as const).map((c) => ({
                    value: c,
                    label: mStr.cycles[c],
                  }))}
                />
              </div>
            </>
          )}

          {market === "llm" && (
            <div className="filter-group">
              <span className="filter-label">{mStr.freeOnly}</span>
              <div className="toggle-row">
                <span>{mStr.freeOnly}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={freeOnly}
                  aria-label={mStr.freeOnly}
                  className="ct-switch"
                  onClick={() => {
                    setFreeOnly((v) => {
                      const next = !v;
                      if (next) setHideFree(false);
                      return next;
                    });
                  }}
                >
                  <span className="ct-switch-thumb" />
                </button>
              </div>
              <div className="toggle-row">
                <span>{mStr.hideFree}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hideFree}
                  aria-label={mStr.hideFree}
                  className="ct-switch"
                  onClick={() => {
                    setHideFree((v) => {
                      const next = !v;
                      if (next) setFreeOnly(false);
                      return next;
                    });
                  }}
                >
                  <span className="ct-switch-thumb" />
                </button>
              </div>
            </div>
          )}

          {market === "gpu" && (
            <>
              <div className="filter-group">
                <span className="filter-label">{t.filters.stock}</span>
                <div className="toggle-row">
                  <span>{t.filters.inStockOnly}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={inStockOnly}
                    aria-label={t.filters.inStockOnly}
                    className="ct-switch"
                    onClick={() => setInStockOnly((v) => !v)}
                  >
                    <span className="ct-switch-thumb" />
                  </button>
                </div>
              </div>
              <div className="filter-group">
                <label className="filter-label" htmlFor="ct-vram">{mStr.minVram}</label>
                <UiSelect
                  id="ct-vram"
                  ariaLabel={mStr.minVram}
                  value={minVram}
                  onValueChange={setMinVram}
                  options={[
                    { value: "0", label: mStr.any },
                    { value: "16", label: "16 GB+" },
                    { value: "24", label: "24 GB+" },
                    { value: "48", label: "48 GB+" },
                    { value: "80", label: "80 GB+" },
                  ]}
                />
              </div>
            </>
          )}

          {market === "esim" && (
            <div className="filter-group" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label className="filter-label" htmlFor="ct-data">{mStr.minData}</label>
                <UiSelect
                  id="ct-data"
                  ariaLabel={mStr.minData}
                  value={minDataGb}
                  onValueChange={setMinDataGb}
                  options={[
                    { value: "0", label: mStr.any },
                    { value: "1", label: "1 GB+" },
                    { value: "3", label: "3 GB+" },
                    { value: "5", label: "5 GB+" },
                    { value: "10", label: "10 GB+" },
                    { value: "20", label: "20 GB+" },
                  ]}
                />
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <label className="filter-label" htmlFor="ct-days">{mStr.minDays}</label>
                <UiSelect
                  id="ct-days"
                  ariaLabel={mStr.minDays}
                  value={minDays}
                  onValueChange={setMinDays}
                  options={[
                    { value: "0", label: mStr.any },
                    { value: "7", label: `7 ${mStr.daysUnit}+` },
                    { value: "15", label: `15 ${mStr.daysUnit}+` },
                    { value: "30", label: `30 ${mStr.daysUnit}+` },
                  ]}
                />
              </div>
            </div>
          )}

          {market === "domains" && (
            <div className="filter-group">
              <span className="filter-label">{mStr.cloudSub}</span>
              <div className="chip-grid">
                {(["domain", "infra"] as const).map((cs) => (
                  <button
                    key={cs}
                    type="button"
                    className={cloudSub === cs ? "chip-btn active" : "chip-btn"}
                    onClick={() => {
                      setCloudSub(cs);
                      setProvider("");
                      setSort(defaultSortFor("domains", cs));
                    }}
                  >
                    {mStr.cloudSubs[cs]}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="filter-group">
            <label className="filter-label" htmlFor="ct-max-usd">{mStr.maxLbl[market]}</label>
            <input
              id="ct-max-usd"
              className="text-input mono"
              type="number"
              min="0"
              step="any"
              value={maxUsdInput}
              onChange={(e) => setMaxUsdInput(e.target.value)}
              placeholder={market === "gpu" ? "2" : market === "llm" ? "5" : "50"}
            />
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="ct-sort">{t.filters.sort}</label>
            <UiSelect id="ct-sort" ariaLabel={t.filters.sort} value={sort} onValueChange={setSort} options={sortOptions} />
          </div>

          <div className="filter-group">
            <span className="filter-label">{t.filters.providers}</span>
            <div className="provider-pill-list">
              <button
                type="button"
                className={provider === "" ? "provider-pill-btn active" : "provider-pill-btn"}
                onClick={() => setProvider("")}
              >
                <span>{t.filters.all}</span>
                {provider === "" && <Check size={13} aria-hidden="true" />}
              </button>
              {visibleProviders.map((p) => {
                const active = provider === p.slug;
                return (
                  <button
                    key={p.slug}
                    type="button"
                    className={active ? "provider-pill-btn active" : "provider-pill-btn"}
                    onClick={() => setProvider(p.slug)}
                  >
                    <span>{p.name}</span>
                    {active && <Check size={13} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <button type="button" className="btn-ghost" onClick={handleReset}>
            <RotateCcw size={13} aria-hidden="true" />
            <span>{t.filters.reset}</span>
          </button>
        </aside>

        <div className="radar-main">
          {market === "llm" && (
            <div className="quick-preset-bar">
              <div className="quick-preset-chips">
                <span className="filter-label" style={{ marginRight: "4px" }}>{mStr.quickLabel}:</span>
                <button type="button" className={queryInput === "" ? "chip-btn active" : "chip-btn"} onClick={() => { setQueryInput(""); setDebouncedQuery(""); }}>
                  {t.filters.all}
                </button>
                {LLM_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={queryInput.toLowerCase() === m.toLowerCase() ? "chip-btn active" : "chip-btn"}
                    onClick={() => { setQueryInput(m); setDebouncedQuery(m); }}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}

          {market === "gpu" && (
            <div className="quick-preset-bar">
              <div className="quick-preset-chips">
                <span className="filter-label" style={{ marginRight: "4px" }}>{mStr.quickLabel}:</span>
                <button type="button" className={queryInput === "" ? "chip-btn active" : "chip-btn"} onClick={() => { setQueryInput(""); setDebouncedQuery(""); }}>
                  {t.filters.all}
                </button>
                {GPU_PRESETS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={queryInput.toLowerCase() === g.toLowerCase() ? "chip-btn active" : "chip-btn"}
                    onClick={() => { setQueryInput(g); setDebouncedQuery(g); }}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
          )}

          {market === "esim" && (
            <div className="quick-preset-bar">
              <div className="quick-preset-chips">
                <span className="filter-label" style={{ marginRight: "4px" }}>{mStr.quickLabel}:</span>
                <button type="button" className={queryInput === "" ? "chip-btn active" : "chip-btn"} onClick={() => { setQueryInput(""); setDebouncedQuery(""); }}>
                  {t.filters.all}
                </button>
                {ESIM_PRESETS.map((ep) => (
                  <button
                    key={ep.q}
                    type="button"
                    className={queryInput.toLowerCase() === ep.q.toLowerCase() ? "chip-btn active" : "chip-btn"}
                    onClick={() => { setQueryInput(ep.q); setDebouncedQuery(ep.q); }}
                  >
                    {isZh ? ep.zh : ep.en}
                  </button>
                ))}
              </div>
              <span style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>{mStr.esimNotice}</span>
            </div>
          )}

          {market === "domains" && cloudSub === "domain" && (
            <div className="quick-preset-bar">
              <div className="quick-preset-chips">
                <span className="filter-label" style={{ marginRight: "4px" }}>{mStr.quickLabel}:</span>
                <button type="button" className={queryInput === "" ? "chip-btn active" : "chip-btn"} onClick={() => { setQueryInput(""); setDebouncedQuery(""); }}>
                  {t.filters.all}
                </button>
                {DOMAIN_PRESETS.map((tld) => (
                  <button
                    key={tld}
                    type="button"
                    className={queryInput.toLowerCase() === tld ? "chip-btn active" : "chip-btn"}
                    onClick={() => { setQueryInput(tld); setDebouncedQuery(tld); }}
                  >
                    {tld}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="table-wrap">
            <table className={`spec-table${loading && items.length > 0 ? " table-refreshing" : ""}`}>
              <thead>
                {market === "vps" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{mStr.cols.vcpu}</th>
                    <th>{mStr.cols.ram}</th>
                    <th className="col-hide-sm">{mStr.cols.disk}</th>
                    <th className="col-hide-sm">{t.table.region}</th>
                    <th>{t.table.stock}</th>
                    <th>{t.table.price}</th>
                    <th></th>
                  </tr>
                )}
                {market === "llm" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{mStr.cols.ctx}</th>
                    <th>{mStr.cols.in1m}</th>
                    <th>{mStr.cols.out1m}</th>
                    <th className="col-hide-sm">{mStr.cols.extra}</th>
                    <th></th>
                  </tr>
                )}
                {market === "gpu" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{mStr.cols.vram}</th>
                    <th className="col-hide-sm">{mStr.cols.hostSpec}</th>
                    <th className="col-hide-sm">{mStr.cols.nodes}</th>
                    <th>{t.table.stock}</th>
                    <th>{mStr.cols.hourly}</th>
                    <th></th>
                  </tr>
                )}
                {market === "esim" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{mStr.cols.data}</th>
                    <th>{mStr.cols.days}</th>
                    <th>{mStr.cols.perGb}</th>
                    <th className="col-hide-sm">{mStr.cols.ipSms}</th>
                    <th>{mStr.cols.totalPrice}</th>
                    <th></th>
                  </tr>
                )}
                {market === "domains" && cloudSub === "domain" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{mStr.cols.reg}</th>
                    <th>{mStr.cols.renew}</th>
                    <th className="col-hide-sm">{mStr.cols.transfer}</th>
                    <th>{mStr.cols.tco3}</th>
                    <th></th>
                  </tr>
                )}
                {market === "domains" && cloudSub === "infra" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{mStr.cols.engine}</th>
                    <th className="col-hide-sm">{mStr.cols.freeTier}</th>
                    <th>{t.table.price}</th>
                    <th></th>
                  </tr>
                )}
              </thead>

              <tbody>
                {items.length > 0 && loadedKey === currentKey ? (
                  items.map((o) => {
                    const s = o.specs || {};

                    if (market === "vps") {
                      const cpuLabel = s.vcpu ? `${s.vcpu} vCPU` : s.cpu ? String(s.cpu).slice(0, 22) : "—";
                      const ramVal = s.ram_gb ? `${Number(s.ram_gb) >= 1 ? Math.round(Number(s.ram_gb)) : Number(s.ram_gb).toFixed(1)} GB` : "—";
                      const diskLabel = s.disk_summary
                        ? String(s.disk_summary).slice(0, 44)
                        : s.disk_gb
                        ? `${s.disk_gb} GB${s.has_nvme ? " NVMe" : ""}`
                        : "—";
                      const bwLabel = formatBandwidth(
                        typeof s.bandwidth_gb === "number" ? s.bandwidth_gb : undefined,
                        typeof s.bandwidth_mbps === "number" ? s.bandwidth_mbps : typeof s.port_speed_mbps === "number" ? s.port_speed_mbps : undefined,
                        locale,
                      );
                      const isIpv6Only = Boolean(s.ipv6_only) || (o.tags || []).includes("ipv6-only") || o.offer_key.toLowerCase().includes("-v6:");
                      const routeTag = typeof s.route === "string" && s.route && s.route !== "Standard KVM" ? s.route : "";
                      const cycleLockLabel = mStr.cycleLock[o.billing_cycle] || "";
                      const skuDcs = Array.isArray(s.sku_dcs) ? (s.sku_dcs as string[]) : [];
                      const dcPrimary = formatDatacenter(o.datacenter, t.regions[o.region] || o.region.toUpperCase(), locale);
                      const extraDcCount = skuDcs.length > 1 ? skuDcs.length - 1 : 0;
                      const firstYrMonthly = o.setup_fee > 0 && o.billing_cycle === "monthly" ? o.price_amount + o.setup_fee / 12 : null;
                      return (
                        <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} onClick={() => void openInspector(o)}>
                          <td>
                            <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span>{o.title}</span>
                              {isIpv6Only && <span className="tag-badge tag-warn">{mStr.ipv6Badge}</span>}
                              {routeTag && <span className="tag-badge tag-blue">{routeTag}</span>}
                              {cycleLockLabel && <span className="tag-badge tag-amber">{cycleLockLabel}</span>}
                            </span>
                            <span className="plan-sub">{o.provider_name}</span>
                          </td>
                          <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{cpuLabel}</td>
                          <td className="mono" style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap" }}>
                            {ramVal}
                            {s.ecc ? <span className="tag-badge" style={{ marginLeft: "5px" }}>ECC</span> : null}
                          </td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                            <div>{diskLabel}</div>
                            {bwLabel && <span className="price-sub">{bwLabel}</span>}
                          </td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                            <span>{dcPrimary}</span>
                            {extraDcCount > 0 && (
                              <span className="tag-badge tag-blue" style={{ marginLeft: "6px" }} title={skuDcs.join(", ")}>
                                +{extraDcCount} {mStr.moreDcs}
                              </span>
                            )}
                          </td>
                          <td>
                            <span className={`stock-pill ${stockClass(o.stock_status)}`}>
                              <span className="stock-dot" />
                              {stockLabel(o.stock_status)}
                            </span>
                          </td>
                          <td>
                            <span className="price-main">
                              {formatCurrency(o.price_amount, o.currency)}
                              {formatCycle(o.price_basis, o.billing_cycle, locale)}
                            </span>
                            {o.setup_fee > 0 && firstYrMonthly != null && (
                              <span className="price-sub">
                                + {formatCurrency(o.setup_fee, o.currency)} ({mStr.setupFirstYr} {formatCurrency(firstYrMonthly, o.currency)})
                              </span>
                            )}
                            {o.billing_cycle !== "monthly" && o.normalized_monthly_usd != null && (
                              <span className="price-sub">≈ ${o.normalized_monthly_usd.toFixed(2)}{mStr.perMo}</span>
                            )}
                            {renderApproxCny(o.normalized_monthly_usd ?? o.price_amount, o.normalized_monthly_usd != null ? "USD" : o.currency, mStr.perMo)}
                          </td>
                          {renderRowActions(o)}
                        </tr>
                      );
                    }

                    if (market === "llm") {
                      const inP = typeof s.input_per_1m === "number" ? s.input_per_1m : null;
                      const outP = typeof s.output_per_1m === "number" ? s.output_per_1m : o.price_amount;
                      const isFree = (inP === 0 || inP === null) && outP === 0;
                      const ctxLabel = typeof s.context_length === "number" && s.context_length > 0 ? `${Math.round(s.context_length / 1000)}K` : "—";
                      const extra = [
                        typeof s.cache_read_1m === "number" && s.cache_read_1m > 0 ? `Cache $${s.cache_read_1m.toFixed(2)}` : "",
                        s.quantization ? String(s.quantization) : "",
                        s.is_open_weight ? "Open" : "",
                      ].filter(Boolean).join(" · ") || "—";
                      return (
                        <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} onClick={() => void openInspector(o)}>
                          <td>
                            <span className="plan-title">
                              {o.title}
                              {isFree && <span className="tag-badge tag-restock" style={{ marginLeft: "6px" }}>{mStr.freeBadge}</span>}
                            </span>
                            <span className="plan-sub">{o.provider_name}</span>
                          </td>
                          <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{ctxLabel}</td>
                          <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>
                            {inP != null ? (inP === 0 ? "$0" : `$${inP < 0.01 ? inP.toFixed(4) : inP.toFixed(2)}`) : "—"}
                            {inP != null && inP > 0 && renderApproxCny(inP, "USD", "/1M")}
                          </td>
                          <td className="mono" style={{ fontSize: "13px", fontWeight: 800, whiteSpace: "nowrap" }}>
                            {outP === 0 ? "$0" : `$${outP < 0.01 ? outP.toFixed(4) : outP.toFixed(2)}`}
                            {outP > 0 && renderApproxCny(outP, "USD", "/1M")}
                          </td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>{extra}</td>
                          {renderRowActions(o)}
                        </tr>
                      );
                    }

                    if (market === "gpu") {
                      const vram = s.vram_gb ? `${s.vram_gb} GB` : "—";
                      const hostSpec = [s.vcpu ? `${s.vcpu} vCPU` : "", s.ram_gb ? `${s.ram_gb} GB RAM` : ""].filter(Boolean).join(" · ") || "—";
                      const isRunpodOverlap = o.provider_slug === "shadeform" && (String(s.cloud || "").toLowerCase() === "runpod" || s.direct_source === "runpod");
                      return (
                        <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} onClick={() => void openInspector(o)}>
                          <td>
                            <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span>{o.title}</span>
                              {isRunpodOverlap && <span className="tag-badge">{mStr.runpodOverlap}</span>}
                            </span>
                            <span className="plan-sub">{o.provider_name}</span>
                          </td>
                          <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>{vram}</td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{hostSpec}</td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{o.datacenter || "—"}</td>
                          <td>
                            <span className={`stock-pill ${stockClass(o.stock_status)}`}>
                              <span className="stock-dot" />
                              {stockLabel(o.stock_status)}
                            </span>
                          </td>
                          <td>
                            <span className="price-main">{formatCurrency(o.price_amount, o.currency)}{mStr.perHr}</span>
                            {renderApproxCny(o.price_amount, o.currency, mStr.perHr)}
                          </td>
                          {renderRowActions(o)}
                        </tr>
                      );
                    }

                    if (market === "esim") {
                      const dataLbl = s.data_label || (s.data_gb ? `${s.data_gb} GB` : "—");
                      const daysLbl = s.days ? `${s.days} ${mStr.daysUnit}` : o.billing_cycle || "—";
                      const perGb = o.unit_metric_usd != null ? `$${o.unit_metric_usd.toFixed(2)}/GB` : "—";
                      const ipSms = [s.ip_route ? `IP: ${s.ip_route}` : "", s.sms === "Yes" ? "SMS" : ""].filter(Boolean).join(" · ") || "—";
                      const isB2B = o.provider_slug === "esimaccess" || (o.tags || []).includes("b2b-wholesale");
                      return (
                        <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} onClick={() => void openInspector(o)}>
                          <td>
                            <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span>{o.title}</span>
                              <span className={`tag-badge ${isB2B ? "tag-amber" : "tag-restock"}`}>
                                {isB2B ? mStr.b2bBadge : mStr.b2cBadge}
                              </span>
                            </span>
                            <span className="plan-sub">{o.provider_name} · {o.datacenter || t.regions[o.region] || o.region}</span>
                          </td>
                          <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>{dataLbl}</td>
                          <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{daysLbl}</td>
                          <td className="mono" style={{ fontSize: "12px", fontWeight: 700, color: "var(--accent)", whiteSpace: "nowrap" }}>{perGb}</td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>{ipSms}</td>
                          <td>
                            <span className="price-main">{formatCurrency(o.price_amount, o.currency)}</span>
                            {renderApproxCny(o.price_amount, o.currency, "")}
                          </td>
                          {renderRowActions(o)}
                        </tr>
                      );
                    }

                    if (market === "domains" && cloudSub === "domain") {
                      const tld = s.tld || o.title.split(" ")[0];
                      const reg = typeof s.registration === "number" ? s.registration : o.price_amount;
                      const ren = typeof s.renewal === "number" ? s.renewal : null;
                      const trn = typeof s.transfer === "number" ? s.transfer : null;
                      const tco3 = typeof s.tco_3yr === "number" ? s.tco_3yr : ren != null ? reg + ren * 2 : null;
                      return (
                        <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} onClick={() => void openInspector(o)}>
                          <td>
                            <span className="plan-title mono">{tld}</span>
                            <span className="plan-sub">
                              {o.provider_name}
                              {o.provider_slug === "cloudflare_registrar" ? ` · ${mStr.cfDnsHint}` : ""}
                            </span>
                          </td>
                          <td className="mono" style={{ fontSize: "12.5px", whiteSpace: "nowrap" }}>${reg.toFixed(2)}</td>
                          <td className="mono" style={{ fontSize: "13px", fontWeight: 800, whiteSpace: "nowrap" }}>
                            {ren != null ? `$${ren.toFixed(2)}${mStr.perYr}` : "—"}
                            {ren != null && renderApproxCny(ren, "USD", mStr.perYr)}
                          </td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                            {trn != null ? `$${trn.toFixed(2)}` : "—"}
                          </td>
                          <td className="mono" style={{ fontSize: "13px", fontWeight: 800, color: "var(--accent)", whiteSpace: "nowrap" }}>
                            {tco3 != null ? `$${tco3.toFixed(2)}` : "—"}
                            {tco3 != null && renderApproxCny(tco3, "USD", "")}
                          </td>
                          {renderRowActions(o)}
                        </tr>
                      );
                    }

                    // Cloud Infra (DB / Object Storage)
                    const eng = s.engine || o.sub_category;
                    const notes = [s.free_tier, s.egress_fee ? `Egress ${s.egress_fee}` : "", s.ram_gb ? `${s.ram_gb} GB RAM` : ""].filter(Boolean).join(" · ") || "—";
                    return (
                      <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} onClick={() => void openInspector(o)}>
                        <td>
                          <span className="plan-title">{o.title}</span>
                          <span className="plan-sub">{o.provider_name}</span>
                        </td>
                        <td className="mono" style={{ fontSize: "12px" }}>{eng}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>{notes}</td>
                        <td>
                          <span className="price-main">
                            {formatCurrency(o.price_amount, o.currency)}
                            {formatCycle(o.price_basis, o.billing_cycle, locale)}
                          </span>
                          {renderApproxCny(o.price_amount, o.currency, "")}
                        </td>
                        {renderRowActions(o)}
                      </tr>
                    );
                  })
                ) : loading ? (
                  <TableSkeletonRows rows={8} cols={colCount} hideCols={market === "vps" ? [3, 4] : [2]} />
                ) : (
                  <tr>
                    <td colSpan={colCount} style={{ padding: "36px", textAlign: "center", color: "var(--ink-muted)" }}>
                      {t.table.empty}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="table-footer">
            <span>{items.length} / {total}</span>
            {items.length < total && (
              <button
                type="button"
                className="btn-ghost"
                disabled={loading}
                onClick={() => void loadOffers(offset + limit, true)}
              >
                {loading ? t.table.loading : t.table.loadMore}
              </button>
            )}
          </div>
        </div>
      </section>

      <div
        className={drawerOpen ? "drawer-backdrop open" : "drawer-backdrop"}
        onClick={() => {
          setDrawerOpen(false);
          setSelectedId(null);
        }}
      />
      <aside className={drawerOpen ? "drawer-panel open" : "drawer-panel"} aria-hidden={!drawerOpen} aria-label={t.drawer.planInspectorTitle}>
        <div className="drawer-head">
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: "17px", fontWeight: 800 }}>
              {detail?.offer.title || "—"}
            </h2>
            <div className="mono" style={{ fontSize: "12px", color: "var(--ink-muted)", marginTop: "4px" }}>
              {detail
                ? `${detail.offer.provider_name} · ${detail.offer.datacenter || detail.offer.region.toUpperCase()} · ${summarizeSpecs(detail.offer)}`
                : "—"}
            </div>
          </div>
          <button
            type="button"
            className="btn-ghost btn-compact"
            aria-label={t.drawer.close}
            onClick={() => {
              setDrawerOpen(false);
              setSelectedId(null);
            }}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="drawer-body">
          <div>
            <div className="filter-label" style={{ marginBottom: "8px" }}>{t.drawer.historyTitle}</div>
            <div className="spark-box">
              {detailLoading ? <span className="sk sk-spark" /> : renderSparkline()}
            </div>
          </div>

          {detail && (
            <>
              <div className="kv-list">
                <div className="kv-row">
                  <span className="kv-k">{t.drawer.provider}</span>
                  <span className="kv-v">{detail.offer.provider_name}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">{t.drawer.region}</span>
                  <span className="kv-v">
                    {t.regions[detail.offer.region] || detail.offer.region.toUpperCase()} / {detail.offer.datacenter || "—"}
                  </span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">{t.drawer.availability}</span>
                  <span className="kv-v">{stockLabel(detail.offer.stock_status)}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">{t.drawer.lastSeen}</span>
                  <span className="kv-v">
                    {new Date(detail.offer.last_seen_at).toISOString().replace("T", " ").slice(0, 19)} UTC
                  </span>
                </div>
              </div>

              <div>
                <div className="filter-label" style={{ marginBottom: "8px" }}>{t.drawer.specsTitle}</div>
                <div className="kv-list">
                  {Object.entries(detail.offer.specs || {})
                    .filter(([, v]) => v !== null && v !== "" && !(Array.isArray(v) && !v.length))
                    .map(([k, v]) => (
                      <div className="kv-row" key={k}>
                        <span className="kv-k">{formatSpecKey(k, locale)}</span>
                        <span className="kv-v">{formatSpecValue(k, v, locale)}</span>
                      </div>
                    ))}
                </div>
              </div>
            </>
          )}
        </div>

        {detail && (
          <div className="drawer-foot">
            <a className="btn-primary" style={{ height: "38px" }} href={detail.offer.source_url} target="_blank" rel="noopener">
              <span>{t.drawer.verifyCta}</span>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
            {!detail.offer.is_ephemeral && (
              <a className="btn-ghost" href={`${planBase}?id=${detail.offer.id}`}>
                {t.drawer.fullPageCta}
              </a>
            )}
          </div>
        )}
      </aside>
    </>
  );
}
