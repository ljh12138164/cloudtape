import { useEffect, useState } from "react";
import { ArrowUpRight, Check, ChevronRight, Plus } from "lucide-react";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import type { SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, summarizeSpecs, type OfferDTO } from "@/lib/api";
import {
  COMPARE_EVENT,
  MAX_COMPARE_ITEMS,
  readCompareList,
  toggleCompareOffer,
  type CompareEntry,
} from "@/lib/compareStore";
import { formatBandwidth, formatDatacenter } from "@/lib/specLabels";
import { ProviderMark } from "./ProviderMark";

interface HomeShowcaseProps {
  locale: SupportedLocale;
  samples: Record<"vps" | "ai" | "esim" | "cloud", OfferDTO[]>;
  radarBase: string;
  planBase: string;
  labels: {
    heading: string;
    openChannel: string;
    inStock: string;
    planProvider: string;
    region: string;
    stock: string;
    price: string;
    compareAdd: string;
    compareAdded: string;
    maxTip: string;
    regions: Record<string, string>;
    cats: { vps: string; ai: string; esim: string; cloud: string };
  };
}

const CHANNELS: Array<{ key: "vps" | "ai" | "esim" | "cloud"; market: string; query: string }> = [
  { key: "vps", market: "vps", query: "category=vps&stock=in_stock&group_sku=1&sort=price_asc&limit=8" },
  { key: "ai", market: "llm", query: "category=ai&sub_category=llm-api&hide_free=1&stock=in_stock&sort=output_asc&limit=8" },
  { key: "esim", market: "esim", query: "category=esim&stock=in_stock&min_data_gb=1&sort=unit_asc&limit=8" },
  { key: "cloud", market: "domains", query: "category=cloud&sub_category=domain&stock=in_stock&sort=renewal_asc&limit=8" },
];

