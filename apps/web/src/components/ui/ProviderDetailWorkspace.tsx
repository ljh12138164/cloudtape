import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, RotateCcw, Search } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import type { SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, type OfferDTO, type ProviderDTO } from "@/lib/api";
import { useCnyPreference } from "@/lib/cnyStore";
import {
  COMPARE_EVENT,
  MAX_COMPARE_ITEMS,
  readCompareList,
  toggleCompareOffer,
  type CompareEntry,
} from "@/lib/compareStore";
import { getProviderPolicyRows } from "@/lib/providerPolicies";
import { formatBandwidth, formatCNY, formatDatacenter, formatUpdatedAt, latestIso, toApproxCNY } from "@/lib/specLabels";
import { TableSkeletonRows } from "./SkeletonRows";
import { UiSelect } from "./UiSelect";

interface ProviderDetailWorkspaceProps {
  slug: string;
  category: string;
  locale: SupportedLocale;
  t: Dictionary;
  planBase: string;
  initialProvider: ProviderDTO | null;
  initialOffers: OfferDTO[];
  initialTotal: number;
}

type ProviderViewKind = "vps" | "llm" | "gpu" | "esim" | "domain" | "infra";

function resolveKind(slug: string, category: string): ProviderViewKind {
  if (category === "vps") return "vps";
  if (category === "esim") return "esim";
  if (category === "ai") {
    return slug === "openrouter" || slug === "deepinfra" || slug === "huggingface_router" ? "llm" : "gpu";
  }
  if (slug === "porkbun" || slug === "cloudflare_registrar") return "domain";
  return "infra";
}

function defaultSortForKind(kind: ProviderViewKind): string {
  if (kind === "domain") return "renewal_asc";
  if (kind === "llm") return "output_asc";
  if (kind === "esim") return "unit_asc";
  return "price_asc";
}

function formatLlmCapabilities(s: Record<string, any>): string {
  const tags: string[] = [];
  if (typeof s.modality === "string" && /image|audio|video|file/i.test(s.modality)) {
    tags.push(s.modality.toLowerCase().includes("image") ? "Vision" : "Multimodal");
  }
  if (s.supports_reasoning) tags.push("Reasoning");
  if (s.supports_tools) tags.push("Tools");
  if (s.quantization) tags.push(String(s.quantization));
  if (s.is_open_weight) tags.push("Open");
  return tags.join(" · ") || "—";
}

