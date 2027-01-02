import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, Plus, RefreshCw, RotateCcw, Search } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import type { SupportedLocale } from "@/i18n/locales";
import { formatCurrency, type OfferDTO } from "@/lib/api";
import { useCnyPreference } from "@/lib/cnyStore";
import {
  COMPARE_EVENT,
  MAX_COMPARE_ITEMS,
  readCompareList,
  toggleCompareOffer,
  type CompareEntry,
} from "@/lib/compareStore";
import { formatCNY, formatDatacenter, formatUpdatedAt, latestIso, toApproxCNY } from "@/lib/specLabels";
import { ProviderMark } from "./ProviderMark";
import { TableSkeletonRows } from "./SkeletonRows";
import { UiSelect } from "./UiSelect";

interface AuctionsWorkspaceProps {
  locale: SupportedLocale;
  t: Dictionary;
  initialItems: OfferDTO[];
}

export function AuctionsWorkspace({ locale, t, initialItems }: AuctionsWorkspaceProps) {
  const mStr = MARKET_STRINGS[locale];
  const [items, setItems] = useState<OfferDTO[]>(initialItems);
  const [loading, setLoading] = useState<boolean>(initialItems.length === 0);
  const [fetchedAtMs, setFetchedAtMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [nvmeOnly, setNvmeOnly] = useState(false);
  const [eccOnly, setEccOnly] = useState(false);
  const [droppingOnly, setDroppingOnly] = useState(false);
  const [dc, setDc] = useState("all");
  const [cpuBrand, setCpuBrand] = useState("all");
  const [minRam, setMinRam] = useState("0");
  const [minDisk, setMinDisk] = useState("0");
  const [maxEur, setMaxEur] = useState("");
  const [sort, setSort] = useState<"price_asc" | "drop_asc" | "ram_desc" | "disk_desc">("price_asc");
  const [q, setQ] = useState("");
  const [compareIds, setCompareIds] = useState<Set<number>>(new Set());
  const [updatedLabel, setUpdatedLabel] = useState("");
  const [urlReady, setUrlReady] = useState(false);
  const { showCny, toggleCny, fxRates } = useCnyPreference(locale === "zh");

  useEffect(() => {
    const sync = (list?: CompareEntry[]) => setCompareIds(new Set((list ?? readCompareList()).map((x) => x.id)));
    sync();
    const onCustom = (e: Event) => sync((e as CustomEvent<CompareEntry[]>).detail);
    window.addEventListener(COMPARE_EVENT, onCustom);
    return () => window.removeEventListener(COMPARE_EVENT, onCustom);
  }, []);

  // Hydrate filters from URL
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("q")) setQ(p.get("q")!);
    if (p.get("dc")) setDc(p.get("dc")!);
    if (p.get("cpu")) setCpuBrand(p.get("cpu")!);
    if (p.get("ram")) setMinRam(p.get("ram")!);
    if (p.get("disk")) setMinDisk(p.get("disk")!);
    if (p.get("max_eur")) setMaxEur(p.get("max_eur")!);
    if (p.get("nvme") === "1") setNvmeOnly(true);
    if (p.get("ecc") === "1") setEccOnly(true);
    if (p.get("dropping") === "1") setDroppingOnly(true);
    const s = p.get("sort");
    if (s === "price_asc" || s === "drop_asc" || s === "ram_desc" || s === "disk_desc") setSort(s);
    setUrlReady(true);
  }, []);

  useEffect(() => {
    if (!urlReady) return;
    const p = new URLSearchParams();
    if (q.trim()) p.set("q", q.trim());
    if (dc !== "all") p.set("dc", dc);
    if (cpuBrand !== "all") p.set("cpu", cpuBrand);
    if (minRam !== "0") p.set("ram", minRam);
    if (minDisk !== "0") p.set("disk", minDisk);
    if (maxEur.trim()) p.set("max_eur", maxEur.trim());
    if (nvmeOnly) p.set("nvme", "1");
    if (eccOnly) p.set("ecc", "1");
    if (droppingOnly) p.set("dropping", "1");
    if (sort !== "price_asc") p.set("sort", sort);
    const qs = p.toString();
    const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (next !== window.location.pathname + window.location.search) {
      window.history.replaceState({}, "", next);
    }
  }, [urlReady, q, dc, cpuBrand, minRam, minDisk, maxEur, nvmeOnly, eccOnly, droppingOnly, sort]);

  const fetchAuctions = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const r = await fetch("/api/v1/auctions?limit=250", { signal });
      if (!r.ok || signal?.aborted) return;
      const d = (await r.json()) as { items?: OfferDTO[] };
      if (!signal?.aborted && Array.isArray(d.items)) {
        setItems(d.items);
        const ts = Date.now();
        setFetchedAtMs(ts);
        setNowMs(ts);
      }
    } catch {
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    void fetchAuctions(ctrl.signal);
    const tickTimer = window.setInterval(() => setNowMs(Date.now()), 30000);
    const pollTimer = window.setInterval(() => void fetchAuctions(), 5 * 60 * 1000);
    return () => {
      ctrl.abort();
      window.clearInterval(tickTimer);
      window.clearInterval(pollTimer);
    };
  }, [fetchAuctions]);

  useEffect(() => {
    setUpdatedLabel(formatUpdatedAt(latestIso(items.map((o) => o.last_seen_at)), locale));
  }, [items, locale]);

  const elapsedSec = Math.max(0, Math.floor((nowMs - fetchedAtMs) / 1000));

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const minRamN = Number(minRam) || 0;
    const minDiskN = Number(minDisk) || 0;
    const maxEurN = maxEur.trim() ? Number(maxEur) : null;
    const out = items.filter((o) => {
      const s = o.specs || {};
      if (nvmeOnly && !s.has_nvme) return false;
      if (eccOnly && !s.ecc) return false;
      if (droppingOnly && s.fixed_price) return false;
      if (dc !== "all" && !String(o.datacenter || "").toUpperCase().startsWith(dc)) return false;
      if (cpuBrand !== "all") {
        const cpuText = `${s.cpu || ""} ${o.title}`.toLowerCase();
        if (cpuBrand === "amd" && !cpuText.includes("amd") && !cpuText.includes("ryzen") && !cpuText.includes("epyc")) return false;
        if (cpuBrand === "intel" && !cpuText.includes("intel") && !cpuText.includes("xeon") && !cpuText.includes("core")) return false;
      }
      if (minRamN > 0 && Number(s.ram_gb || 0) < minRamN) return false;
      if (minDiskN > 0 && Number(s.disk_gb || 0) < minDiskN) return false;
      if (maxEurN != null && Number.isFinite(maxEurN) && maxEurN > 0 && o.price_amount > maxEurN) return false;
      if (needle && !(o.title + " " + o.datacenter + " " + (s.disk_summary || "") + " " + (s.cpu || "")).toLowerCase().includes(needle)) {
        return false;
      }
      return true;
    });
    return out.sort((a, b) => {
      const sa = a.specs || {};
      const sb = b.specs || {};
      if (sort === "drop_asc") {
        const ta = sa.fixed_price ? 1e9 : Math.max(0, Number(sa.reduce_next_s || 1e9) - elapsedSec);
        const tb = sb.fixed_price ? 1e9 : Math.max(0, Number(sb.reduce_next_s || 1e9) - elapsedSec);
        return ta - tb || a.price_amount - b.price_amount;
      }
      if (sort === "ram_desc") return Number(sb.ram_gb || 0) - Number(sa.ram_gb || 0) || a.price_amount - b.price_amount;
      if (sort === "disk_desc") return Number(sb.disk_gb || 0) - Number(sa.disk_gb || 0) || a.price_amount - b.price_amount;
      return a.price_amount - b.price_amount;
    });
  }, [items, nvmeOnly, eccOnly, droppingOnly, dc, cpuBrand, minRam, minDisk, maxEur, sort, q, elapsedSec]);

  const handleReset = () => {
    setNvmeOnly(false);
    setEccOnly(false);
    setDroppingOnly(false);
    setDc("all");
    setCpuBrand("all");
    setMinRam("0");
    setMinDisk("0");
    setMaxEur("");
    setSort("price_asc");
    setQ("");
  };

  return (
    <>
      <div className="page-header" style={{ borderBottom: "none", paddingBottom: "8px" }}>
        <div>
          <h1 className="page-title">{t.pages.auctionsTitle}</h1>
          <p className="page-desc">{t.pages.auctionsDesc}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "nowrap", overflowX: "auto", maxWidth: "100%" }}>
          <span className="update-stamp" style={{ visibility: updatedLabel ? "visible" : "hidden" }}>
            <span className="update-dot" aria-hidden="true" />
            <span>{updatedLabel || "—"}</span>
          </span>
          <button type="button" className={showCny ? "chip-btn active" : "chip-btn"} aria-pressed={showCny} onClick={toggleCny}>
            {showCny ? mStr.cnyHint : mStr.cnyBtn}
          </button>
          <button type="button" className="btn-ghost btn-compact" disabled={loading} onClick={() => void fetchAuctions()}>
            <RefreshCw size={12.5} aria-hidden="true" />
            <span>{mStr.refresh}</span>
          </button>
          <span className="tag-badge mono">
            {loading && !items.length ? <span className="sk sk-pill" style={{ width: "52px", height: "13px" }} /> : `${filtered.length} / ${items.length} ${t.table.liveUnit}`}
          </span>
        </div>
      </div>

      <div className="sticky-filter-bar" aria-label={t.pages.auctionsTitle}>
        <div className="filter-bar-row">
          <div className="ct-input-wrap" style={{ flex: "1 1 180px", maxWidth: "240px" }}>
            <Search size={13} className="ct-input-icon" aria-hidden="true" />
            <input
              className="text-input"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t.pages.auctionsPlaceholder}
            />
          </div>

          <div style={{ minWidth: "112px" }}>
            <UiSelect
              id="auc-dc"
              ariaLabel={mStr.aucDc}
              value={dc}
              onValueChange={setDc}
              options={[
                { value: "all", label: `${mStr.aucDc}: ${t.filters.all}` },
                { value: "FSN1", label: "FSN1 (DE)" },
                { value: "NBG1", label: "NBG1 (DE)" },
                { value: "HEL1", label: "HEL1 (FI)" },
              ]}
            />
          </div>

          <div style={{ minWidth: "106px" }}>
            <UiSelect
              id="auc-cpu"
              ariaLabel={mStr.aucCpu}
              value={cpuBrand}
              onValueChange={setCpuBrand}
              options={[
                { value: "all", label: `${mStr.aucCpu}: ${t.filters.all}` },
                { value: "amd", label: "AMD" },
                { value: "intel", label: "Intel" },
              ]}
            />
          </div>

          <div style={{ minWidth: "114px" }}>
            <UiSelect
              id="auc-ram"
              ariaLabel={mStr.minRam}
              value={minRam}
              onValueChange={setMinRam}
              options={[
                { value: "0", label: `${mStr.cols.ram}: ${mStr.any}` },
                { value: "32", label: "32 GB+" },
                { value: "64", label: "64 GB+" },
                { value: "128", label: "128 GB+" },
                { value: "256", label: "256 GB+" },
              ]}
            />
          </div>

          <div style={{ minWidth: "112px" }}>
            <UiSelect
              id="auc-disk"
              ariaLabel={mStr.minDisk}
              value={minDisk}
              onValueChange={setMinDisk}
              options={[
                { value: "0", label: `${mStr.cols.disk}: ${mStr.any}` },
                { value: "1000", label: "1 TB+" },
                { value: "2000", label: "2 TB+" },
                { value: "4000", label: "4 TB+" },
                { value: "8000", label: "8 TB+" },
              ]}
            />
          </div>

          <input
            className="text-input mono"
            style={{ width: "112px" }}
            type="number"
            min="0"
            step="5"
            value={maxEur}
            onChange={(e) => setMaxEur(e.target.value)}
            placeholder={mStr.aucMaxEur}
            aria-label={mStr.aucMaxEur}
          />

          <div className="filter-sort-slot">
            <UiSelect
              id="auc-sort"
              ariaLabel={t.filters.sort}
              value={sort}
              onValueChange={(v) => setSort(v as typeof sort)}
              options={[
                { value: "price_asc", label: mStr.sorts.price_asc },
                { value: "drop_asc", label: mStr.aucSortDrop },
                { value: "ram_desc", label: mStr.sorts.ram_desc },
                { value: "disk_desc", label: mStr.sorts.disk_desc },
              ]}
            />
          </div>

          <button type="button" className="btn-ghost btn-compact" onClick={handleReset}>
            <RotateCcw size={12.5} aria-hidden="true" />
            <span>{t.filters.reset}</span>
          </button>
        </div>

        <div className="filter-bar-row">
          <button type="button" className={nvmeOnly ? "chip-btn active" : "chip-btn"} aria-pressed={nvmeOnly} onClick={() => setNvmeOnly((v) => !v)}>
            {nvmeOnly && <Check size={11.5} aria-hidden="true" />}
            <span>NVMe</span>
          </button>
          <button type="button" className={eccOnly ? "chip-btn active" : "chip-btn"} aria-pressed={eccOnly} onClick={() => setEccOnly((v) => !v)}>
            {eccOnly && <Check size={11.5} aria-hidden="true" />}
            <span>ECC</span>
          </button>
          <button type="button" className={droppingOnly ? "chip-btn active" : "chip-btn"} aria-pressed={droppingOnly} onClick={() => setDroppingOnly((v) => !v)}>
            {droppingOnly && <Check size={11.5} aria-hidden="true" />}
            <span>{mStr.aucDroppingOnly}</span>
          </button>
        </div>
      </div>

      <div className="panel-box">
        <div className="table-wrap">
          <table className={`spec-table table-stable-rows${loading && filtered.length > 0 ? " table-refreshing" : ""}`}>
            <thead>
              <tr>
                <th>{t.table.planProvider}</th>
                <th>{mStr.cols.ram}</th>
                <th>{mStr.cols.disk}</th>
                <th className="col-hide-sm">{t.table.dc}</th>
                <th>{t.pages.nextDrop}</th>
                <th className="col-num">{t.table.price}</th>
                <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
              </tr>
            </thead>
            <tbody>
              {loading && !items.length ? (
                <TableSkeletonRows rows={8} cols={7} hideCols={[3]} />
              ) : filtered.length > 0 ? (
                filtered.map((o, idx) => {
                  const s = o.specs || {};
                  const secs = Math.max(0, Number(s.reduce_next_s || 0) - elapsedSec);
                  const mins = Math.max(1, Math.round(secs / 60));
                  const pct = s.fixed_price
                    ? 0
                    : Math.max(8, Math.min(100, Math.round((1 - Math.min(secs, 43200) / 43200) * 100)));
                  const specials = Array.isArray(s.specials) ? (s.specials as string[]).slice(0, 2).join(" · ") : "";
                  const inCompare = compareIds.has(o.id);
                  const disabled = !inCompare && compareIds.size >= MAX_COMPARE_ITEMS;
                  const cny = showCny ? toApproxCNY(o.price_amount, o.currency, fxRates) : null;
                  return (
                    <tr key={idx}>
                      <td>
                        <div className="plan-cell">
                          <ProviderMark slug={o.provider_slug || "hetzner_auction"} name={o.provider_name || "Hetzner"} size="md" />
                          <div className="plan-cell-body">
                            <span className="plan-title">{o.title}</span>
                            <span className="plan-sub mono">
                              {[s.cpu_cores ? `${s.cpu_cores}C` : "", s.bandwidth_mbps ? `${s.bandwidth_mbps >= 1000 ? `${s.bandwidth_mbps / 1000}Gbps` : `${s.bandwidth_mbps}Mbps`}` : "", specials].filter(Boolean).join(" · ") || (s.traffic || "1Gbps · Unmetered")}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap" }}>
                        {s.ram_gb ? `${s.ram_gb} GB` : "—"}
                        {s.ecc ? <span className="tag-badge" style={{ marginLeft: "5px" }}>ECC</span> : null}
                      </td>
                      <td className="mono" style={{ fontSize: "12px" }}>
                        <div>{s.disk_summary || (s.disk_gb ? `${s.disk_gb} GB` : "—")}</div>
                        {s.has_nvme && <span className="price-sub">NVMe</span>}
                      </td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                        {formatDatacenter(o.datacenter, t.regions[o.region] || o.region.toUpperCase(), locale)}
                      </td>
                      <td>
                        {s.fixed_price ? (
                          <span className="tag-badge">{t.pages.fixedPrice}</span>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                            <span className="mono" style={{ fontSize: "11.5px", color: "var(--stock-warn)", fontWeight: 700 }}>
                              {mins >= 60
                                ? `${Math.floor(mins / 60)}${mStr.hrUnit} ${mins % 60}${mStr.minUnit}`
                                : `${mins}${mStr.minUnit}`}
                            </span>
                            <div className="countdown-track">
                              <div className="countdown-fill" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="col-num">
                        <span className="price-main">{formatCurrency(o.price_amount, o.currency)}{mStr.perMo}</span>
                        {s.price_usd && (
                          <span className="price-sub">≈ ${Number(s.price_usd).toFixed(2)}{mStr.perMo}</span>
                        )}
                        {cny != null && <span className="price-sub">≈ {formatCNY(cny)}{mStr.perMo}</span>}
                      </td>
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
                            href={o.buy_url || o.source_url}
                            target="_blank"
                            rel={o.is_affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
                            data-outbound-buy="1"
                            data-outbound-affiliate={o.is_affiliate ? "1" : "0"}
                            data-outbound-title={o.title}
                            data-outbound-provider={o.provider_name}
                            data-outbound-price={formatCurrency(o.price_amount, o.currency)}
                            data-outbound-meta={o.datacenter || o.region}
                          >
                            <span>{t.table.inspect}</span>
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} style={{ padding: "32px", textAlign: "center", color: "var(--ink-muted)" }}>
                    {t.table.empty}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
