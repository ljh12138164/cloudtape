import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ArrowDown, ArrowUp, Check, ChevronRight, ExternalLink, Plus, RotateCcw, Rss, Search, Star, X } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import { CANONICAL_REGIONS, DEFAULT_LOCALE, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, summarizeSpecs, type MetaDTO, type OfferDTO } from "@/lib/api";
import { useCnyPreference } from "@/lib/cnyStore";
import {
  COMPARE_EVENT,
  MAX_COMPARE_ITEMS,
  readCompareList,
  toggleCompareOffer,
  type CompareEntry,
} from "@/lib/compareStore";
import { buildOfferDescription, buildOfferRowSubtitle, formatBandwidth, formatCNY, formatDatacenter, formatSpecKey, formatSpecValue, formatUpdatedAt, toApproxCNY } from "@/lib/specLabels";
import { WATCHLIST_EVENT, readWatchlistIds, toggleWatchlistId } from "@/lib/watchlistStore";
import { OfferVariantsList, PriceHistoryChart, SetupTcoStrip, type OfferHistoryItem } from "./PriceHistoryChart";
import { ProviderMark } from "./ProviderMark";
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
  history: OfferHistoryItem[];
  variants?: OfferDTO[];
}

const LLM_PRESETS = ["DeepSeek", "Claude", "GPT", "Gemini", "Qwen", "Llama"];
const GPU_PRESETS = ["4090", "L40S", "A100", "H100", "H200"];
const ESIM_PRESETS = ["Japan", "Singapore", "Hong Kong", "United States", "Europe", "Korea", "Thailand"];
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
  const mStr = MARKET_STRINGS[locale];

  const [meta, setMeta] = useState<MetaDTO>(initialMeta);
  const [metaLoaded, setMetaLoaded] = useState<boolean>(initialMeta.total_offers > 0);

  const [market, setMarket] = useState<MarketKey>("vps");
  const [vpsType, setVpsType] = useState<"all" | "vps_only" | "dedicated">("all");
  const [cloudSub, setCloudSub] = useState<"domain" | "infra">("domain");
  const [inStockOnly, setInStockOnly] = useState(true);
  const [region, setRegion] = useState<string>("all");
  const [minCpu, setMinCpu] = useState<string>("0");
  const [minRam, setMinRam] = useState<string>("0");
  const [minDisk, setMinDisk] = useState<string>("0");
  const [billingCycle, setBillingCycle] = useState<string>("all");
  const [groupSku, setGroupSku] = useState<boolean>(true);
  const [excludeIpv6, setExcludeIpv6] = useState<boolean>(false);
  const [nvmeOnly, setNvmeOnly] = useState<boolean>(false);
  const [routeOnly, setRouteOnly] = useState<boolean>(false);
  const [noSetup, setNoSetup] = useState<boolean>(false);
  const [minCtx, setMinCtx] = useState<string>("0");
  const [openWeight, setOpenWeight] = useState<boolean>(false);
  const [hasCache, setHasCache] = useState<boolean>(false);
  const [freeOnly, setFreeOnly] = useState<boolean>(false);
  const [hideFree, setHideFree] = useState<boolean>(false);
  const [minVram, setMinVram] = useState<string>("0");
  const [gpuCount, setGpuCount] = useState<string>("0");
  const [minDataGb, setMinDataGb] = useState<string>("0");
  const [minDays, setMinDays] = useState<string>("0");
  const [esimChannel, setEsimChannel] = useState<string>("all");
  const [smsOnly, setSmsOnly] = useState<boolean>(false);
  const [provider, setProvider] = useState<string>("");
  const [queryInput, setQueryInput] = useState<string>("");
  const [debouncedQuery, setDebouncedQuery] = useState<string>("");
  const [maxUsdInput, setMaxUsdInput] = useState<string>("");
  const [debouncedMaxUsd, setDebouncedMaxUsd] = useState<string>("");
  const [sort, setSort] = useState<string>("price_asc");
  const { showCny, toggleCny, fxRates, setFxRates } = useCnyPreference(isZh, initialMeta.fx_rates);
  const [savedOnly, setSavedOnly] = useState<boolean>(false);
  const [watchIds, setWatchIds] = useState<number[]>([]);
  const [rssCopied, setRssCopied] = useState<boolean>(false);
  const [jsonExported, setJsonExported] = useState<boolean>(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>("");
  const tabRefs = useRef<Partial<Record<MarketKey, HTMLButtonElement | null>>>({});
  const [crossMarkets, setCrossMarkets] = useState<Array<{ market: MarketKey; sub?: "domain" | "infra"; label: string; count: number }>>([]);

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
  const [updatedLabel, setUpdatedLabel] = useState<string>("");

  const drawerRef = useRef<HTMLElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setUpdatedLabel(formatUpdatedAt(meta.last_updated_at || meta.generated_at, locale));
  }, [meta.last_updated_at, meta.generated_at, locale]);

  const urlReadyRef = useRef(false);
  const prevQueryRef = useRef("");
  const reqSeqRef = useRef(0);
  const currentKey = `${market}:${market === "domains" ? cloudSub : "main"}`;
  const limit = 40;

  useEffect(() => {
    const syncCmp = (list?: CompareEntry[]) => setCompareIds(new Set((list ?? readCompareList()).map((x) => x.id)));
    const syncWatch = (ids?: number[]) => {
      const next = ids ?? readWatchlistIds();
      setWatchIds(next);
      if (next.length === 0) setSavedOnly(false);
    };
    syncCmp();
    syncWatch();
    const onCmp = (e: Event) => syncCmp((e as CustomEvent<CompareEntry[]>).detail);
    const onWatch = (e: Event) => syncWatch((e as CustomEvent<number[]>).detail);
    window.addEventListener(COMPARE_EVENT, onCmp);
    window.addEventListener(WATCHLIST_EVENT, onWatch);
    return () => {
      window.removeEventListener(COMPARE_EVENT, onCmp);
      window.removeEventListener(WATCHLIST_EVENT, onWatch);
    };
  }, []);

  // Hydrate initial filters from URL
  useEffect(() => {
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
    if (params.get("disk")) setMinDisk(params.get("disk")!);
    if (params.get("cycle")) setBillingCycle(params.get("cycle")!);
    if (params.get("group") === "0") setGroupSku(false);
    if (params.get("no_ipv6") === "1") setExcludeIpv6(true);
    if (params.get("nvme") === "1") setNvmeOnly(true);
    if (params.get("route") === "1") setRouteOnly(true);
    if (params.get("no_setup") === "1") setNoSetup(true);
    if (params.get("ctx")) setMinCtx(params.get("ctx")!);
    if (params.get("open") === "1") setOpenWeight(true);
    if (params.get("cache") === "1") setHasCache(true);
    if (params.get("vram")) setMinVram(params.get("vram")!);
    if (params.get("gpus")) setGpuCount(params.get("gpus")!);
    if (params.get("data")) setMinDataGb(params.get("data")!);
    if (params.get("days")) setMinDays(params.get("days")!);
    if (params.get("channel") === "b2c" || params.get("channel") === "b2b") setEsimChannel(params.get("channel")!);
    if (params.get("sms") === "1") setSmsOnly(true);
    if (params.get("free") === "1") setFreeOnly(true);
    if (params.get("hide_free") === "1") setHideFree(true);
    if (params.get("stock") === "all") setInStockOnly(false);
    const sortParam = params.get("sort");
    setSort(sortParam || (qParam ? "relevance" : defaultSortFor(initMarket, initCloudSub)));
    urlReadyRef.current = true;
    window.dispatchEvent(new CustomEvent("cloudtape:market-change", { detail: initMarket }));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(queryInput.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  // Purely sync relevance sort whenever debouncedQuery enters/exits non-empty state (from typing, presets, or pills).
  useEffect(() => {
    if (!urlReadyRef.current) {
      prevQueryRef.current = debouncedQuery;
      return;
    }
    const prevQ = prevQueryRef.current;
    prevQueryRef.current = debouncedQuery;
    const defSort = defaultSortFor(market, cloudSub);
    if (debouncedQuery && !prevQ) {
      setSort((cur) => (cur === defSort ? "relevance" : cur));
    } else if (!debouncedQuery && prevQ) {
      setSort((cur) => (cur === "relevance" ? defSort : cur));
    }
  }, [debouncedQuery, market, cloudSub]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedMaxUsd(maxUsdInput.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [maxUsdInput]);

  useEffect(() => {
    fetch("/api/v1/meta")
      .then((r) => (r.ok ? r.json() : null))
      .then((m: MetaDTO | null) => {
        if (m && typeof m.total_offers === "number") {
          setMeta(m);
          if (m.fx_rates) setFxRates(m.fx_rates);
        }
      })
      .catch(() => {})
      .finally(() => setMetaLoaded(true));
  }, [setFxRates]);

  // Sync active filters to URL & left sidebar rail highlight
  useEffect(() => {
    if (!urlReadyRef.current) return;
    window.dispatchEvent(new CustomEvent("cloudtape:market-change", { detail: market }));
    const p = new URLSearchParams();
    if (market !== "vps") p.set("market", market);
    if (market === "vps" && vpsType !== "all") p.set("sub", vpsType);
    if (market === "domains" && cloudSub === "infra") p.set("sub", "infra");
    if (market === "vps" && region !== "all") p.set("region", region);
    if (market === "vps" && minCpu !== "0") p.set("cpu", minCpu);
    if (market === "vps" && minRam !== "0") p.set("ram", minRam);
    if (market === "vps" && minDisk !== "0") p.set("disk", minDisk);
    if (market === "vps" && billingCycle !== "all") p.set("cycle", billingCycle);
    if (market === "vps" && !groupSku) p.set("group", "0");
    if (market === "vps" && excludeIpv6) p.set("no_ipv6", "1");
    if (market === "vps" && nvmeOnly) p.set("nvme", "1");
    if (market === "vps" && routeOnly) p.set("route", "1");
    if (market === "vps" && noSetup) p.set("no_setup", "1");
    if (market === "llm" && minCtx !== "0") p.set("ctx", minCtx);
    if (market === "llm" && openWeight) p.set("open", "1");
    if (market === "llm" && hasCache) p.set("cache", "1");
    if (market === "llm" && freeOnly) p.set("free", "1");
    if (market === "llm" && hideFree) p.set("hide_free", "1");
    if (market === "gpu" && minVram !== "0") p.set("vram", minVram);
    if (market === "gpu" && gpuCount !== "0") p.set("gpus", gpuCount);
    if (market === "esim" && minDataGb !== "0") p.set("data", minDataGb);
    if (market === "esim" && minDays !== "0") p.set("days", minDays);
    if (market === "esim" && esimChannel !== "all") p.set("channel", esimChannel);
    if (market === "esim" && smsOnly) p.set("sms", "1");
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
  }, [market, vpsType, cloudSub, region, minCpu, minRam, minDisk, billingCycle, groupSku, excludeIpv6, nvmeOnly, routeOnly, noSetup, minCtx, openWeight, hasCache, freeOnly, hideFree, minVram, gpuCount, minDataGb, minDays, esimChannel, smsOnly, provider, debouncedQuery, debouncedMaxUsd, inStockOnly, sort]);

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
      if (market === "vps" && minDisk !== "0") p.set("min_disk_gb", minDisk);
      if (market === "vps" && billingCycle !== "all") p.set("billing_cycle", billingCycle);
      if (market === "vps" && groupSku) p.set("group_sku", "1");
      if (market === "vps" && excludeIpv6) p.set("exclude_ipv6", "1");
      if (market === "vps" && nvmeOnly) p.set("nvme_only", "1");
      if (market === "vps" && routeOnly) p.set("route_only", "1");
      if (market === "vps" && noSetup) p.set("no_setup", "1");
      if (market === "llm" && minCtx !== "0") p.set("min_ctx_k", minCtx);
      if (market === "llm" && openWeight) p.set("open_weight", "1");
      if (market === "llm" && hasCache) p.set("has_cache", "1");
      if (market === "llm" && freeOnly) p.set("free_only", "1");
      if (market === "llm" && hideFree) p.set("hide_free", "1");
      if (market === "gpu" && minVram !== "0") p.set("min_vram_gb", minVram);
      if (market === "gpu" && gpuCount !== "0") p.set("gpu_count", gpuCount);
      if (market === "esim" && minDataGb !== "0") p.set("min_data_gb", minDataGb);
      if (market === "esim" && minDays !== "0") p.set("min_days", minDays);
      if (market === "esim" && esimChannel !== "all") p.set("channel", esimChannel);
      if (market === "esim" && smsOnly) p.set("sms_only", "1");
      if (provider) p.set("provider", provider);
      if (debouncedQuery) p.set("q", debouncedQuery);
      if (debouncedMaxUsd) p.set("max_usd", debouncedMaxUsd);
      if (savedOnly) {
        if (!watchIds.length) {
          setLoadedKey(key);
          setTotal(0);
          setOffset(0);
          setItems([]);
          setLoading(false);
          return;
        }
        p.set("ids", watchIds.join(","));
      }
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
    [market, vpsType, cloudSub, inStockOnly, region, minCpu, minRam, minDisk, billingCycle, groupSku, excludeIpv6, nvmeOnly, routeOnly, noSetup, minCtx, openWeight, hasCache, freeOnly, hideFree, minVram, gpuCount, minDataGb, minDays, esimChannel, smsOnly, provider, debouncedQuery, debouncedMaxUsd, savedOnly, watchIds, sort],
  );

  useEffect(() => {
    void loadOffers(0, false);
  }, [loadOffers]);

  // Cross-market suggestion when current market yields 0 matches for a search query
  useEffect(() => {
    if (loading || items.length > 0 || !debouncedQuery) {
      setCrossMarkets([]);
      return;
    }
    const ctrl = new AbortController();
    fetch(`/api/v1/offers?q=${encodeURIComponent(debouncedQuery)}&stock=in_stock&group_sku=1&sort=relevance&limit=24`, {
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: OfferDTO[] } | null) => {
        if (ctrl.signal.aborted || !d || !Array.isArray(d.items)) return;
        const buckets = new Map<string, { market: MarketKey; sub?: "domain" | "infra"; label: string; count: number }>();
        for (const o of d.items) {
          let mk: MarketKey = "vps";
          let sub: "domain" | "infra" | undefined;
          let label = mStr.tabs.vps;
          if (o.category === "ai") {
            mk = o.sub_category === "gpu-cloud" ? "gpu" : "llm";
            label = mStr.tabs[mk];
          } else if (o.category === "esim") {
            mk = "esim";
            label = mStr.tabs.esim;
          } else if (o.category === "cloud") {
            mk = "domains";
            sub = o.sub_category === "domain" ? "domain" : "infra";
            label = mStr.cloudSubs[sub];
          }
          if (mk === market && (mk !== "domains" || sub === cloudSub)) continue;
          const bKey = sub ? `${mk}:${sub}` : mk;
          const existing = buckets.get(bKey);
          if (existing) existing.count++;
          else buckets.set(bKey, { market: mk, sub, label, count: 1 });
        }
        setCrossMarkets(Array.from(buckets.values()));
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [loading, items.length, debouncedQuery, market, cloudSub, mStr]);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    setSelectedId(null);
    const prev = prevFocusRef.current;
    prevFocusRef.current = null;
    if (prev && typeof prev.focus === "function") prev.focus();
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const raf = window.requestAnimationFrame(() => drawerCloseRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeDrawer();
        return;
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusables.length) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen, closeDrawer]);

  const openInspector = async (offer: OfferDTO) => {
    if (!drawerOpen && document.activeElement instanceof HTMLElement) {
      prevFocusRef.current = document.activeElement;
    }
    setSelectedId(offer.id);
    setDrawerOpen(true);
    setDetail({ offer, history: [], variants: [] });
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
        setDetail({
          offer: { ...payload.offer, specs: mergedSpecs },
          history: payload.history || [],
          variants: payload.variants || [],
        });
      }
    } catch {
    } finally {
      setDetailLoading(false);
    }
  };

  const switchMarket = useCallback((next: MarketKey) => {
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
  }, [cloudSub]);

  useEffect(() => {
    const onSelectMarket = (e: Event) => {
      const mk = (e as CustomEvent<string>).detail;
      if (mk === "vps" || mk === "llm" || mk === "gpu" || mk === "esim" || mk === "domains") {
        switchMarket(mk);
      }
    };
    window.addEventListener("cloudtape:select-market", onSelectMarket);
    return () => window.removeEventListener("cloudtape:select-market", onSelectMarket);
  }, [switchMarket]);

  const handleCopyFilteredRss = async () => {
    const p = new URLSearchParams();
    if (locale !== DEFAULT_LOCALE) p.set("lang", locale);
    p.set("category", marketToCategory(market));
    if (provider) p.set("provider", provider);
    if (market === "vps" && region !== "all") p.set("region", region);
    if (debouncedMaxUsd) p.set("max_usd", debouncedMaxUsd);
    const url = `${window.location.origin}/rss.xml?${p.toString()}`;
    try {
      await navigator.clipboard.writeText(url);
      setRssCopied(true);
      setLiveAnnouncement(isZh ? "已复制当前筛选 RSS 链接" : "Filtered RSS URL copied");
      window.setTimeout(() => setRssCopied(false), 1600);
    } catch {
      window.open(url, "_blank");
    }
  };

  const handleReset = () => {
    setVpsType("all");
    setRegion("all");
    setMinCpu("0");
    setMinRam("0");
    setMinDisk("0");
    setBillingCycle("all");
    setGroupSku(true);
    setExcludeIpv6(false);
    setNvmeOnly(false);
    setRouteOnly(false);
    setNoSetup(false);
    setMinCtx("0");
    setOpenWeight(false);
    setHasCache(false);
    setFreeOnly(false);
    setHideFree(false);
    setMinVram("0");
    setGpuCount("0");
    setMinDataGb("0");
    setMinDays("0");
    setEsimChannel("all");
    setSmsOnly(false);
    setProvider("");
    setQueryInput("");
    setDebouncedQuery("");
    setMaxUsdInput("");
    setDebouncedMaxUsd("");
    setSavedOnly(false);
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
    const llmSlugs = new Set(["openrouter", "deepinfra", "huggingface_router", "chutes", "requesty", "vercel_ai_gateway"]);
    const domainSlugs = new Set(["porkbun", "cloudflare_registrar", "ovh_domain", "namesilo"]);
    if (market === "vps") return providers.filter((p) => p.category === "vps");
    if (market === "llm") return providers.filter((p) => p.category === "ai" && llmSlugs.has(p.slug));
    if (market === "gpu") return providers.filter((p) => p.category === "ai" && !llmSlugs.has(p.slug));
    if (market === "esim") return providers.filter((p) => p.category === "esim");
    if (cloudSub === "domain") return providers.filter((p) => p.category === "cloud" && domainSlugs.has(p.slug));
    return providers.filter((p) => p.category === "cloud" && !domainSlugs.has(p.slug));
  }, [providers, market, cloudSub]);

  const sortOptions = useMemo(() => {
    const withRel = (opts: Array<{ value: string; label: string }>) =>
      debouncedQuery || sort === "relevance" ? [{ value: "relevance", label: mStr.sorts.relevance }, ...opts] : opts;
    if (market === "vps") {
      return withRel([
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "unit_asc", label: mStr.sorts.unit_asc },
        { value: "ram_desc", label: mStr.sorts.ram_desc },
        { value: "disk_desc", label: mStr.sorts.disk_desc },
        { value: "price_desc", label: mStr.sorts.price_desc },
        { value: "updated_desc", label: mStr.sorts.updated_desc },
      ]);
    }
    if (market === "llm") {
      return withRel([
        { value: "output_asc", label: mStr.sorts.output_asc },
        { value: "input_asc", label: mStr.sorts.input_asc },
        { value: "ctx_desc", label: mStr.sorts.ctx_desc },
        { value: "price_asc", label: mStr.sorts.price_asc },
      ]);
    }
    if (market === "gpu") {
      return withRel([
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "unit_asc", label: mStr.sorts.unit_asc },
        { value: "vram_desc", label: mStr.sorts.vram_desc },
        { value: "price_desc", label: mStr.sorts.price_desc },
      ]);
    }
    if (market === "esim") {
      return withRel([
        { value: "unit_asc", label: mStr.sorts.unit_asc },
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "price_desc", label: mStr.sorts.price_desc },
      ]);
    }
    if (cloudSub === "domain") {
      return withRel([
        { value: "renewal_asc", label: mStr.sorts.renewal_asc },
        { value: "tco3_asc", label: mStr.sorts.tco3_asc },
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "price_desc", label: mStr.sorts.price_desc },
      ]);
    }
    return withRel([
      { value: "price_asc", label: mStr.sorts.price_asc },
      { value: "unit_asc", label: mStr.sorts.unit_asc },
      { value: "price_desc", label: mStr.sorts.price_desc },
    ]);
  }, [market, cloudSub, mStr, debouncedQuery, sort]);

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (debouncedQuery) {
      chips.push({ key: "q", label: `“${debouncedQuery}”`, clear: () => { setQueryInput(""); setDebouncedQuery(""); } });
    }
    if (market === "vps" && vpsType !== "all") {
      chips.push({ key: "vt", label: mStr.vpsTypes[vpsType], clear: () => setVpsType("all") });
    }
    if (market === "vps" && region !== "all") {
      chips.push({ key: "reg", label: t.regions[region] || region.toUpperCase(), clear: () => setRegion("all") });
    }
    if (market === "vps" && minCpu !== "0") {
      chips.push({ key: "cpu", label: `${minCpu}+ vCPU`, clear: () => setMinCpu("0") });
    }
    if (market === "vps" && minRam !== "0") {
      chips.push({ key: "ram", label: `${minRam} GB+ RAM`, clear: () => setMinRam("0") });
    }
    if (market === "vps" && minDisk !== "0") {
      chips.push({ key: "disk", label: `${Number(minDisk) >= 1000 ? `${Number(minDisk) / 1000} TB+` : `${minDisk} GB+`}`, clear: () => setMinDisk("0") });
    }
    if (market === "vps" && billingCycle !== "all") {
      chips.push({
        key: "cyc",
        label: mStr.cycles[billingCycle as keyof typeof mStr.cycles] || billingCycle,
        clear: () => setBillingCycle("all"),
      });
    }
    if (market === "vps" && excludeIpv6) {
      chips.push({ key: "ipv6", label: mStr.excludeIpv6, clear: () => setExcludeIpv6(false) });
    }
    if (market === "vps" && nvmeOnly) {
      chips.push({ key: "nvme", label: mStr.nvmeOnly, clear: () => setNvmeOnly(false) });
    }
    if (market === "vps" && routeOnly) {
      chips.push({ key: "route", label: mStr.routeOnly, clear: () => setRouteOnly(false) });
    }
    if (market === "vps" && noSetup) {
      chips.push({ key: "nosetup", label: mStr.noSetup, clear: () => setNoSetup(false) });
    }
    if (market === "llm" && minCtx !== "0") {
      chips.push({ key: "ctx", label: `${Number(minCtx) >= 1000 ? "1M+" : `${minCtx}K+`} ctx`, clear: () => setMinCtx("0") });
    }
    if (market === "llm" && openWeight) {
      chips.push({ key: "open", label: mStr.openWeight, clear: () => setOpenWeight(false) });
    }
    if (market === "llm" && hasCache) {
      chips.push({ key: "cache", label: mStr.hasCache, clear: () => setHasCache(false) });
    }
    if (market === "llm" && freeOnly) {
      chips.push({ key: "free", label: mStr.freeOnly, clear: () => setFreeOnly(false) });
    }
    if (market === "llm" && hideFree) {
      chips.push({ key: "hfree", label: mStr.hideFree, clear: () => setHideFree(false) });
    }
    if (market === "gpu" && minVram !== "0") {
      chips.push({ key: "vram", label: `${minVram} GB+ VRAM`, clear: () => setMinVram("0") });
    }
    if (market === "gpu" && gpuCount !== "0") {
      chips.push({ key: "gpus", label: `${gpuCount}x GPU`, clear: () => setGpuCount("0") });
    }
    if (market === "esim" && minDataGb !== "0") {
      chips.push({ key: "data", label: `${minDataGb} GB+`, clear: () => setMinDataGb("0") });
    }
    if (market === "esim" && minDays !== "0") {
      chips.push({ key: "days", label: `${minDays} ${mStr.daysUnit}+`, clear: () => setMinDays("0") });
    }
    if (market === "esim" && esimChannel !== "all") {
      chips.push({ key: "ch", label: esimChannel === "b2c" ? mStr.b2cBadge : mStr.b2bBadge, clear: () => setEsimChannel("all") });
    }
    if (market === "esim" && smsOnly) {
      chips.push({ key: "sms", label: mStr.smsOnly, clear: () => setSmsOnly(false) });
    }
    if (provider) {
      const pName = providers.find((p) => p.slug === provider)?.name || provider;
      chips.push({ key: "prov", label: pName, clear: () => setProvider("") });
    }
    if (debouncedMaxUsd) {
      chips.push({ key: "max", label: `≤ $${debouncedMaxUsd}`, clear: () => { setMaxUsdInput(""); setDebouncedMaxUsd(""); } });
    }
    if ((market === "vps" || market === "gpu") && !inStockOnly) {
      chips.push({ key: "stock", label: `${t.filters.stock}: ${t.filters.all}`, clear: () => setInStockOnly(true) });
    }
    if (savedOnly) {
      chips.push({ key: "saved", label: mStr.savedOnly, clear: () => setSavedOnly(false) });
    }
    return chips;
  }, [debouncedQuery, market, vpsType, region, minCpu, minRam, minDisk, billingCycle, excludeIpv6, nvmeOnly, routeOnly, noSetup, minCtx, openWeight, hasCache, freeOnly, hideFree, minVram, gpuCount, minDataGb, minDays, esimChannel, smsOnly, provider, providers, debouncedMaxUsd, inStockOnly, savedOnly, mStr, t]);

  const onRowKeyDown = (e: ReactKeyboardEvent<HTMLTableRowElement>, o: OfferDTO) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      void openInspector(o);
    }
  };

  const renderApproxCny = (amount: number, currency: string, suffix: string) => {
    if (!showCny || amount <= 0) return null;
    const cny = toApproxCNY(amount, currency, fxRates);
    if (cny == null) return null;
    return <span className="price-sub">≈ {formatCNY(cny)}{suffix}</span>;
  };

  const renderSortTh = (label: string, primary: string, toggleAlt?: string) => {
    const isPrimary = sort === primary;
    const isAlt = Boolean(toggleAlt && sort === toggleAlt);
    const active = isPrimary || isAlt;
    const isDesc = (isPrimary && primary.endsWith("_desc")) || (isAlt && Boolean(toggleAlt?.endsWith("_desc")));
    return (
      <button
        type="button"
        className={active ? "th-sort-btn active" : "th-sort-btn"}
        onClick={() => setSort(isPrimary && toggleAlt ? toggleAlt : primary)}
      >
        <span>{label}</span>
        {active && (isDesc ? <ArrowDown size={11} aria-hidden="true" /> : <ArrowUp size={11} aria-hidden="true" />)}
      </button>
    );
  };

  const renderRowActions = (o: OfferDTO) => (
    <td className="col-num col-actions" style={{ whiteSpace: "nowrap" }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", justifyContent: "flex-end" }}>
        <button
          type="button"
          className={compareIds.has(o.id) ? "compare-mini-btn active" : "compare-mini-btn"}
          disabled={!compareIds.has(o.id) && compareIds.size >= MAX_COMPARE_ITEMS}
          title={!compareIds.has(o.id) && compareIds.size >= MAX_COMPARE_ITEMS ? t.compare.maxTip : t.compare.addBtn}
          onClick={(e) => {
            e.stopPropagation();
            toggleCompareOffer(o, locale);
          }}
        >
          {compareIds.has(o.id) ? <Check size={11} aria-hidden="true" /> : <Plus size={11} aria-hidden="true" />}
          <span>{compareIds.has(o.id) ? t.compare.addedBtn : t.compare.addBtn}</span>
        </button>
        <ChevronRight size={14} className="row-chevron" aria-hidden="true" />
      </div>
    </td>
  );

  const colCount =
    market === "vps" || market === "gpu" || market === "esim"
      ? 8
      : market === "domains" && cloudSub === "infra"
      ? 6
      : 7;

  return (
    <>
      <section className="sticky-filter-bar" aria-label={t.pages.radarTitle}>
        <div className="filter-bar-row" style={{ justifyContent: "space-between" }}>
          <div className="channel-tabs" role="tablist">
            {(["vps", "llm", "gpu", "esim", "domains"] as const).map((mk, idx, list) => (
              <button
                key={mk}
                ref={(el) => {
                  tabRefs.current[mk] = el;
                }}
                className={market === mk ? "channel-tab active" : "channel-tab"}
                role="tab"
                aria-selected={market === mk}
                tabIndex={market === mk ? 0 : -1}
                type="button"
                onClick={() => switchMarket(mk)}
                onKeyDown={(e) => {
                  let nextIdx = -1;
                  if (e.key === "ArrowRight") nextIdx = (idx + 1) % list.length;
                  else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + list.length) % list.length;
                  else if (e.key === "Home") nextIdx = 0;
                  else if (e.key === "End") nextIdx = list.length - 1;
                  if (nextIdx >= 0) {
                    e.preventDefault();
                    const nextMk = list[nextIdx]!;
                    switchMarket(nextMk);
                    tabRefs.current[nextMk]?.focus();
                  }
                }}
              >
                <span>{mStr.tabs[mk]}</span>
              </button>
            ))}
          </div>
          <span className="sr-only" role="status" aria-live="polite">{liveAnnouncement}</span>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span className="update-stamp" style={{ visibility: updatedLabel ? "visible" : "hidden" }}>
              <span className="update-dot" aria-hidden="true" />
              <span>{updatedLabel || "—"}</span>
            </span>
            {(watchIds.length > 0 || savedOnly) && (
              <button
                type="button"
                className={savedOnly ? "chip-btn active" : "chip-btn"}
                aria-pressed={savedOnly}
                onClick={() => setSavedOnly((v) => !v)}
              >
                <Star size={11.5} fill={savedOnly ? "currentColor" : "none"} aria-hidden="true" />
                <span>{mStr.savedOnly} ({watchIds.length})</span>
              </button>
            )}
            <button
              type="button"
              className="chip-btn"
              onClick={handleCopyFilteredRss}
              title={mStr.rssCurrent}
            >
              {rssCopied ? <Check size={11.5} aria-hidden="true" /> : <Rss size={11.5} aria-hidden="true" />}
              <span>{rssCopied ? t.filters.copied : mStr.rssCurrent}</span>
            </button>
            <button
              type="button"
              className="chip-btn"
              disabled={items.length === 0}
              onClick={() => {
                const payload = {
                  exported_at: new Date().toISOString(),
                  market,
                  total,
                  count: items.length,
                  items,
                };
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `cloudtape-${market}-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                setJsonExported(true);
                setLiveAnnouncement(isZh ? `已导出 ${items.length} 条 JSON 数据` : `Exported ${items.length} offers as JSON`);
                window.setTimeout(() => setJsonExported(false), 1800);
              }}
              title={isZh ? "导出当前筛选结果为 JSON" : "Export current filtered offers as JSON"}
            >
              {jsonExported && <Check size={11.5} aria-hidden="true" />}
              <span>{jsonExported ? (isZh ? "已导出 JSON" : "Exported") : isZh ? "导出 JSON" : "JSON"}</span>
            </button>
            <button
              type="button"
              className={showCny ? "chip-btn active" : "chip-btn"}
              aria-pressed={showCny}
              onClick={toggleCny}
            >
              {showCny ? mStr.cnyHint : mStr.cnyBtn}
            </button>
            <span className="tag-badge tag-blue mono">
              {metaLoaded ? `${total.toLocaleString()} / ${meta.in_stock_offers.toLocaleString()}` : <span className="sk sk-pill" style={{ width: "68px", height: "13px" }} />}
            </span>
          </div>
        </div>

        {/* Row 1: Core Search + Structured Selects + Budget + Sort + Reset */}
        <div className="filter-bar-row">
          {market === "domains" && (
            <div style={{ display: "inline-flex", gap: "4px" }}>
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
          )}

          <div className="ct-input-wrap" style={{ flex: "1 1 170px", maxWidth: "230px" }}>
            <Search size={13} className="ct-input-icon" aria-hidden="true" />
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

          {market === "vps" && (
            <>
              <div style={{ minWidth: "114px" }}>
                <UiSelect
                  id="ct-region-sel"
                  ariaLabel={t.filters.region}
                  value={region}
                  onValueChange={setRegion}
                  options={[
                    { value: "all", label: `${t.filters.region}: ${t.filters.all}` },
                    ...CANONICAL_REGIONS.map((reg) => ({ value: reg, label: t.regions[reg] || reg.toUpperCase() })),
                  ]}
                />
              </div>
              <div style={{ minWidth: "100px" }}>
                <UiSelect
                  id="ct-cpu"
                  ariaLabel={mStr.minCpu}
                  value={minCpu}
                  onValueChange={setMinCpu}
                  options={[
                    { value: "0", label: `${mStr.cols.vcpu}: ${mStr.any}` },
                    { value: "1", label: "1+ vCPU" },
                    { value: "2", label: "2+ vCPU" },
                    { value: "4", label: "4+ vCPU" },
                    { value: "8", label: "8+ vCPU" },
                  ]}
                />
              </div>
              <div style={{ minWidth: "100px" }}>
                <UiSelect
                  id="ct-ram"
                  ariaLabel={mStr.minRam}
                  value={minRam}
                  onValueChange={setMinRam}
                  options={[
                    { value: "0", label: `${mStr.cols.ram}: ${mStr.any}` },
                    { value: "1", label: "1 GB+" },
                    { value: "2", label: "2 GB+" },
                    { value: "4", label: "4 GB+" },
                    { value: "8", label: "8 GB+" },
                    { value: "16", label: "16 GB+" },
                    { value: "32", label: "32 GB+" },
                  ]}
                />
              </div>
              <div style={{ minWidth: "102px" }}>
                <UiSelect
                  id="ct-disk"
                  ariaLabel={mStr.minDisk}
                  value={minDisk}
                  onValueChange={setMinDisk}
                  options={[
                    { value: "0", label: `${mStr.cols.disk}: ${mStr.any}` },
                    { value: "20", label: "20 GB+" },
                    { value: "50", label: "50 GB+" },
                    { value: "100", label: "100 GB+" },
                    { value: "500", label: "500 GB+" },
                    { value: "1000", label: "1 TB+" },
                  ]}
                />
              </div>
            </>
          )}

          {market === "llm" && (
            <div style={{ minWidth: "118px" }}>
              <UiSelect
                id="ct-ctx"
                ariaLabel={mStr.minCtx}
                value={minCtx}
                onValueChange={setMinCtx}
                options={[
                  { value: "0", label: `${mStr.minCtx}: ${mStr.any}` },
                  { value: "32", label: "32K+" },
                  { value: "128", label: "128K+" },
                  { value: "200", label: "200K+" },
                  { value: "1000", label: "1M+" },
                ]}
              />
            </div>
          )}

          {market === "gpu" && (
            <>
              <div style={{ minWidth: "112px" }}>
                <UiSelect
                  id="ct-vram"
                  ariaLabel={mStr.minVram}
                  value={minVram}
                  onValueChange={setMinVram}
                  options={[
                    { value: "0", label: `${mStr.cols.vram}: ${mStr.any}` },
                    { value: "16", label: "16 GB+" },
                    { value: "24", label: "24 GB+" },
                    { value: "48", label: "48 GB+" },
                    { value: "80", label: "80 GB+" },
                  ]}
                />
              </div>
              <div style={{ minWidth: "104px" }}>
                <UiSelect
                  id="ct-gpus"
                  ariaLabel={mStr.gpuCount}
                  value={gpuCount}
                  onValueChange={setGpuCount}
                  options={[
                    { value: "0", label: `${mStr.gpuCount}: ${mStr.any}` },
                    { value: "1", label: "1x GPU" },
                    { value: "2", label: "2x GPU" },
                    { value: "4", label: "4x GPU" },
                    { value: "8", label: "8x GPU" },
                  ]}
                />
              </div>
            </>
          )}

          {market === "esim" && (
            <>
              <div style={{ minWidth: "110px" }}>
                <UiSelect
                  id="ct-data"
                  ariaLabel={mStr.minData}
                  value={minDataGb}
                  onValueChange={setMinDataGb}
                  options={[
                    { value: "0", label: `${mStr.cols.data}: ${mStr.any}` },
                    { value: "1", label: "1 GB+" },
                    { value: "3", label: "3 GB+" },
                    { value: "5", label: "5 GB+" },
                    { value: "10", label: "10 GB+" },
                    { value: "20", label: "20 GB+" },
                  ]}
                />
              </div>
              <div style={{ minWidth: "110px" }}>
                <UiSelect
                  id="ct-days"
                  ariaLabel={mStr.minDays}
                  value={minDays}
                  onValueChange={setMinDays}
                  options={[
                    { value: "0", label: `${mStr.cols.days}: ${mStr.any}` },
                    { value: "7", label: `7 ${mStr.daysUnit}+` },
                    { value: "15", label: `15 ${mStr.daysUnit}+` },
                    { value: "30", label: `30 ${mStr.daysUnit}+` },
                  ]}
                />
              </div>
              <div style={{ minWidth: "116px" }}>
                <UiSelect
                  id="ct-channel"
                  ariaLabel={mStr.esimChannel}
                  value={esimChannel}
                  onValueChange={setEsimChannel}
                  options={[
                    { value: "all", label: `${mStr.esimChannel}: ${t.filters.all}` },
                    { value: "b2c", label: mStr.b2cBadge },
                    { value: "b2b", label: mStr.b2bBadge },
                  ]}
                />
              </div>
            </>
          )}

          <div style={{ minWidth: "118px" }}>
            <UiSelect
              id="ct-prov-sel"
              ariaLabel={t.filters.providers}
              value={provider || "all"}
              onValueChange={(v) => setProvider(v === "all" ? "" : v)}
              options={[
                { value: "all", label: `${t.filters.providers}: ${t.filters.all}` },
                ...visibleProviders.map((p) => ({ value: p.slug, label: p.name })),
              ]}
            />
          </div>

          <input
            id="ct-max-usd"
            className="text-input mono"
            style={{ width: "112px" }}
            type="number"
            min="0"
            step="any"
            value={maxUsdInput}
            onChange={(e) => setMaxUsdInput(e.target.value)}
            placeholder={mStr.maxLbl[market]}
            aria-label={mStr.maxLbl[market]}
          />

          <div className="filter-sort-slot">
            <UiSelect id="ct-sort" ariaLabel={t.filters.sort} value={sort} onValueChange={setSort} options={sortOptions} />
          </div>

          <button type="button" className="btn-ghost btn-compact" onClick={handleReset} title={t.filters.reset}>
            <RotateCcw size={12.5} aria-hidden="true" />
            <span>{t.filters.reset}</span>
          </button>
        </div>

        {/* Row 2: Product-Specific Attribute Toggles & Quick Presets */}
        {market === "vps" && (
          <div className="filter-bar-row">
            <div style={{ minWidth: "106px" }}>
              <UiSelect
                id="ct-vpstype"
                ariaLabel={mStr.vpsType}
                value={vpsType}
                onValueChange={(v) => setVpsType(v as typeof vpsType)}
                options={(["all", "vps_only", "dedicated"] as const).map((vt) => ({
                  value: vt,
                  label: vt === "all" ? `${mStr.vpsType}: ${mStr.vpsTypes.all}` : mStr.vpsTypes[vt],
                }))}
              />
            </div>
            <div style={{ minWidth: "106px" }}>
              <UiSelect
                id="ct-cycle"
                ariaLabel={mStr.billingCycle}
                value={billingCycle}
                onValueChange={setBillingCycle}
                options={(["all", "hourly", "monthly", "quarterly", "semiannual", "annual"] as const).map((c) => ({
                  value: c,
                  label: c === "all" ? `${mStr.billingCycle}: ${mStr.cycles.all}` : mStr.cycles[c],
                }))}
              />
            </div>
            <span className="filter-divider" aria-hidden="true" />
            <button type="button" className={inStockOnly ? "chip-btn active" : "chip-btn"} aria-pressed={inStockOnly} onClick={() => setInStockOnly((v) => !v)}>
              {t.filters.inStockOnly}
            </button>
            <button type="button" className={groupSku ? "chip-btn active" : "chip-btn"} aria-pressed={groupSku} onClick={() => setGroupSku((v) => !v)}>
              {mStr.groupSku}
            </button>
            <button type="button" className={excludeIpv6 ? "chip-btn active" : "chip-btn"} aria-pressed={excludeIpv6} onClick={() => setExcludeIpv6((v) => !v)}>
              {mStr.excludeIpv6}
            </button>
            <button type="button" className={nvmeOnly ? "chip-btn active" : "chip-btn"} aria-pressed={nvmeOnly} onClick={() => setNvmeOnly((v) => !v)}>
              {mStr.nvmeOnly}
            </button>
            <button type="button" className={routeOnly ? "chip-btn active" : "chip-btn"} aria-pressed={routeOnly} onClick={() => setRouteOnly((v) => !v)}>
              {mStr.routeOnly}
            </button>
            <button type="button" className={noSetup ? "chip-btn active" : "chip-btn"} aria-pressed={noSetup} onClick={() => setNoSetup((v) => !v)}>
              {mStr.noSetup}
            </button>
          </div>
        )}

        {market === "llm" && (
          <div className="filter-bar-row">
            <button type="button" className={openWeight ? "chip-btn active" : "chip-btn"} aria-pressed={openWeight} onClick={() => setOpenWeight((v) => !v)}>
              {mStr.openWeight}
            </button>
            <button type="button" className={hasCache ? "chip-btn active" : "chip-btn"} aria-pressed={hasCache} onClick={() => setHasCache((v) => !v)}>
              {mStr.hasCache}
            </button>
            <button
              type="button"
              className={hideFree ? "chip-btn active" : "chip-btn"}
              aria-pressed={hideFree}
              onClick={() => setHideFree((v) => { const n = !v; if (n) setFreeOnly(false); return n; })}
            >
              {mStr.hideFree}
            </button>
            <button
              type="button"
              className={freeOnly ? "chip-btn active" : "chip-btn"}
              aria-pressed={freeOnly}
              onClick={() => setFreeOnly((v) => { const n = !v; if (n) setHideFree(false); return n; })}
            >
              {mStr.freeOnly}
            </button>
            <span className="filter-divider" aria-hidden="true" />
            <span className="filter-label">{mStr.quickLabel}:</span>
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
        )}

        {market === "gpu" && (
          <div className="filter-bar-row">
            <button type="button" className={inStockOnly ? "chip-btn active" : "chip-btn"} aria-pressed={inStockOnly} onClick={() => setInStockOnly((v) => !v)}>
              {t.filters.inStockOnly}
            </button>
            <span className="filter-divider" aria-hidden="true" />
            <span className="filter-label">{mStr.quickLabel}:</span>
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
        )}

        {market === "esim" && (
          <div className="filter-bar-row">
            <button type="button" className={smsOnly ? "chip-btn active" : "chip-btn"} aria-pressed={smsOnly} onClick={() => setSmsOnly((v) => !v)}>
              {mStr.smsOnly}
            </button>
            <span className="filter-divider" aria-hidden="true" />
            <span className="filter-label">{mStr.quickLabel}:</span>
            <button type="button" className={queryInput === "" ? "chip-btn active" : "chip-btn"} onClick={() => { setQueryInput(""); setDebouncedQuery(""); }}>
              {t.filters.all}
            </button>
            {ESIM_PRESETS.map((q) => (
              <button
                key={q}
                type="button"
                className={queryInput.toLowerCase() === q.toLowerCase() ? "chip-btn active" : "chip-btn"}
                onClick={() => { setQueryInput(q); setDebouncedQuery(q); }}
              >
                {mStr.esimCountries[q] || q}
              </button>
            ))}
            <span style={{ fontSize: "11.5px", color: "var(--ink-muted)", marginLeft: "auto" }}>{mStr.esimNotice}</span>
          </div>
        )}

        {market === "domains" && cloudSub === "domain" && (
          <div className="filter-bar-row">
            <span className="filter-label">{mStr.quickLabel}:</span>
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
        )}
      </section>

      <section className="radar-shell" aria-label="Market comparison workspace">
        <div className="radar-main">
          {activeFilterChips.length > 0 && (
            <div className="active-filter-bar">
              {activeFilterChips.map((chip) => (
                <button key={chip.key} type="button" className="active-pill" onClick={chip.clear}>
                  <span>{chip.label}</span>
                  <X size={11.5} aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                className="btn-ghost"
                style={{ height: "25px", padding: "0 9px", fontSize: "11.5px", marginLeft: "auto" }}
                onClick={handleReset}
              >
                {mStr.clearFilters}
              </button>
            </div>
          )}

          <div className="table-wrap">
            <table className={`spec-table${loading && items.length > 0 ? " table-refreshing" : ""}`}>
              <thead>
                {market === "vps" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{mStr.cols.vcpu}</th>
                    <th>{renderSortTh(mStr.cols.ram, "ram_desc")}</th>
                    <th className="col-hide-sm">{renderSortTh(mStr.cols.disk, "disk_desc")}</th>
                    <th className="col-hide-sm">{t.table.region}</th>
                    <th>{t.table.stock}</th>
                    <th className="col-num">{renderSortTh(t.table.price, "price_asc", "price_desc")}</th>
                    <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                  </tr>
                )}
                {market === "llm" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{renderSortTh(mStr.cols.ctx, "ctx_desc")}</th>
                    <th className="col-num">{renderSortTh(mStr.cols.in1m, "input_asc")}</th>
                    <th className="col-num">{renderSortTh(mStr.cols.out1m, "output_asc")}</th>
                    <th className="col-hide-sm col-num">{mStr.cols.blended}</th>
                    <th className="col-hide-sm">{mStr.cols.extra}</th>
                    <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                  </tr>
                )}
                {market === "gpu" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{renderSortTh(mStr.cols.vram, "vram_desc")}</th>
                    <th className="col-hide-sm">{mStr.cols.interconnect}</th>
                    <th className="col-hide-sm">{mStr.cols.hostSpec}</th>
                    <th className="col-hide-sm">{mStr.cols.nodes}</th>
                    <th>{t.table.stock}</th>
                    <th className="col-num">{renderSortTh(mStr.cols.hourly, "price_asc", "price_desc")}</th>
                    <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                  </tr>
                )}
                {market === "esim" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{mStr.cols.data}</th>
                    <th>{mStr.cols.days}</th>
                    <th className="col-num">{renderSortTh(mStr.cols.perGb, "unit_asc")}</th>
                    <th className="col-hide-sm">{mStr.cols.operators}</th>
                    <th className="col-hide-sm">{mStr.cols.ipSms}</th>
                    <th className="col-num">{renderSortTh(mStr.cols.totalPrice, "price_asc", "price_desc")}</th>
                    <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                  </tr>
                )}
                {market === "domains" && cloudSub === "domain" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th className="col-num">{renderSortTh(mStr.cols.reg, "price_asc", "price_desc")}</th>
                    <th className="col-num">{renderSortTh(mStr.cols.renew, "renewal_asc")}</th>
                    <th className="col-hide-sm col-num">{mStr.cols.renewRatio}</th>
                    <th className="col-hide-sm col-num">{mStr.cols.transfer}</th>
                    <th className="col-num">{renderSortTh(mStr.cols.tco3, "tco3_asc")}</th>
                    <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                  </tr>
                )}
                {market === "domains" && cloudSub === "infra" && (
                  <tr>
                    <th>{t.table.planProvider}</th>
                    <th>{mStr.cols.engine}</th>
                    <th className="col-hide-sm">{mStr.cols.egress}</th>
                    <th className="col-hide-sm">{mStr.cols.freeTier}</th>
                    <th className="col-num">{renderSortTh(t.table.price, "price_asc", "price_desc")}</th>
                    <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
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
                      const rowDesc = buildOfferRowSubtitle(o, locale);
                      return (
                        <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} tabIndex={0} onClick={() => void openInspector(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
                          <td>
                            <div className="plan-cell">
                              <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                              <div className="plan-cell-body">
                                <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                  <span>{o.title}</span>
                                  {isIpv6Only && <span className="tag-badge tag-warn">{mStr.ipv6Badge}</span>}
                                  {routeTag && <span className="tag-badge tag-blue">{routeTag}</span>}
                                  {cycleLockLabel && <span className="tag-badge tag-amber">{cycleLockLabel}</span>}
                                </span>
                                <span className="plan-sub">{o.provider_name}</span>
                                {rowDesc && <span className="plan-desc-sub" title={rowDesc}>{rowDesc}</span>}
                              </div>
                            </div>
                          </td>
                          <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{cpuLabel}</td>
                          <td className="mono" style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap" }}>
                            {ramVal}
                            {s.ecc ? <span className="tag-badge" style={{ marginLeft: "5px" }}>ECC</span> : null}
                          </td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                            <div>{diskLabel}</div>
                            {bwLabel && <span className="price-sub">{mStr.trafficPrefix}{bwLabel}</span>}
                          </td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                            <div className="dc-cell">
                              <span className="dc-main" title={dcPrimary}>{dcPrimary}</span>
                              {extraDcCount > 0 && (
                                <span className="tag-badge tag-blue" title={skuDcs.join(", ")}>
                                  +{extraDcCount} {mStr.moreDcs}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className={`stock-pill ${stockClass(o.stock_status)}`}>
                              <span className="stock-dot" />
                              {stockLabel(o.stock_status)}
                            </span>
                          </td>
                          <td className="col-num">
                            <span className="price-main">
                              {formatCurrency(o.price_amount, o.currency, o.price_basis === "hour")}
                              {formatCycle(o.price_basis, o.billing_cycle, locale)}
                            </span>
                            {o.price_basis !== "hour" && (s.hourly_usd > 0 || s.hourly_eur > 0) && (
                              <span className="price-sub">{formatCurrency(s.hourly_usd ?? s.hourly_eur, s.hourly_usd ? "USD" : "EUR", true)}{mStr.perHr}</span>
                            )}
                            {s.setup_fee_unknown && <span className="price-sub">{t.compare.setupFee} · {t.table.unknown}</span>}
                            {o.setup_fee > 0 && firstYrMonthly != null && (
                              <span className="price-sub">
                                + {formatCurrency(o.setup_fee, o.currency)} ({mStr.setupFirstYrShort} {formatCurrency(firstYrMonthly, o.currency)})
                              </span>
                            )}
                            {o.price_basis !== "hour" && o.billing_cycle !== "monthly" && o.normalized_monthly_usd != null && (
                              <span className="price-sub">≈ ${o.normalized_monthly_usd.toFixed(2)}{mStr.perMo}</span>
                            )}
                            {renderApproxCny(o.normalized_monthly_usd ?? o.price_amount, o.normalized_monthly_usd != null ? "USD" : o.currency, o.price_basis === "hour" ? mStr.perHr : mStr.perMo)}
                          </td>
                          {renderRowActions(o)}
                        </tr>
                      );
                    }

                    if (market === "llm") {
                      const inP = typeof s.input_per_1m === "number" ? s.input_per_1m : null;
                      const outP = typeof s.output_per_1m === "number" ? s.output_per_1m : o.price_amount;
                      const blended = typeof s.blended_per_1m === "number" ? s.blended_per_1m : null;
                      const cacheP = typeof s.cache_read_1m === "number" && s.cache_read_1m > 0 ? s.cache_read_1m : null;
                      const isFree = (inP === 0 || inP === null) && outP === 0;
                      const ctxLabel = typeof s.context_length === "number" && s.context_length > 0 ? `${Math.round(s.context_length / 1000)}K` : "—";
                      const maxOut = typeof s.max_output_tokens === "number" && s.max_output_tokens > 0 ? `${Math.round(s.max_output_tokens / 1000)}K out` : "";
                      const extra = [
                        typeof s.modality === "string" && /image|audio|video|file/i.test(s.modality) ? (s.modality.toLowerCase().includes("image") ? "Vision" : "Multi") : "",
                        s.supports_reasoning ? "Reasoning" : "",
                        s.supports_tools ? "Tools" : "",
                        s.quantization ? String(s.quantization) : "",
                        s.is_open_weight ? "Open" : "",
                      ].filter(Boolean).join(" · ") || "—";
                      return (
                        <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} tabIndex={0} onClick={() => void openInspector(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
                          <td>
                            <div className="plan-cell">
                              <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                              <div className="plan-cell-body">
                                <span className="plan-title">
                                  {o.title}
                                  {isFree && <span className="tag-badge tag-restock" style={{ marginLeft: "6px" }}>{mStr.freeBadge}</span>}
                                </span>
                                <span className="plan-sub">{o.provider_name}</span>
                              </div>
                            </div>
                          </td>
                          <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                            <div>{ctxLabel}</div>
                            {maxOut && <span className="price-sub">{maxOut}</span>}
                          </td>
                          <td className="mono col-num" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>
                            {inP != null ? (inP === 0 ? "$0" : `$${inP < 0.01 ? inP.toFixed(4) : inP.toFixed(2)}`) : "—"}
                            {inP != null && inP > 0 && renderApproxCny(inP, "USD", "/1M")}
                          </td>
                          <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 800, whiteSpace: "nowrap" }}>
                            {outP === 0 ? "$0" : `$${outP < 0.01 ? outP.toFixed(4) : outP.toFixed(2)}`}
                            {outP > 0 && renderApproxCny(outP, "USD", "/1M")}
                          </td>
                          <td className="mono col-hide-sm col-num" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                            <div>{blended != null ? (blended === 0 ? "$0" : `$${blended < 0.01 ? blended.toFixed(4) : blended.toFixed(2)}`) : "—"}</div>
                            {cacheP != null && <span className="price-sub">Cache ${cacheP < 0.01 ? cacheP.toFixed(4) : cacheP.toFixed(2)}</span>}
                          </td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>{extra}</td>
                          {renderRowActions(o)}
                        </tr>
                      );
                    }

                    if (market === "gpu") {
                      const vram = s.vram_gb ? `${s.vram_gb} GB` : "—";
                      const hostSpec = [s.vcpu ? `${s.vcpu} vCPU` : "", s.ram_gb ? `${s.ram_gb} GB RAM` : "", s.disk_gb ? `${s.disk_gb} GB` : ""].filter(Boolean).join(" · ") || "—";
                      const isRunpodOverlap = o.provider_slug === "shadeform" && (String(s.cloud || "").toLowerCase() === "runpod" || s.direct_source === "runpod");
                      const tierSub = [
                        typeof s.spot_price === "number" && s.spot_price > 0 ? `Spot $${s.spot_price.toFixed(2)}` : "",
                        typeof s.community_price === "number" && s.community_price > 0 ? `Com $${s.community_price.toFixed(2)}` : "",
                        typeof s.secure_price === "number" && s.secure_price > 0 ? `Sec $${s.secure_price.toFixed(2)}` : "",
                      ].filter(Boolean).join(" / ");
                      return (
                        <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} tabIndex={0} onClick={() => void openInspector(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
                          <td>
                            <div className="plan-cell">
                              <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                              <div className="plan-cell-body">
                                <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                  <span>{o.title}</span>
                                  {isRunpodOverlap && <span className="tag-badge">{mStr.runpodOverlap}</span>}
                                </span>
                                <span className="plan-sub">{o.provider_name}</span>
                              </div>
                            </div>
                          </td>
                          <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>{vram}</td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{s.interconnect || "—"}</td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{hostSpec}</td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{o.datacenter || "—"}</td>
                          <td>
                            <span className={`stock-pill ${stockClass(o.stock_status)}`}>
                              <span className="stock-dot" />
                              {stockLabel(o.stock_status)}
                            </span>
                          </td>
                          <td className="col-num">
                            <span className="price-main">{formatCurrency(o.price_amount, o.currency)}{mStr.perHr}</span>
                            {tierSub && <span className="price-sub">{tierSub}</span>}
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
                      const opLbl = s.operators ? String(s.operators).slice(0, 28) : "—";
                      const ipSms = [
                        s.ip_route ? `IP: ${s.ip_route}` : "",
                        s.sms === "Yes" ? "SMS" : "",
                        s.reloadable === "Yes" ? mStr.topUp : "",
                      ].filter(Boolean).join(" · ") || "—";
                      const isB2B = o.provider_slug === "esimaccess" || (o.tags || []).includes("b2b-wholesale");
                      return (
                        <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} tabIndex={0} onClick={() => void openInspector(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
                          <td>
                            <div className="plan-cell">
                              <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                              <div className="plan-cell-body">
                                <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                  <span>{o.title}</span>
                                  <span className={`tag-badge ${isB2B ? "tag-amber" : "tag-restock"}`}>
                                    {isB2B ? mStr.b2bBadge : mStr.b2cBadge}
                                  </span>
                                </span>
                                <span className="plan-sub">{o.provider_name} · {o.datacenter || t.regions[o.region] || o.region}</span>
                              </div>
                            </div>
                          </td>
                          <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>{dataLbl}</td>
                          <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{daysLbl}</td>
                          <td className="mono col-num" style={{ fontSize: "12px", fontWeight: 700, color: "var(--accent)", whiteSpace: "nowrap" }}>{perGb}</td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                            <div>{opLbl}</div>
                            {s.speed && <span className="price-sub">{String(s.speed)}</span>}
                          </td>
                          <td className="mono col-hide-sm" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>{ipSms}</td>
                          <td className="col-num">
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
                      const ratio = ren != null && reg > 0 ? ren / reg : null;
                      return (
                        <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} tabIndex={0} onClick={() => void openInspector(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
                          <td>
                            <div className="plan-cell">
                              <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                              <div className="plan-cell-body">
                                <span className="plan-title mono">{tld}</span>
                                <span className="plan-sub">
                                  {o.provider_name}
                                  {o.provider_slug === "cloudflare_registrar" ? ` · ${mStr.cfDnsHint}` : ""}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="mono col-num" style={{ fontSize: "12.5px", whiteSpace: "nowrap" }}>${reg.toFixed(2)}</td>
                          <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 800, whiteSpace: "nowrap" }}>
                            {ren != null ? `$${ren.toFixed(2)}${mStr.perYr}` : "—"}
                            {ren != null && renderApproxCny(ren, "USD", mStr.perYr)}
                          </td>
                          <td className="mono col-hide-sm col-num" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                            {ratio != null ? (
                              <span className={ratio >= 2.5 ? "tag-badge tag-warn" : ratio >= 1.5 ? "tag-badge tag-amber" : "tag-badge"}>
                                {ratio.toFixed(1)}×
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="mono col-hide-sm col-num" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                            {trn != null ? `$${trn.toFixed(2)}` : "—"}
                          </td>
                          <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 800, color: "var(--accent)", whiteSpace: "nowrap" }}>
                            {tco3 != null ? `$${tco3.toFixed(2)}` : "—"}
                            {tco3 != null && renderApproxCny(tco3, "USD", "")}
                          </td>
                          {renderRowActions(o)}
                        </tr>
                      );
                    }

                    // Cloud Infra (DB / Object Storage)
                    const eng = [s.engine || o.sub_category, s.nodes ? `${s.nodes}-node` : ""].filter(Boolean).join(" · ") || "—";
                    const notes = [s.free_tier, s.vcpu ? `${s.vcpu} vCPU` : "", s.ram_gb ? `${s.ram_gb} GB RAM` : "", s.disk_gb ? `${s.disk_gb} GB` : ""].filter(Boolean).join(" · ") || "—";
                    return (
                      <tr key={o.id} className={`clickable${selectedId === o.id ? " selected" : ""}`} tabIndex={0} onClick={() => void openInspector(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
                        <td>
                          <div className="plan-cell">
                            <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                            <div className="plan-cell-body">
                              <span className="plan-title">{o.title}</span>
                              <span className="plan-sub">{o.provider_name}</span>
                            </div>
                          </div>
                        </td>
                        <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{eng}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{s.egress_fee || "—"}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>{notes}</td>
                        <td className="col-num">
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
                      {market === "vps" && inStockOnly && (provider === "lightsail" || provider === "scaleway") ? (
                        <>
                          <p>{t.providerNotes[provider]}</p>
                          <button type="button" className="chip-btn" onClick={() => setInStockOnly(false)}>
                            {t.filters.stock} · {t.filters.all}
                          </button>
                        </>
                      ) : <div>{t.table.empty}</div>}
                      {crossMarkets.length > 0 && (
                        <div style={{ marginTop: "12px", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span style={{ fontSize: "12px" }}>{mStr.crossMarketHint}:</span>
                          {crossMarkets.map(({ market: mk, sub, label, count }) => (
                            <button
                              key={sub ? `${mk}:${sub}` : mk}
                              type="button"
                              className="chip-btn active"
                              onClick={() => {
                                const keepQ = debouncedQuery;
                                setItems([]);
                                setLoading(true);
                                setMarket(mk);
                                if (sub) setCloudSub(sub);
                                setProvider("");
                                setQueryInput(keepQ);
                                setDebouncedQuery(keepQ);
                                setSort("relevance");
                              }}
                            >
                              {label} ({count}+) →
                            </button>
                          ))}
                        </div>
                      )}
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
        onClick={closeDrawer}
      />
      <aside
        ref={drawerRef}
        className={drawerOpen ? "drawer-panel open" : "drawer-panel"}
        role="dialog"
        aria-modal={drawerOpen}
        aria-hidden={!drawerOpen}
        aria-label={t.drawer.planInspectorTitle}
      >
        <div className="drawer-head">
          <div className="plan-cell">
            {detail && <ProviderMark slug={detail.offer.provider_slug} name={detail.offer.provider_name} size="lg" />}
            <div className="plan-cell-body">
              <h2 style={{ margin: 0, fontSize: "17px", fontWeight: 800 }}>
                {detail?.offer.title || "—"}
              </h2>
              <div className="mono" style={{ fontSize: "12px", color: "var(--ink-muted)", marginTop: "4px" }}>
                {detail
                  ? `${detail.offer.provider_name} · ${formatDatacenter(detail.offer.datacenter, t.regions[detail.offer.region] || detail.offer.region.toUpperCase(), locale)} · ${summarizeSpecs(detail.offer)}`
                  : "—"}
              </div>
            </div>
          </div>
          <button
            ref={drawerCloseRef}
            type="button"
            className="btn-ghost btn-compact"
            aria-label={t.drawer.close}
            onClick={closeDrawer}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="drawer-body">
          <div>
            <div className="filter-label" style={{ marginBottom: "8px" }}>{t.drawer.historyTitle}</div>
            <div className="spark-box">
              {detailLoading || !detail ? (
                <span className="sk sk-spark" />
              ) : (
                <PriceHistoryChart offer={detail.offer} history={detail.history} locale={locale} t={t} maxLogRows={6} />
              )}
            </div>
          </div>

          {detail && (
            <>
              <SetupTcoStrip offer={detail.offer} locale={locale} showCny={showCny} fxRates={fxRates} />

              <div className="kv-list">
                <div className="kv-row">
                  <span className="kv-k">{t.drawer.provider}</span>
                  <span className="kv-v">{detail.offer.provider_name}</span>
                </div>
                <div className="kv-row">
                  <span className="kv-k">{t.drawer.region}</span>
                  <span className="kv-v">
                    {formatDatacenter(detail.offer.datacenter, t.regions[detail.offer.region] || detail.offer.region.toUpperCase(), locale)}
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

              <OfferVariantsList
                variants={detail.variants || []}
                currentId={detail.offer.id}
                locale={locale}
                t={t}
                planBase={planBase}
                onSelectVariant={(v) => void openInspector(v)}
              />

              {(() => {
                const desc = buildOfferDescription(detail.offer, locale);
                if (!desc) return null;
                return (
                  <div className="offer-summary-box">
                    <div className="filter-label" style={{ marginBottom: "6px" }}>{t.drawer.summaryTitle}</div>
                    <p className="offer-summary-text">{desc}</p>
                  </div>
                );
              })()}

              <div>
                <div className="filter-label" style={{ marginBottom: "8px" }}>{t.drawer.specsTitle}</div>
                <div className="kv-list">
                  {Object.entries(detail.offer.specs || {})
                    .filter(([k, v]) => k !== "legacy_slug" && k !== "setup_fee_unknown" && v !== null && v !== "" && !(Array.isArray(v) && !v.length))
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
            <a
              className="btn-primary"
              style={{ height: "38px" }}
              href={detail.offer.buy_url || detail.offer.source_url}
              target="_blank"
              rel={detail.offer.is_affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
              data-outbound-buy="1"
              data-outbound-affiliate={detail.offer.is_affiliate ? "1" : "0"}
              data-outbound-title={detail.offer.title}
              data-outbound-provider={detail.offer.provider_name}
              data-outbound-price={`${formatCurrency(detail.offer.price_amount, detail.offer.currency)} / ${formatCycle(detail.offer.billing_cycle, locale)}`}
            >
              <span>{t.drawer.verifyCta}</span>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className={compareIds.has(detail.offer.id) ? "btn-primary btn-compact" : "btn-ghost btn-compact"}
                style={{ flex: 1 }}
                disabled={!compareIds.has(detail.offer.id) && compareIds.size >= MAX_COMPARE_ITEMS}
                onClick={() => toggleCompareOffer(detail.offer, locale)}
              >
                {compareIds.has(detail.offer.id) ? <Check size={12.5} aria-hidden="true" /> : <Plus size={12.5} aria-hidden="true" />}
                <span>{compareIds.has(detail.offer.id) ? t.compare.addedBtn : t.compare.addBtn}</span>
              </button>
              <button
                type="button"
                className={watchIds.includes(detail.offer.id) ? "btn-ghost btn-compact active" : "btn-ghost btn-compact"}
                style={{ flex: 1 }}
                aria-pressed={watchIds.includes(detail.offer.id)}
                onClick={() => toggleWatchlistId(detail.offer.id)}
              >
                <Star size={12.5} fill={watchIds.includes(detail.offer.id) ? "currentColor" : "none"} aria-hidden="true" />
                <span>{watchIds.includes(detail.offer.id) ? mStr.watchSaved : mStr.watchAdd}</span>
              </button>
            </div>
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