export function ProviderDetailWorkspace({
  slug,
  category,
  locale,
  t,
  planBase,
  initialProvider,
  initialOffers,
  initialTotal,
}: ProviderDetailWorkspaceProps) {
  const mStr = MARKET_STRINGS[locale];
  const kind = resolveKind(slug, category);
  const defSort = defaultSortForKind(kind);
  const pageSize = 60;

  const [provider, setProvider] = useState<ProviderDTO | null>(initialProvider);
  const [offers, setOffers] = useState<OfferDTO[]>(initialOffers);
  const [total, setTotal] = useState<number>(initialTotal);
  const [offset, setOffset] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(initialOffers.length === 0);
  const [qInput, setQInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState<string>(defSort);
  const [compareIds, setCompareIds] = useState<Set<number>>(new Set());
  const [updatedLabel, setUpdatedLabel] = useState<string>("");
  const [urlReady, setUrlReady] = useState<boolean>(false);
  const { showCny, toggleCny, fxRates } = useCnyPreference(locale === "zh");

  const prevQRef = useRef("");
  const reqSeqRef = useRef(0);

  useEffect(() => {
    const sync = (list?: CompareEntry[]) => setCompareIds(new Set((list ?? readCompareList()).map((x) => x.id)));
    sync();
    const onCustom = (e: Event) => sync((e as CustomEvent<CompareEntry[]>).detail);
    window.addEventListener(COMPARE_EVENT, onCustom);
    return () => window.removeEventListener(COMPARE_EVENT, onCustom);
  }, []);

  // Hydrate filters from URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qParam = (params.get("q") || "").trim();
    if (qParam) {
      setQInput(qParam);
      setDebouncedQ(qParam);
      prevQRef.current = qParam;
    }
    if (params.get("stock") === "in_stock") setInStockOnly(true);
    const sortParam = params.get("sort");
    if (sortParam) setSort(sortParam);
    else if (qParam) setSort("relevance");
    setUrlReady(true);
  }, []);

  // Load provider metadata once
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/v1/providers/${encodeURIComponent(slug)}?limit=1`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { provider?: ProviderDTO } | null) => {
        if (!ctrl.signal.aborted && d?.provider) setProvider(d.provider);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [slug]);

  useEffect(() => {
    if (!urlReady) return;
    const timer = window.setTimeout(() => setDebouncedQ(qInput.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [urlReady, qInput]);

  useEffect(() => {
    if (!urlReady) return;
    const prev = prevQRef.current;
    prevQRef.current = debouncedQ;
    if (debouncedQ && !prev) {
      setSort((cur) => (cur === defSort ? "relevance" : cur));
    } else if (!debouncedQ && prev) {
      setSort((cur) => (cur === "relevance" ? defSort : cur));
    }
  }, [urlReady, debouncedQ, defSort]);

  // Sync URL query params
  useEffect(() => {
    if (!urlReady) return;
    const p = new URLSearchParams();
    if (debouncedQ) p.set("q", debouncedQ);
    if (inStockOnly) p.set("stock", "in_stock");
    if (sort !== defSort) p.set("sort", sort);
    const qs = p.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (nextUrl !== window.location.pathname + window.location.search) {
      window.history.replaceState({}, "", nextUrl);
    }
  }, [urlReady, debouncedQ, inStockOnly, sort, defSort]);

  // Server-side query so full catalog (eSIM 3,200+, Porkbun 600+, OpenRouter 480+, etc.) is searchable & paginated
  const loadOffers = useCallback(
    async (nextOffset: number, append: boolean) => {
      const seq = ++reqSeqRef.current;
      setLoading(true);
      const p = new URLSearchParams();
      p.set("provider", slug);
      if (kind === "vps") p.set("group_sku", "1");
      if (inStockOnly && (kind === "vps" || kind === "gpu")) p.set("stock", "in_stock");
      if (debouncedQ) p.set("q", debouncedQ);
      p.set("sort", sort);
      p.set("limit", String(pageSize));
      p.set("offset", String(nextOffset));

      try {
        const r = await fetch(`/api/v1/offers?${p.toString()}`);
        if (!r.ok || seq !== reqSeqRef.current) return;
        const d = (await r.json()) as { total?: number; items?: OfferDTO[] };
        if (seq !== reqSeqRef.current) return;
        setTotal(d.total ?? 0);
        setOffset(nextOffset);
        setOffers((prev) => (append ? [...prev, ...(d.items || [])] : d.items || []));
      } catch {
      } finally {
        if (seq === reqSeqRef.current) setLoading(false);
      }
    },
    [slug, kind, inStockOnly, debouncedQ, sort],
  );

  useEffect(() => {
    if (!urlReady) return;
    void loadOffers(0, false);
  }, [urlReady, loadOffers]);

  useEffect(() => {
    const ts = provider?.last_success_at || provider?.last_run_at || latestIso(offers.map((o) => o.last_seen_at));
    setUpdatedLabel(formatUpdatedAt(ts, locale));
  }, [provider, offers, locale]);

  const policyRows = useMemo(() => getProviderPolicyRows(slug, category, locale), [slug, category, locale]);

  const sortOptions = useMemo(() => {
    const withRel = (opts: Array<{ value: string; label: string }>) =>
      debouncedQ || sort === "relevance" ? [{ value: "relevance", label: mStr.sorts.relevance }, ...opts] : opts;
    if (kind === "vps") {
      return withRel([
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "price_desc", label: mStr.sorts.price_desc },
        { value: "ram_desc", label: mStr.sorts.ram_desc },
        { value: "disk_desc", label: mStr.sorts.disk_desc },
      ]);
    }
    if (kind === "llm") {
      return withRel([
        { value: "output_asc", label: mStr.sorts.output_asc },
        { value: "input_asc", label: mStr.sorts.input_asc },
        { value: "ctx_desc", label: mStr.sorts.ctx_desc },
      ]);
    }
    if (kind === "gpu") {
      return withRel([
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "vram_desc", label: mStr.sorts.vram_desc },
        { value: "price_desc", label: mStr.sorts.price_desc },
      ]);
    }
    if (kind === "esim") {
      return withRel([
        { value: "unit_asc", label: mStr.sorts.unit_asc },
        { value: "price_asc", label: mStr.sorts.price_asc },
        { value: "price_desc", label: mStr.sorts.price_desc },
      ]);
    }
    if (kind === "domain") {
      return withRel([
        { value: "renewal_asc", label: mStr.sorts.renewal_asc },
        { value: "tco3_asc", label: mStr.sorts.tco3_asc },
        { value: "price_asc", label: mStr.sorts.price_asc },
      ]);
    }
    return withRel([
      { value: "price_asc", label: mStr.sorts.price_asc },
      { value: "price_desc", label: mStr.sorts.price_desc },
    ]);
  }, [kind, mStr, debouncedQ, sort]);

  const stockLabel = (st: string) =>
    st === "in_stock" ? t.table.inStock : st === "low_stock" ? t.table.lowStock : st === "out_of_stock" ? t.table.outOfStock : t.table.unknown;
  const stockCls = (st: string) => (st === "in_stock" ? "stock-in" : st === "low_stock" ? "stock-low" : "stock-out");

  const renderApproxCny = (amount: number, currency: string, suffix: string) => {
    if (!showCny || amount <= 0) return null;
    const cny = toApproxCNY(amount, currency, fxRates);
    if (cny == null) return null;
    return <span className="price-sub">≈ {formatCNY(cny)}{suffix}</span>;
  };

  const renderActions = (o: OfferDTO) => {
    const inCompare = compareIds.has(o.id);
    const disabled = !inCompare && compareIds.size >= MAX_COMPARE_ITEMS;
    return (
      <td className="col-num" style={{ whiteSpace: "nowrap" }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", justifyContent: "flex-end" }}>
          <button
            type="button"
            disabled={disabled}
            className={inCompare ? "compare-mini-btn active" : "compare-mini-btn"}
            title={disabled ? t.compare.maxTip : t.compare.addBtn}
            onClick={() => toggleCompareOffer(o, locale)}
          >
            {inCompare ? <Check size={11} aria-hidden="true" /> : <Plus size={11} aria-hidden="true" />}
            <span>{inCompare ? t.compare.addedBtn : t.compare.addBtn}</span>
          </button>
          <a
            className="inspect-link"
            href={o.is_ephemeral ? (o.buy_url || o.source_url) : `${planBase}?id=${o.id}`}
            target={o.is_ephemeral ? "_blank" : undefined}
            rel={o.is_ephemeral ? (o.is_affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer") : undefined}
            data-outbound-buy={o.is_ephemeral ? "1" : undefined}
            data-outbound-affiliate={o.is_ephemeral && o.is_affiliate ? "1" : undefined}
            data-outbound-title={o.is_ephemeral ? o.title : undefined}
            data-outbound-provider={o.is_ephemeral ? o.provider_name : undefined}
            data-outbound-price={o.is_ephemeral ? formatCurrency(o.price_amount, o.currency) : undefined}
          >
            {t.table.inspect} →
          </a>
        </div>
      </td>
    );
  };

  const colCount = kind === "vps" ? 10 : kind === "esim" || kind === "gpu" ? 8 : kind === "llm" || kind === "domain" ? 7 : 6;

  return (
    <>
      {policyRows.length > 0 && (
        <section className="policy-strip" aria-label={mStr.compareMeta.secPolicy}>
          {policyRows.map((row) => (
            <div className="policy-cell" key={row.key}>
              <span className="policy-lbl">{row.label}</span>
              <span className="policy-val">{row.value}</span>
            </div>
          ))}
        </section>
      )}

      <div className="sticky-filter-bar" style={{ marginTop: "14px" }} aria-label={t.filters.search}>
        <div className="filter-bar-row">
          <div className="ct-input-wrap" style={{ flex: "1 1 200px", maxWidth: "280px" }}>
            <Search size={13} className="ct-input-icon" aria-hidden="true" />
            <input
              className="text-input"
              type="search"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              placeholder={mStr.searchPh[kind === "domain" || kind === "infra" ? "domains" : kind]}
            />
          </div>

          {(kind === "vps" || kind === "gpu") && (
            <button
              type="button"
              className={inStockOnly ? "chip-btn active" : "chip-btn"}
              aria-pressed={inStockOnly}
              onClick={() => setInStockOnly((v) => !v)}
            >
              {t.filters.inStockOnly}
            </button>
          )}

          <button type="button" className={showCny ? "chip-btn active" : "chip-btn"} aria-pressed={showCny} onClick={toggleCny}>
            {showCny ? mStr.cnyHint : mStr.cnyBtn}
          </button>

          <span className="update-stamp" style={{ visibility: updatedLabel ? "visible" : "hidden" }}>
            <span className="update-dot" aria-hidden="true" />
            <span>{updatedLabel || "—"}</span>
          </span>

          <span className="tag-badge mono">{offers.length} / {total.toLocaleString()}</span>

          <div className="filter-sort-slot">
            <UiSelect id="pd-sort" ariaLabel={t.filters.sort} value={sort} onValueChange={setSort} options={sortOptions} />
          </div>

          {(qInput || inStockOnly || sort !== defSort) && (
            <button
              type="button"
              className="btn-ghost btn-compact"
              onClick={() => {
                setQInput("");
                setDebouncedQ("");
                setInStockOnly(false);
                setSort(defSort);
              }}
            >
              <RotateCcw size={12.5} aria-hidden="true" />
              <span>{t.filters.reset}</span>
            </button>
          )}
        </div>
      </div>

      <div className="panel-box">
        <div className="table-wrap">
          <table className={`spec-table${loading && offers.length > 0 ? " table-refreshing" : ""}`}>
            <thead>
              {kind === "vps" && (
                <tr>
                  <th>{t.table.planProvider}</th>
                  <th>{mStr.cols.vcpu}</th>
                  <th>{mStr.cols.ram}</th>
                  <th>{mStr.cols.disk}</th>
                  <th className="col-hide-sm">{mStr.cols.traffic}</th>
                  <th className="col-hide-sm">{t.table.region}</th>
                  <th className="col-hide-sm">{mStr.cols.ipv4Route}</th>
                  <th>{t.table.stock}</th>
                  <th className="col-num">{t.table.price}</th>
                  <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                </tr>
              )}
              {kind === "llm" && (
                <tr>
                  <th>{t.table.planProvider}</th>
                  <th>{mStr.cols.ctx}</th>
                  <th className="col-hide-sm">{mStr.cols.extra}</th>
                  <th className="col-num">{mStr.cols.in1m}</th>
                  <th className="col-num">{mStr.cols.out1m}</th>
                  <th className="col-hide-sm col-num">{mStr.cols.blended}</th>
                  <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                </tr>
              )}
              {kind === "gpu" && (
                <tr>
                  <th>{t.table.planProvider}</th>
                  <th>{mStr.cols.vram}</th>
                  <th className="col-hide-sm">{mStr.cols.interconnect}</th>
                  <th className="col-hide-sm">{mStr.cols.hostSpec}</th>
                  <th className="col-hide-sm">{mStr.cols.nodes}</th>
                  <th>{t.table.stock}</th>
                  <th className="col-num">{mStr.cols.hourly}</th>
                  <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                </tr>
              )}
              {kind === "esim" && (
                <tr>
                  <th>{t.table.planProvider}</th>
                  <th>{mStr.cols.data}</th>
                  <th>{mStr.cols.days}</th>
                  <th className="col-hide-sm">{mStr.cols.operators}</th>
                  <th className="col-hide-sm">{mStr.cols.ipSms}</th>
                  <th className="col-num">{mStr.cols.perGb}</th>
                  <th className="col-num">{mStr.cols.totalPrice}</th>
                  <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                </tr>
              )}
              {kind === "domain" && (
                <tr>
                  <th>{t.table.planProvider}</th>
                  <th className="col-num">{mStr.cols.reg}</th>
                  <th className="col-num">{mStr.cols.renew}</th>
                  <th className="col-hide-sm col-num">{mStr.cols.renewRatio}</th>
                  <th className="col-hide-sm col-num">{mStr.cols.transfer}</th>
                  <th className="col-num">{mStr.cols.tco3}</th>
                  <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                </tr>
              )}
              {kind === "infra" && (
                <tr>
                  <th>{t.table.planProvider}</th>
                  <th>{mStr.cols.engine}</th>
                  <th className="col-hide-sm">{mStr.cols.egress}</th>
                  <th className="col-hide-sm">{mStr.cols.freeTier}</th>
                  <th className="col-num">{t.table.price}</th>
                  <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                </tr>
              )}
            </thead>
            <tbody>
              {loading && offers.length === 0 ? (
                <TableSkeletonRows rows={8} cols={colCount} hideCols={[4, 5]} />
              ) : offers.length === 0 ? (
                <tr>
                  <td colSpan={colCount} style={{ padding: "32px", textAlign: "center", color: "var(--ink-muted)" }}>
                    {t.table.empty}
                  </td>
                </tr>
              ) : (
                offers.map((o) => {
                  const s = o.specs || {};

                  if (kind === "vps") {
                    const isIpv6 = Boolean(s.ipv6_only) || (o.tags || []).includes("ipv6-only") || o.offer_key.toLowerCase().includes("-v6:");
                    const cycleTag = mStr.cycleLock[o.billing_cycle] || "";
                    const cpuMain = s.vcpu ? `${s.vcpu} vCPU` : s.cpu ? String(s.cpu).slice(0, 24) : "—";
                    const cpuSub = s.cpu_cores ? `${s.cpu_cores}C` : s.cpu_threads ? `${s.cpu_threads}T` : s.class ? String(s.class) : "";
                    const ramVal = s.ram_gb ? `${Number(s.ram_gb) >= 1 ? Math.round(Number(s.ram_gb)) : Number(s.ram_gb).toFixed(1)} GB` : "—";
                    const diskVal = s.disk_summary
                      ? String(s.disk_summary).slice(0, 42)
                      : s.disk_gb
                      ? `${s.disk_gb} GB${s.has_nvme ? " NVMe" : ""}`
                      : "—";
                    const bwVal =
                      formatBandwidth(
                        typeof s.bandwidth_gb === "number" ? s.bandwidth_gb : undefined,
                        typeof s.bandwidth_mbps === "number" ? s.bandwidth_mbps : typeof s.port_speed_mbps === "number" ? s.port_speed_mbps : undefined,
                        locale,
                      ) || (s.traffic ? String(s.traffic) : "—");
                    const dcMain = formatDatacenter(o.datacenter, t.regions[o.region] || o.region.toUpperCase(), locale);
                    const skuDcs = Array.isArray(s.sku_dcs) ? (s.sku_dcs as string[]) : [];
                    const extraDc = skuDcs.length > 1 ? skuDcs.length - 1 : 0;
                    const routeTag = typeof s.route === "string" && s.route && s.route !== "Standard KVM" ? s.route : "";
                    const firstYr = o.setup_fee > 0 && o.billing_cycle === "monthly" ? o.price_amount + o.setup_fee / 12 : null;
                    return (
                      <tr key={o.id}>
                        <td>
                          <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <span>{o.title}</span>
                            {isIpv6 && <span className="tag-badge tag-warn">{mStr.ipv6Badge}</span>}
                            {cycleTag && <span className="tag-badge tag-amber">{cycleTag}</span>}
                          </span>
                          <span className="plan-sub mono">{o.offer_key}</span>
                        </td>
                        <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                          <div>{cpuMain}</div>
                          {cpuSub && <span className="price-sub">{cpuSub}</span>}
                        </td>
                        <td className="mono" style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap" }}>
                          {ramVal}
                          {s.ecc ? <span className="tag-badge" style={{ marginLeft: "5px" }}>ECC</span> : null}
                        </td>
                        <td className="mono" style={{ fontSize: "12px" }}>{diskVal}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{bwVal}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                          <div className="dc-cell">
                            <span className="dc-main" title={dcMain}>{dcMain}</span>
                            {extraDc > 0 && (
                              <span className="tag-badge tag-blue" title={skuDcs.join(", ")}>
                                +{extraDc} {mStr.moreDcs}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                          {isIpv6 ? (
                            <span className="tag-badge tag-warn">{mStr.ipv6Badge}</span>
                          ) : routeTag ? (
                            <span className="tag-badge tag-blue">{routeTag}</span>
                          ) : s.has_ipv4 ? (
                            <span>IPv4</span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          <span className={`stock-pill ${stockCls(o.stock_status)}`}>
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
                          {firstYr != null && (
                            <span className="price-sub">+ {formatCurrency(o.setup_fee, o.currency)} ({mStr.setupFirstYrShort} {formatCurrency(firstYr, o.currency)})</span>
                          )}
                          {o.price_basis !== "hour" && o.billing_cycle !== "monthly" && o.normalized_monthly_usd != null && (
                            <span className="price-sub">≈ ${o.normalized_monthly_usd.toFixed(2)}{mStr.perMo}</span>
                          )}
                          {renderApproxCny(o.normalized_monthly_usd ?? o.price_amount, o.normalized_monthly_usd != null ? "USD" : o.currency, o.price_basis === "hour" ? mStr.perHr : mStr.perMo)}
                        </td>
                        {renderActions(o)}
                      </tr>
                    );
                  }

                  if (kind === "llm") {
                    const inP = typeof s.input_per_1m === "number" ? s.input_per_1m : null;
                    const outP = typeof s.output_per_1m === "number" ? s.output_per_1m : o.price_amount;
                    const blended = typeof s.blended_per_1m === "number" ? s.blended_per_1m : null;
                    const cacheP = typeof s.cache_read_1m === "number" && s.cache_read_1m > 0 ? s.cache_read_1m : null;
                    const ctx = typeof s.context_length === "number" && s.context_length > 0 ? `${Math.round(s.context_length / 1000)}K` : "—";
                    const maxOut = typeof s.max_output_tokens === "number" && s.max_output_tokens > 0 ? `${Math.round(s.max_output_tokens / 1000)}K out` : "";
                    const isFree = (inP === 0 || inP === null) && outP === 0;
                    return (
                      <tr key={o.id}>
                        <td>
                          <span className="plan-title">
                            {o.title}
                            {isFree && <span className="tag-badge tag-restock" style={{ marginLeft: "6px" }}>{mStr.freeBadge}</span>}
                          </span>
                          <span className="plan-sub mono">{s.model_id || o.offer_key}</span>
                        </td>
                        <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                          <div>{ctx}</div>
                          {maxOut && <span className="price-sub">{maxOut}</span>}
                        </td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>{formatLlmCapabilities(s)}</td>
                        <td className="mono col-num" style={{ fontSize: "12.5px", whiteSpace: "nowrap" }}>
                          {inP != null ? (inP === 0 ? "$0" : `$${inP < 0.01 ? inP.toFixed(4) : inP.toFixed(2)}`) : "—"}
                          {inP != null && inP > 0 && renderApproxCny(inP, "USD", "/1M")}
                        </td>
                        <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 700, whiteSpace: "nowrap" }}>
                          {outP === 0 ? "$0" : `$${outP < 0.01 ? outP.toFixed(4) : outP.toFixed(2)}`}
                          {outP > 0 && renderApproxCny(outP, "USD", "/1M")}
                        </td>
                        <td className="mono col-hide-sm col-num" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                          <div>{blended != null ? (blended === 0 ? "$0" : `$${blended < 0.01 ? blended.toFixed(4) : blended.toFixed(2)}`) : "—"}</div>
                          {cacheP != null && <span className="price-sub">Cache ${cacheP < 0.01 ? cacheP.toFixed(4) : cacheP.toFixed(2)}</span>}
                        </td>
                        {renderActions(o)}
                      </tr>
                    );
                  }

                  if (kind === "gpu") {
                    const vram = s.vram_gb ? `${s.vram_gb} GB` : "—";
                    const hostSpec = [s.vcpu ? `${s.vcpu}C` : "", s.ram_gb ? `${s.ram_gb}G RAM` : "", s.disk_gb ? `${s.disk_gb}G` : ""].filter(Boolean).join(" · ") || "—";
                    const tierSub = [
                      typeof s.spot_price === "number" && s.spot_price > 0 ? `Spot $${s.spot_price.toFixed(2)}` : "",
                      typeof s.community_price === "number" && s.community_price > 0 ? `Com $${s.community_price.toFixed(2)}` : "",
                      typeof s.secure_price === "number" && s.secure_price > 0 ? `Sec $${s.secure_price.toFixed(2)}` : "",
                    ].filter(Boolean).join(" / ");
                    return (
                      <tr key={o.id}>
                        <td>
                          <span className="plan-title">{o.title}</span>
                          <span className="plan-sub mono">{s.cloud ? String(s.cloud).toUpperCase() : o.offer_key}</span>
                        </td>
                        <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>{vram}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{s.interconnect || "—"}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{hostSpec}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{o.datacenter || "—"}</td>
                        <td>
                          <span className={`stock-pill ${stockCls(o.stock_status)}`}>
                            <span className="stock-dot" />
                            {stockLabel(o.stock_status)}
                          </span>
                        </td>
                        <td className="col-num">
                          <span className="price-main">{formatCurrency(o.price_amount, o.currency)}{mStr.perHr}</span>
                          {tierSub && <span className="price-sub">{tierSub}</span>}
                          {renderApproxCny(o.price_amount, o.currency, mStr.perHr)}
                        </td>
                        {renderActions(o)}
                      </tr>
                    );
                  }

                  if (kind === "esim") {
                    const dataLbl = s.data_label || (s.data_gb ? `${s.data_gb} GB` : "—");
                    const daysLbl = s.days ? `${s.days} ${mStr.daysUnit}` : o.billing_cycle || "—";
                    const perGb = o.unit_metric_usd != null ? `$${o.unit_metric_usd.toFixed(2)}/GB` : "—";
                    const opMain = s.operators ? String(s.operators).slice(0, 32) : "—";
                    const ipSms = [
                      s.ip_route ? `IP: ${s.ip_route}` : "",
                      s.sms === "Yes" ? "SMS" : "",
                      s.reloadable === "Yes" ? mStr.topUp : "",
                    ].filter(Boolean).join(" · ") || "—";
                    return (
                      <tr key={o.id}>
                        <td>
                          <span className="plan-title">{o.title}</span>
                          <span className="plan-sub">{o.datacenter || t.regions[o.region] || o.region}</span>
                        </td>
                        <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>{dataLbl}</td>
                        <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{daysLbl}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                          <div>{opMain}</div>
                          {s.speed && <span className="price-sub">{String(s.speed)}</span>}
                        </td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>{ipSms}</td>
                        <td className="mono col-num" style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap" }}>{perGb}</td>
                        <td className="col-num">
                          <span className="price-main">{formatCurrency(o.price_amount, o.currency)}</span>
                          {renderApproxCny(o.price_amount, o.currency, "")}
                        </td>
                        {renderActions(o)}
                      </tr>
                    );
                  }

                  if (kind === "domain") {
                    const tld = s.tld || o.title.split(" ")[0];
                    const reg = typeof s.registration === "number" ? s.registration : o.price_amount;
                    const ren = typeof s.renewal === "number" ? s.renewal : null;
                    const trn = typeof s.transfer === "number" ? s.transfer : null;
                    const tco3 = typeof s.tco_3yr === "number" ? s.tco_3yr : ren != null ? reg + ren * 2 : null;
                    const ratio = ren != null && reg > 0 ? ren / reg : null;
                    return (
                      <tr key={o.id}>
                        <td>
                          <span className="plan-title mono">{tld}</span>
                          <span className="plan-sub">{s.special_type || "ICANN"}</span>
                        </td>
                        <td className="mono col-num" style={{ fontSize: "12.5px", whiteSpace: "nowrap" }}>${reg.toFixed(2)}</td>
                        <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 700, whiteSpace: "nowrap" }}>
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
                        <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 700, whiteSpace: "nowrap" }}>
                          {tco3 != null ? `$${tco3.toFixed(2)}` : "—"}
                          {tco3 != null && renderApproxCny(tco3, "USD", "")}
                        </td>
                        {renderActions(o)}
                      </tr>
                    );
                  }

                  // Cloud infra
                  const eng = [s.engine || o.sub_category, s.nodes ? `${s.nodes}-node` : ""].filter(Boolean).join(" · ");
                  const freeNotes = [s.free_tier, s.vcpu ? `${s.vcpu} vCPU` : "", s.ram_gb ? `${s.ram_gb} GB RAM` : "", s.disk_gb ? `${s.disk_gb} GB` : ""].filter(Boolean).join(" · ") || "—";
                  return (
                    <tr key={o.id}>
                      <td>
                        <span className="plan-title">{o.title}</span>
                        <span className="plan-sub mono">{o.offer_key}</span>
                      </td>
                      <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{eng || "—"}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{s.egress_fee || "—"}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>{freeNotes}</td>
                      <td className="col-num">
                        <span className="price-main">
                          {formatCurrency(o.price_amount, o.currency)}
                          {formatCycle(o.price_basis, o.billing_cycle, locale)}
                        </span>
                        {typeof s.hourly_usd === "number" && s.hourly_usd > 0 && (
                          <span className="price-sub">${s.hourly_usd.toFixed(3)}{mStr.perHr}</span>
                        )}
                        {renderApproxCny(o.price_amount, o.currency, "")}
                      </td>
                      {renderActions(o)}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <span>{offers.length} / {total.toLocaleString()}</span>
          {offers.length < total && (
            <button
              type="button"
              className="btn-ghost"
              disabled={loading}
              onClick={() => void loadOffers(offset + pageSize, true)}
            >
              {loading ? t.table.loading : t.table.loadMore}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
