import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ExternalLink, Plus, RotateCcw, Rss, Search, X } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { CANONICAL_REGIONS, DEFAULT_LOCALE, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, summarizeSpecs, type MetaDTO, type OfferDTO } from "@/lib/api";
import {
  COMPARE_EVENT,
  MAX_COMPARE_ITEMS,
  readCompareList,
  toggleCompareOffer,
  type CompareEntry,
} from "@/lib/compareStore";
import { UiSelect } from "./UiSelect";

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

export function RadarWorkspace({
  locale,
  t,
  planBase,
  initialMeta,
  initialOffers,
  initialTotal,
  providers,
}: RadarWorkspaceProps) {
  const [meta, setMeta] = useState<MetaDTO>(initialMeta);
  const [category, setCategory] = useState<"vps" | "ai" | "esim" | "cloud">("vps");
  const [inStockOnly, setInStockOnly] = useState(true);
  const [region, setRegion] = useState<string>("all");
  const [provider, setProvider] = useState<string>("");
  const [queryInput, setQueryInput] = useState<string>("");
  const [debouncedQuery, setDebouncedQuery] = useState<string>("");
  const [maxUsdInput, setMaxUsdInput] = useState<string>("");
  const [debouncedMaxUsd, setDebouncedMaxUsd] = useState<string>("");
  const [sort, setSort] = useState<string>("price_asc");
  const [items, setItems] = useState<OfferDTO[]>(initialOffers);
  const [total, setTotal] = useState<number>(initialTotal);
  const [offset, setOffset] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [rssCopied, setRssCopied] = useState<boolean>(false);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [detail, setDetail] = useState<OfferDetailPayload | null>(null);
  const [compareIds, setCompareIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    const sync = (list?: CompareEntry[]) => setCompareIds(new Set((list ?? readCompareList()).map((x) => x.id)));
    sync();
    const onCustom = (e: Event) => sync((e as CustomEvent<CompareEntry[]>).detail);
    window.addEventListener(COMPARE_EVENT, onCustom);
    return () => window.removeEventListener(COMPARE_EVENT, onCustom);
  }, []);

  const initializedRef = useRef(false);
  const limit = 40;

  // Read URL params on client mount (e.g. /zh/radar?category=ai&region=jp)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const cat = params.get("category");
    if (cat === "vps" || cat === "ai" || cat === "esim" || cat === "cloud") {
      setCategory(cat);
    }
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
    initializedRef.current = true;
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(queryInput.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedMaxUsd(maxUsdInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [maxUsdInput]);

  useEffect(() => {
    fetch("/api/v1/meta")
      .then((r) => (r.ok ? r.json() : null))
      .then((m: MetaDTO | null) => {
        if (m && typeof m.total_offers === "number") setMeta(m);
      })
      .catch(() => {});
  }, []);

  const loadOffers = useCallback(
    async (nextOffset: number, append: boolean) => {
      setLoading(true);
      const p = new URLSearchParams();
      p.set("category", category);
      if (inStockOnly) p.set("stock", "in_stock");
      if (region !== "all") p.set("region", region);
      if (provider) p.set("provider", provider);
      if (debouncedQuery) p.set("q", debouncedQuery);
      if (debouncedMaxUsd) p.set("max_usd", debouncedMaxUsd);
      p.set("sort", sort);
      p.set("limit", String(limit));
      p.set("offset", String(nextOffset));

      try {
        const res = await fetch(`/api/v1/offers?${p.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { total?: number; items?: OfferDTO[] };
        setTotal(data.total ?? 0);
        setOffset(nextOffset);
        setItems((prev) => (append ? [...prev, ...(data.items || [])] : data.items || []));
      } catch {
      } finally {
        setLoading(false);
      }
    },
    [category, inStockOnly, region, provider, debouncedQuery, debouncedMaxUsd, sort],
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
    try {
      const r = await fetch(`/api/v1/offers/${offer.id}`);
      if (!r.ok) return;
      const payload = (await r.json()) as OfferDetailPayload;
      if (payload?.offer) setDetail(payload);
    } catch {}
  };

  const stockLabel = (status: string) => {
    if (status === "in_stock") return t.table.inStock;
    if (status === "low_stock") return t.table.lowStock;
    if (status === "out_of_stock") return t.table.outOfStock;
    return t.table.unknown;
  };

  const stockClass = (status: string) => {
    if (status === "in_stock") return "stock-in";
    if (status === "low_stock") return "stock-low";
    return "stock-out";
  };

  const catCounts: Record<string, number> = {};
  for (const c of meta.categories || []) {
    catCounts[c.category] = c.total_offers;
  }

  const catProviders = providers.filter((p) => p.category === category);

  const handleCopyRss = async () => {
    const p = new URLSearchParams();
    if (locale !== DEFAULT_LOCALE) p.set("lang", locale);
    p.set("category", category);
    if (provider) p.set("provider", provider);
    if (region !== "all") p.set("region", region);
    if (debouncedMaxUsd) p.set("max_usd", debouncedMaxUsd);
    const url = `${window.location.origin}/rss.xml?${p.toString()}`;
    try {
      await navigator.clipboard.writeText(url);
      setRssCopied(true);
      window.setTimeout(() => setRssCopied(false), 1600);
    } catch {
      window.open(url, "_blank");
    }
  };

  const handleReset = () => {
    setRegion("all");
    setProvider("");
    setQueryInput("");
    setDebouncedQuery("");
    setMaxUsdInput("");
    setDebouncedMaxUsd("");
    setInStockOnly(true);
    setSort("price_asc");
  };

  const renderSparkline = () => {
    if (!detail) return null;
    const { offer, history } = detail;
    const pts = (history || [])
      .slice()
      .reverse()
      .map((h) => Number(h.new_price));
    if (!pts.length) pts.push(Number(offer.price_amount));
    if (pts.length === 1) pts.push(pts[0]!);
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = max - min || 1;
    const w = 360;
    const h = 84;
    const pad = 10;
    const coords = pts
      .map((v, i) => {
        const x = pad + (i / (pts.length - 1)) * (w - pad * 2);
        const y = h - pad - ((v - min) / span) * (h - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
    const lastX = w - pad;
    const lastY = h - pad - ((pts[pts.length - 1]! - min) / span) * (h - pad * 2);
    return (
      <>
        <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="84" aria-label={t.drawer.historyTitle}>
          <line x1={pad} y1={h / 2} x2={w - pad} y2={h / 2} stroke="var(--border-hair)" strokeDasharray="3 3" />
          <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={coords} />
          <circle cx={lastX} cy={Number(lastY.toFixed(1))} r="3.5" fill="var(--accent)" />
        </svg>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "11.5px",
            color: "var(--ink-muted)",
            marginTop: "6px",
            gap: "8px",
          }}
        >
          <span>{history.length ? `${history.length} ${t.table.eventsUnit}` : t.drawer.noHistory}</span>
          <strong className="mono" style={{ color: "var(--ink)", whiteSpace: "nowrap" }}>
            {formatCurrency(offer.price_amount, offer.currency)}
            {formatCycle(offer.price_basis, offer.billing_cycle)}
          </strong>
        </div>
      </>
    );
  };

  return (
    <>
      <section className="channel-strip" aria-label="Market channels">
        <div className="channel-tabs" role="tablist">
          {(["vps", "ai", "esim", "cloud"] as const).map((cat) => (
            <button
              key={cat}
              className={category === cat ? "channel-tab active" : "channel-tab"}
              role="tab"
              aria-selected={category === cat}
              type="button"
              onClick={() => {
                setCategory(cat);
                setProvider("");
              }}
            >
              <span>{t.cats[cat]}</span>
              <span className="channel-count">{catCounts[cat] != null ? catCounts[cat].toLocaleString() : "—"}</span>
            </button>
          ))}
        </div>
        <p className="geo-summary">{t.pages.geoSummaryPrefix}</p>
      </section>

      <section className="radar-shell" aria-label="Exchange radar workspace">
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
                placeholder={t.filters.searchPlaceholder}
                autoComplete="off"
              />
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
          </div>

          <div className="filter-group">
            <span className="filter-label">{t.filters.region}</span>
            <div className="chip-grid">
              <button
                type="button"
                className={region === "all" ? "chip-btn active" : "chip-btn"}
                onClick={() => setRegion("all")}
              >
                {t.filters.all}
              </button>
              {CANONICAL_REGIONS.map((reg) => (
                <button
                  key={reg}
                  type="button"
                  className={region === reg ? "chip-btn active" : "chip-btn"}
                  onClick={() => setRegion(reg)}
                >
                  {t.regions[reg] || reg.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="ct-max-usd">{t.filters.maxPrice}</label>
            <input
              id="ct-max-usd"
              className="text-input mono"
              type="number"
              min="0"
              step="1"
              value={maxUsdInput}
              onChange={(e) => setMaxUsdInput(e.target.value)}
              placeholder="50"
            />
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="ct-sort">{t.filters.sort}</label>
            <UiSelect
              id="ct-sort"
              ariaLabel={t.filters.sort}
              value={sort}
              onValueChange={setSort}
              options={[
                { value: "price_asc", label: t.filters.sortPriceAsc },
                { value: "unit_asc", label: t.filters.sortUnitAsc },
                { value: "price_desc", label: t.filters.sortPriceDesc },
                { value: "updated_desc", label: t.filters.sortUpdated },
              ]}
            />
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
              {catProviders.map((p) => {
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

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <button type="button" className="btn-primary" onClick={handleCopyRss}>
              {rssCopied ? <Check size={13} aria-hidden="true" /> : <Rss size={13} aria-hidden="true" />}
              <span>{rssCopied ? t.filters.copied : t.filters.copyRss}</span>
            </button>
            <button type="button" className="btn-ghost" onClick={handleReset}>
              <RotateCcw size={13} aria-hidden="true" />
              <span>{t.filters.reset}</span>
            </button>
          </div>
        </aside>

        <div className="radar-main">
          <div className="kpi-strip">
            <div className="kpi-cell">
              <span className="kpi-val">{meta.total_offers.toLocaleString()}</span>
              <span className="kpi-lbl">{t.kpi.tracked}</span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-val">{meta.in_stock_offers.toLocaleString()}</span>
              <span className="kpi-lbl">{t.kpi.inStock}</span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-val">{meta.recent_changes_24h.toLocaleString()}</span>
              <span className="kpi-lbl">{t.kpi.changes24h}</span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-val">{meta.live_auctions.toLocaleString()}</span>
              <span className="kpi-lbl">{t.kpi.auctionsLive}</span>
            </div>
          </div>

          <div className="table-wrap">
            <table className="spec-table">
              <thead>
                <tr>
                  <th>{t.table.planProvider}</th>
                  <th>{t.table.specs}</th>
                  <th className="col-hide-sm">{t.table.region}</th>
                  <th className="col-hide-sm">{t.table.unitMetric}</th>
                  <th>{t.table.stock}</th>
                  <th>{t.table.price}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {items.length > 0 ? (
                  items.map((o) => {
                    const barW =
                      o.unit_metric_usd != null
                        ? Math.max(8, Math.min(100, Math.round((1 / Math.max(0.15, o.unit_metric_usd)) * 32)))
                        : 0;
                    return (
                      <tr
                        key={o.id}
                        className={`clickable${selectedId === o.id ? " selected" : ""}`}
                        onClick={() => void openInspector(o)}
                      >
                        <td>
                          <span className="plan-title">{o.title}</span>
                          <span className="plan-sub">{o.provider_name}</span>
                        </td>
                        <td className="mono" style={{ fontSize: "12px" }}>{summarizeSpecs(o)}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                          {o.datacenter || t.regions[o.region] || o.region.toUpperCase()}
                        </td>
                        <td className="col-hide-sm">
                          {o.unit_metric_usd != null ? (
                            <div className="unit-cell">
                              <span className="unit-bar-track">
                                <span className="unit-bar-fill" style={{ width: `${barW}%` }} />
                              </span>
                              <span className="mono" style={{ fontSize: "12px" }}>
                                ${o.unit_metric_usd < 0.1 ? o.unit_metric_usd.toFixed(3) : o.unit_metric_usd.toFixed(2)}
                              </span>
                            </div>
                          ) : (
                            <span className="mono" style={{ color: "var(--ink-muted)" }}>—</span>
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
                            {formatCycle(o.price_basis, o.billing_cycle)}
                          </span>
                          {o.setup_fee > 0 && (
                            <span className="price-sub">
                              + {formatCurrency(o.setup_fee, o.currency)} {t.table.setup}
                            </span>
                          )}
                          {o.billing_cycle !== "monthly" && o.normalized_monthly_usd != null && o.category === "vps" && (
                            <span className="price-sub">≈ ${o.normalized_monthly_usd.toFixed(2)}/mo</span>
                          )}
                        </td>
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
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} style={{ padding: "36px", textAlign: "center", color: "var(--ink-muted)" }}>
                      {loading ? t.table.loading : t.table.empty}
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
            <div className="spark-box">{renderSparkline()}</div>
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
                        <span className="kv-k">{k}</span>
                        <span className="kv-v">{Array.isArray(v) ? v.join(", ") : String(v)}</span>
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
              href={detail.offer.source_url}
              target="_blank"
              rel="noopener"
            >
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