export function HomeShowcase({ locale, samples: initialSamples, radarBase, planBase, labels }: HomeShowcaseProps) {
  const mStr = MARKET_STRINGS[locale];
  const [samples, setSamples] = useState(initialSamples);
  const [loading, setLoading] = useState<boolean>(initialSamples.vps.length === 0);
  const [activeIdx, setActiveIdx] = useState(0);
  const [compareIds, setCompareIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    const sync = (list?: CompareEntry[]) => setCompareIds(new Set((list ?? readCompareList()).map((x) => x.id)));
    sync();
    const onCustom = (e: Event) => sync((e as CustomEvent<CompareEntry[]>).detail);
    window.addEventListener(COMPARE_EVENT, onCustom);
    return () => window.removeEventListener(COMPARE_EVENT, onCustom);
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    Promise.all(
      CHANNELS.map((ch) =>
        fetch(`/api/v1/offers?${ch.query}`, { signal: ctrl.signal })
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { items?: OfferDTO[] } | null) => [ch.key, d?.items || null] as const)
          .catch(() => [ch.key, null] as const),
      ),
    )
      .then((results) => {
        if (ctrl.signal.aborted) return;
        setSamples((prev) => {
          const next = { ...prev };
          for (const [k, list] of results) {
            if (list && list.length > 0) next[k] = list;
          }
          return next;
        });
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, []);

  const current = CHANNELS[activeIdx]!;
  const rows = samples[current.key] || [];
  const isVps = current.key === "vps";

  return (
    <div>
      <div className="wb-toolbar">
        <div className="wb-tabs" role="tablist">
          {CHANNELS.map((ch, idx) => (
            <button
              key={ch.key}
              type="button"
              role="tab"
              aria-selected={idx === activeIdx}
              className={idx === activeIdx ? "wb-tab active" : "wb-tab"}
              onClick={() => setActiveIdx(idx)}
            >
              {labels.cats[ch.key]}
            </button>
          ))}
        </div>

        <a className="inspect-link" href={`${radarBase}?market=${current.market}`}>
          <span>{labels.openChannel}</span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </a>
      </div>

      <div className="showcase-card">
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              {isVps ? (
                <tr>
                  <th>{labels.planProvider}</th>
                  <th>{mStr.cols.vcpu}</th>
                  <th>{mStr.cols.ram}</th>
                  <th className="col-hide-sm">{mStr.cols.disk}</th>
                  <th className="col-hide-sm">{labels.region}</th>
                  <th>{labels.stock}</th>
                  <th className="col-num">{labels.price}</th>
                  <th className="col-num col-actions"></th>
                </tr>
              ) : (
                <tr>
                  <th>{labels.planProvider}</th>
                  <th>{mStr.cols.hostSpec.split(" / ")[0] || "Spec"}</th>
                  <th className="col-hide-sm">{labels.region}</th>
                  <th>{labels.stock}</th>
                  <th className="col-num">{labels.price}</th>
                  <th className="col-num col-actions"></th>
                </tr>
              )}
            </thead>
            <tbody>
              {rows.length > 0 ? (
                rows.slice(0, 8).map((o) => {
                  const s = o.specs || {};
                  const href = o.is_ephemeral ? o.source_url : `${planBase}?id=${o.id}`;
                  const isIpv6 = Boolean(s.ipv6_only) || (o.tags || []).includes("ipv6-only") || o.offer_key.toLowerCase().includes("-v6:");
                  const isB2B = o.category === "esim" && (o.provider_slug === "esimaccess" || (o.tags || []).includes("b2b-wholesale"));
                  const cycleLock = o.category === "vps" ? mStr.cycleLock[o.billing_cycle] || "" : "";
                  const skuDcs = Array.isArray(s.sku_dcs) ? (s.sku_dcs as string[]) : [];
                  const extraDcs = skuDcs.length > 1 ? skuDcs.length - 1 : 0;
                  const dcPrimary = formatDatacenter(o.datacenter, labels.regions[o.region] || o.region.toUpperCase(), locale);
                  const cpuLbl = s.vcpu ? `${s.vcpu}C` : "—";
                  const ramLbl = s.ram_gb ? `${Number(s.ram_gb) >= 1 ? Math.round(Number(s.ram_gb)) : Number(s.ram_gb).toFixed(1)} GB` : "—";
                  const diskLbl = s.disk_summary
                    ? String(s.disk_summary).slice(0, 32)
                    : s.disk_gb
                    ? `${s.disk_gb} GB${s.has_nvme ? " NVMe" : ""}`
                    : "—";
                  const bwLbl = formatBandwidth(
                    typeof s.bandwidth_gb === "number" ? s.bandwidth_gb : undefined,
                    typeof s.bandwidth_mbps === "number" ? s.bandwidth_mbps : typeof s.port_speed_mbps === "number" ? s.port_speed_mbps : undefined,
                    locale,
                  );
                  const inCompare = compareIds.has(o.id);
                  const disabled = !inCompare && compareIds.size >= MAX_COMPARE_ITEMS;

                  const actionCell = (
                    <td className="col-num col-actions" style={{ whiteSpace: "nowrap" }}>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className={inCompare ? "compare-mini-btn active" : "compare-mini-btn"}
                          disabled={disabled}
                          title={disabled ? labels.maxTip : labels.compareAdd}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleCompareOffer(o, locale);
                          }}
                        >
                          {inCompare ? <Check size={11} aria-hidden="true" /> : <Plus size={11} aria-hidden="true" />}
                          <span>{inCompare ? labels.compareAdded : labels.compareAdd}</span>
                        </button>
                        <ChevronRight size={14} className="row-chevron" aria-hidden="true" />
                      </div>
                    </td>
                  );

                  const planCell = (
                    <td>
                      <div className="plan-cell">
                        <ProviderMark slug={o.provider_slug} name={o.provider_name} size="sm" />
                        <div className="plan-cell-body">
                          <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <span>{o.title}</span>
                            {isIpv6 && <span className="tag-badge tag-warn">{mStr.ipv6Badge}</span>}
                            {cycleLock && <span className="tag-badge tag-amber">{cycleLock}</span>}
                            {isB2B && <span className="tag-badge tag-amber">{mStr.b2bShort}</span>}
                          </span>
                          <span className="plan-sub">{o.provider_name}</span>
                        </div>
                      </div>
                    </td>
                  );

                  if (isVps) {
                    return (
                      <tr
                        key={o.id}
                        className="clickable"
                        onClick={() => {
                          if (o.is_ephemeral) window.open(o.source_url, "_blank", "noopener");
                          else window.location.href = href;
                        }}
                      >
                        {planCell}
                        <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{cpuLbl}</td>
                        <td className="mono" style={{ fontSize: "12px", fontWeight: 600, whiteSpace: "nowrap" }}>{ramLbl}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                          <div>{diskLbl}</div>
                          {bwLbl && <span className="price-sub">{mStr.trafficPrefix}{bwLbl}</span>}
                        </td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                          <div className="dc-cell">
                            <span className="dc-main" title={dcPrimary}>{dcPrimary}</span>
                            {extraDcs > 0 && <span className="tag-badge">+{extraDcs} {mStr.moreDcs}</span>}
                          </div>
                        </td>
                        <td>
                          <span className="stock-pill stock-in">
                            <span className="stock-dot" />
                            {labels.inStock}
                          </span>
                        </td>
                        <td className="col-num">
                          <span className="price-main">
                            {formatCurrency(o.price_amount, o.currency)}
                            {formatCycle(o.price_basis, o.billing_cycle, locale)}
                          </span>
                          {o.billing_cycle !== "monthly" && o.normalized_monthly_usd != null && (
                            <span className="price-sub">≈ ${o.normalized_monthly_usd.toFixed(2)}{mStr.perMo}</span>
                          )}
                        </td>
                        {actionCell}
                      </tr>
                    );
                  }

                  return (
                    <tr
                      key={o.id}
                      className="clickable"
                      onClick={() => {
                        if (o.is_ephemeral) window.open(o.source_url, "_blank", "noopener");
                        else window.location.href = href;
                      }}
                    >
                      {planCell}
                      <td className="mono" style={{ fontSize: "12px" }}>{summarizeSpecs(o)}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{dcPrimary}</td>
                      <td>
                        <span className="stock-pill stock-in">
                          <span className="stock-dot" />
                          {labels.inStock}
                        </span>
                      </td>
                      <td className="col-num">
                        <span className="price-main">
                          {formatCurrency(o.price_amount, o.currency)}
                          {formatCycle(o.price_basis, o.billing_cycle, locale)}
                        </span>
                      </td>
                      {actionCell}
                    </tr>
                  );
                })
              ) : loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={`hsk-${i}`} aria-hidden="true">
                    <td colSpan={isVps ? 8 : 6}>
                      <span className="sk sk-line" style={{ width: `${55 + (i % 3) * 15}%` }} />
                    </td>
                  </tr>
                ))
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
