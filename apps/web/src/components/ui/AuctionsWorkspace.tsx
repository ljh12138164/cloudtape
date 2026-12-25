import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, RotateCcw, Search } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import type { SupportedLocale } from "@/i18n/locales";
import { formatCurrency, type OfferDTO } from "@/lib/api";
import { formatDatacenter, formatUpdatedAt, latestIso } from "@/lib/specLabels";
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
  const [nvmeOnly, setNvmeOnly] = useState(false);
  const [eccOnly, setEccOnly] = useState(false);
  const [droppingOnly, setDroppingOnly] = useState(false);
  const [dc, setDc] = useState("all");
  const [minRam, setMinRam] = useState("0");
  const [maxEur, setMaxEur] = useState("");
  const [sort, setSort] = useState<"price_asc" | "drop_asc" | "ram_desc" | "disk_desc">("price_asc");
  const [q, setQ] = useState("");
  const [updatedLabel, setUpdatedLabel] = useState("");

  useEffect(() => {
    setUpdatedLabel(formatUpdatedAt(latestIso(items.map((o) => o.last_seen_at)), locale));
  }, [items, locale]);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/v1/auctions?limit=150", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: OfferDTO[] } | null) => {
        if (!ctrl.signal.aborted && d && Array.isArray(d.items)) setItems(d.items);
      })
      .catch(() => {})
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, []);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const minRamN = Number(minRam) || 0;
    const maxEurN = maxEur.trim() ? Number(maxEur) : null;
    const out = items.filter((o) => {
      const s = o.specs || {};
      if (nvmeOnly && !s.has_nvme) return false;
      if (eccOnly && !s.ecc) return false;
      if (droppingOnly && s.fixed_price) return false;
      if (dc !== "all" && !String(o.datacenter || "").toUpperCase().startsWith(dc)) return false;
      if (minRamN > 0 && Number(s.ram_gb || 0) < minRamN) return false;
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
        const ta = sa.fixed_price ? 1e9 : Number(sa.reduce_next_s || 1e9);
        const tb = sb.fixed_price ? 1e9 : Number(sb.reduce_next_s || 1e9);
        return ta - tb || a.price_amount - b.price_amount;
      }
      if (sort === "ram_desc") return Number(sb.ram_gb || 0) - Number(sa.ram_gb || 0) || a.price_amount - b.price_amount;
      if (sort === "disk_desc") return Number(sb.disk_gb || 0) - Number(sa.disk_gb || 0) || a.price_amount - b.price_amount;
      return a.price_amount - b.price_amount;
    });
  }, [items, nvmeOnly, eccOnly, droppingOnly, dc, minRam, maxEur, sort, q]);

  const handleReset = () => {
    setNvmeOnly(false);
    setEccOnly(false);
    setDroppingOnly(false);
    setDc("all");
    setMinRam("0");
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
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          {updatedLabel && (
            <span className="update-stamp">
              <span className="update-dot" aria-hidden="true" />
              <span>{updatedLabel}</span>
            </span>
          )}
          <span className="tag-badge mono">
            {loading ? <span className="sk sk-pill" style={{ width: "52px", height: "13px" }} /> : `${filtered.length} / ${items.length} ${t.table.liveUnit}`}
          </span>
        </div>
      </div>

      <div className="sticky-filter-bar" aria-label="Auction filters">
        <div className="filter-bar-row">
          <div className="ct-input-wrap" style={{ flex: "1 1 200px", maxWidth: "260px" }}>
            <Search size={13} className="ct-input-icon" aria-hidden="true" />
            <input
              className="text-input"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t.pages.auctionsPlaceholder}
            />
          </div>

          <div style={{ minWidth: "120px" }}>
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

          <div style={{ minWidth: "122px" }}>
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

          <input
            className="text-input mono"
            style={{ width: "120px" }}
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
          <button
            type="button"
            className={nvmeOnly ? "chip-btn active" : "chip-btn"}
            aria-pressed={nvmeOnly}
            onClick={() => setNvmeOnly((v) => !v)}
          >
            {nvmeOnly && <Check size={11.5} aria-hidden="true" />}
            <span>NVMe</span>
          </button>
          <button
            type="button"
            className={eccOnly ? "chip-btn active" : "chip-btn"}
            aria-pressed={eccOnly}
            onClick={() => setEccOnly((v) => !v)}
          >
            {eccOnly && <Check size={11.5} aria-hidden="true" />}
            <span>ECC</span>
          </button>
          <button
            type="button"
            className={droppingOnly ? "chip-btn active" : "chip-btn"}
            aria-pressed={droppingOnly}
            onClick={() => setDroppingOnly((v) => !v)}
          >
            {droppingOnly && <Check size={11.5} aria-hidden="true" />}
            <span>{mStr.aucDroppingOnly}</span>
          </button>
        </div>
      </div>

      <div className="panel-box">
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th>{t.table.planProvider}</th>
                <th>{mStr.cols.ram}</th>
                <th>{mStr.cols.disk}</th>
                <th className="col-hide-sm">{t.table.dc}</th>
                <th>{t.pages.nextDrop}</th>
                <th className="col-num">{t.table.price}</th>
                <th className="col-num"></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeletonRows rows={8} cols={7} hideCols={[3]} />
              ) : filtered.length > 0 ? (
                filtered.map((o) => {
                  const s = o.specs || {};
                  const secs = Number(s.reduce_next_s || 0);
                  const mins = Math.max(1, Math.round(secs / 60));
                  const pct = s.fixed_price
                    ? 0
                    : Math.max(8, Math.min(100, Math.round((1 - Math.min(secs, 43200) / 43200) * 100)));
                  const specials = Array.isArray(s.specials) ? (s.specials as string[]).slice(0, 2).join(" · ") : "";
                  return (
                    <tr key={o.id}>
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
                      </td>
                      <td className="col-num">
                        <a className="inspect-link" href={o.source_url} target="_blank" rel="noopener">
                          <span>{t.table.inspect}</span>
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </a>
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
