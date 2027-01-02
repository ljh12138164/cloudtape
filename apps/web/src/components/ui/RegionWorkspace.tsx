import { useEffect, useMemo, useState } from "react";
import { Check, Plus } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import type { SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, type OfferDTO } from "@/lib/api";
import { useCnyPreference } from "@/lib/cnyStore";
import {
  COMPARE_EVENT,
  MAX_COMPARE_ITEMS,
  readCompareList,
  toggleCompareOffer,
  type CompareEntry,
} from "@/lib/compareStore";
import { formatBandwidth, formatCNY, formatDatacenter, formatUpdatedAt, latestIso, toApproxCNY } from "@/lib/specLabels";
import { ProviderMark } from "./ProviderMark";
import { TableSkeletonRows } from "./SkeletonRows";

interface RegionWorkspaceProps {
  region: string;
  regionLabel: string;
  locale: SupportedLocale;
  t: Dictionary;
  planBase: string;
  initialItems: OfferDTO[];
}

type RegTab = "vps" | "esim" | "ai";

export function RegionWorkspace({ region, regionLabel, locale, t, planBase, initialItems }: RegionWorkspaceProps) {
  const mStr = MARKET_STRINGS[locale];
  const [items, setItems] = useState<OfferDTO[]>(initialItems);
  const [loading, setLoading] = useState<boolean>(initialItems.length === 0);
  const [tab, setTab] = useState<RegTab>("vps");
  const [excludeIpv6, setExcludeIpv6] = useState<boolean>(false);
  const [compareIds, setCompareIds] = useState<Set<number>>(new Set());
  const [updatedLabel, setUpdatedLabel] = useState<string>("");
  const { showCny, toggleCny, fxRates } = useCnyPreference(locale === "zh");

  useEffect(() => {
    const sync = (list?: CompareEntry[]) => setCompareIds(new Set((list ?? readCompareList()).map((x) => x.id)));
    sync();
    const onCustom = (e: Event) => sync((e as CustomEvent<CompareEntry[]>).detail);
    window.addEventListener(COMPARE_EVENT, onCustom);
    return () => window.removeEventListener(COMPARE_EVENT, onCustom);
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    const reg = encodeURIComponent(region);
    Promise.all([
      fetch(`/api/v1/offers?region=${reg}&category=vps&stock=in_stock&group_sku=1&sort=price_asc&limit=120`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { items?: OfferDTO[] } | null) => (Array.isArray(d?.items) ? d.items : []))
        .catch(() => [] as OfferDTO[]),
      fetch(`/api/v1/offers?region=${reg}&category=esim&min_data_gb=1&stock=in_stock&sort=unit_asc&limit=120`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { items?: OfferDTO[] } | null) => (Array.isArray(d?.items) ? d.items : []))
        .catch(() => [] as OfferDTO[]),
      fetch(`/api/v1/offers?region=${reg}&category=ai&sub_category=gpu-cloud&stock=in_stock&sort=price_asc&limit=60`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { items?: OfferDTO[] } | null) => (Array.isArray(d?.items) ? d.items : []))
        .catch(() => [] as OfferDTO[]),
    ])
      .then(([vpsList, esimList, gpuList]) => {
        if (ctrl.signal.aborted) return;
        const merged = [...vpsList, ...esimList, ...gpuList];
        if (merged.length > 0 || initialItems.length === 0) setItems(merged);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [region]);

  useEffect(() => {
    setUpdatedLabel(formatUpdatedAt(latestIso(items.map((o) => o.last_seen_at)), locale));
  }, [items, locale]);

  const counts = useMemo(() => {
    const c = { vps: 0, esim: 0, ai: 0 };
    for (const o of items) {
      if (o.category === "vps") c.vps++;
      else if (o.category === "esim") c.esim++;
      else if (o.category === "ai") c.ai++;
    }
    return c;
  }, [items]);

  // If VPS is empty in this region but eSIM/AI has items, auto-pick first available category
  useEffect(() => {
    if (loading || !items.length) return;
    if (tab === "vps" && counts.vps === 0) {
      if (counts.esim > 0) setTab("esim");
      else if (counts.ai > 0) setTab("ai");
    }
  }, [loading, items.length, tab, counts]);

  const rows = useMemo(() => {
    return items.filter((o) => {
      if (o.category !== tab) return false;
      if (tab === "vps" && excludeIpv6) {
        const isV6 = Boolean(o.specs?.ipv6_only) || (o.tags || []).includes("ipv6-only") || o.offer_key.toLowerCase().includes("-v6:");
        if (isV6) return false;
      }
      return true;
    });
  }, [items, tab, excludeIpv6]);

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

  const renderCny = (o: OfferDTO, suffix: string) => {
    if (!showCny) return null;
    const cny = toApproxCNY(o.normalized_monthly_usd ?? o.price_amount, o.normalized_monthly_usd != null ? "USD" : o.currency, fxRates);
    if (cny == null) return null;
    return <span className="price-sub">≈ {formatCNY(cny)}{suffix}</span>;
  };

  const colCount = tab === "vps" ? 7 : 6;

  return (
    <>
      <div className="sticky-filter-bar" style={{ marginTop: "10px" }} aria-label={t.filters.type}>
        <div className="filter-bar-row" style={{ justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <div className="channel-tabs" role="tablist">
              {(["vps", "esim", "ai"] as const)
                .filter((k) => k === "vps" || counts[k] > 0 || tab === k)
                .map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={tab === k}
                    className={tab === k ? "channel-tab active" : "channel-tab"}
                    onClick={() => setTab(k)}
                  >
                    {k === "vps" ? mStr.tabs.vps : k === "esim" ? mStr.tabs.esim : mStr.tabs.gpu}
                    {counts[k] > 0 ? ` (${counts[k]})` : ""}
                  </button>
                ))}
            </div>
            {tab === "vps" && (
              <button
                type="button"
                className={excludeIpv6 ? "chip-btn active" : "chip-btn"}
                aria-pressed={excludeIpv6}
                onClick={() => setExcludeIpv6((v) => !v)}
              >
                {mStr.excludeIpv6}
              </button>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span className="update-stamp" style={{ visibility: updatedLabel ? "visible" : "hidden" }}>
              <span className="update-dot" aria-hidden="true" />
              <span>{updatedLabel || "—"}</span>
            </span>
            <button type="button" className={showCny ? "chip-btn active" : "chip-btn"} aria-pressed={showCny} onClick={toggleCny}>
              {showCny ? mStr.cnyHint : mStr.cnyBtn}
            </button>
            <span className="tag-badge tag-blue mono">{rows.length}</span>
          </div>
        </div>
      </div>

      <div className="panel-box">
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              {tab === "vps" && (
                <tr>
                  <th>{t.table.planProvider}</th>
                  <th>{mStr.cols.vcpu} / {mStr.cols.ram}</th>
                  <th className="col-hide-sm">{mStr.cols.disk}</th>
                  <th className="col-hide-sm">{mStr.cols.traffic}</th>
                  <th className="col-hide-sm">{t.table.dc}</th>
                  <th className="col-num">{t.table.price}</th>
                  <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                </tr>
              )}
              {tab === "esim" && (
                <tr>
                  <th>{t.table.planProvider}</th>
                  <th>{mStr.cols.data}</th>
                  <th>{mStr.cols.days}</th>
                  <th className="col-hide-sm">{mStr.cols.operators}</th>
                  <th className="col-num">{mStr.cols.perGb} / {mStr.cols.totalPrice}</th>
                  <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                </tr>
              )}
              {tab === "ai" && (
                <tr>
                  <th>{t.table.planProvider}</th>
                  <th>{mStr.cols.vram}</th>
                  <th className="col-hide-sm">{mStr.cols.hostSpec}</th>
                  <th className="col-hide-sm">{mStr.cols.nodes}</th>
                  <th className="col-num">{mStr.cols.hourly}</th>
                  <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
                </tr>
              )}
            </thead>
            <tbody>
              {loading ? (
                <TableSkeletonRows rows={6} cols={colCount} hideCols={[2, 3]} />
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={colCount} style={{ padding: "32px", textAlign: "center", color: "var(--ink-muted)" }}>
                    {t.table.empty}
                  </td>
                </tr>
              ) : (
                rows.map((o) => {
                  const s = o.specs || {};
                  if (tab === "vps") {
                    const isIpv6 = Boolean(s.ipv6_only) || (o.tags || []).includes("ipv6-only") || o.offer_key.toLowerCase().includes("-v6:");
                    const cycleTag = mStr.cycleLock[o.billing_cycle] || "";
                    const cpuRam = [
                      s.vcpu ? `${s.vcpu} vCPU` : s.cpu ? String(s.cpu).slice(0, 18) : "",
                      s.ram_gb ? `${Number(s.ram_gb) >= 1 ? Math.round(Number(s.ram_gb)) : Number(s.ram_gb).toFixed(1)} GB` : "",
                    ].filter(Boolean).join(" · ") || "—";
                    const disk = s.disk_summary ? String(s.disk_summary).slice(0, 34) : s.disk_gb ? `${s.disk_gb} GB${s.has_nvme ? " NVMe" : ""}` : "—";
                    const bw =
                      formatBandwidth(
                        typeof s.bandwidth_gb === "number" ? s.bandwidth_gb : undefined,
                        typeof s.bandwidth_mbps === "number" ? s.bandwidth_mbps : typeof s.port_speed_mbps === "number" ? s.port_speed_mbps : undefined,
                        locale,
                      ) || (s.traffic ? String(s.traffic) : "—");
                    return (
                      <tr key={o.id}>
                        <td>
                          <div className="plan-cell">
                            <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                            <div className="plan-cell-body">
                              <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                <span>{o.title}</span>
                                {isIpv6 && <span className="tag-badge tag-warn">{mStr.ipv6Badge}</span>}
                                {cycleTag && <span className="tag-badge tag-amber">{cycleTag}</span>}
                              </span>
                              <span className="plan-sub">{o.provider_name}</span>
                            </div>
                          </div>
                        </td>
                        <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{cpuRam}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{disk}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{bw}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{formatDatacenter(o.datacenter, regionLabel, locale)}</td>
                        <td className="col-num">
                          <span className="price-main">{formatCurrency(o.price_amount, o.currency)}{formatCycle(o.price_basis, o.billing_cycle, locale)}</span>
                          {o.normalized_monthly_usd != null && o.billing_cycle !== "monthly" && (
                            <span className="price-sub">≈ ${o.normalized_monthly_usd.toFixed(2)}{mStr.perMo}</span>
                          )}
                          {renderCny(o, mStr.perMo)}
                        </td>
                        {renderActions(o)}
                      </tr>
                    );
                  }

                  if (tab === "esim") {
                    const isB2B = o.provider_slug === "esimaccess" || (o.tags || []).includes("b2b-wholesale");
                    const dataLbl = s.data_label || (s.data_gb ? `${s.data_gb} GB` : "—");
                    const daysLbl = s.days ? `${s.days} ${mStr.daysUnit}` : o.billing_cycle || "—";
                    const perGb = o.unit_metric_usd != null ? `$${o.unit_metric_usd.toFixed(2)}/GB` : "";
                    return (
                      <tr key={o.id}>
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
                              <span className="plan-sub">{o.provider_name} · {o.datacenter || regionLabel}</span>
                            </div>
                          </div>
                        </td>
                        <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>{dataLbl}</td>
                        <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{daysLbl}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                          <div>{s.operators ? String(s.operators).slice(0, 28) : "—"}</div>
                          {s.speed && <span className="price-sub">{String(s.speed)}</span>}
                        </td>
                        <td className="col-num">
                          <span className="price-main">{formatCurrency(o.price_amount, o.currency)}</span>
                          {perGb && <span className="price-sub">{perGb}</span>}
                          {renderCny(o, "")}
                        </td>
                        {renderActions(o)}
                      </tr>
                    );
                  }

                  // AI GPU
                  const host = [s.vcpu ? `${s.vcpu}C` : "", s.ram_gb ? `${s.ram_gb}G RAM` : "", s.disk_gb ? `${s.disk_gb}G` : ""].filter(Boolean).join(" · ") || "—";
                  return (
                    <tr key={o.id}>
                      <td>
                        <div className="plan-cell">
                          <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                          <div className="plan-cell-body">
                            <span className="plan-title">{o.title}</span>
                            <span className="plan-sub">{o.provider_name}</span>
                          </div>
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>{s.vram_gb ? `${s.vram_gb} GB` : "—"}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{host}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{o.datacenter || regionLabel}</td>
                      <td className="col-num">
                        <span className="price-main">{formatCurrency(o.price_amount, o.currency)}{mStr.perHr}</span>
                        {renderCny(o, mStr.perHr)}
                      </td>
                      {renderActions(o)}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
