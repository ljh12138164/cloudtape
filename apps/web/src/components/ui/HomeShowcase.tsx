import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUpRight, Check, ChevronRight, Plus } from "lucide-react";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import type { SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, type OfferDTO } from "@/lib/api";
import { requestOutboundJump } from "@/lib/outboundDisclaimer";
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
  samples: Record<"vps" | "ai" | "gpu" | "esim" | "cloud", OfferDTO[]>;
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
    inspect: string;
    compareAdd: string;
    compareAdded: string;
    maxTip: string;
    regions: Record<string, string>;
    cats: { vps: string; ai: string; esim: string; cloud: string };
  };
}

const CHANNELS: Array<{ key: "vps" | "ai" | "gpu" | "esim" | "cloud"; market: string; query: string }> = [
  { key: "vps", market: "vps", query: "category=vps&stock=in_stock&group_sku=1&sort=price_asc&limit=8" },
  { key: "ai", market: "llm", query: "category=ai&sub_category=llm-api&hide_free=1&stock=in_stock&sort=output_asc&limit=8" },
  { key: "gpu", market: "gpu", query: "category=ai&sub_category=gpu-cloud&stock=in_stock&sort=price_asc&limit=8" },
  { key: "esim", market: "esim", query: "category=esim&stock=in_stock&min_data_gb=1&sort=unit_asc&limit=8" },
  { key: "cloud", market: "domains", query: "category=cloud&sub_category=domain&stock=in_stock&sort=renewal_asc&limit=8" },
];

export function HomeShowcase({ locale, samples: initialSamples, radarBase, planBase, labels }: HomeShowcaseProps) {
  const mStr = MARKET_STRINGS[locale];
  const [samples, setSamples] = useState(initialSamples);
  const [loading, setLoading] = useState<boolean>(initialSamples.vps.length === 0);
  const [activeIdx, setActiveIdx] = useState(0);
  const [compareIds, setCompareIds] = useState<Set<number>>(new Set());
  const fetchedChannelsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const sync = (list?: CompareEntry[]) => setCompareIds(new Set((list ?? readCompareList()).map((x) => x.id)));
    sync();
    const onCustom = (e: Event) => sync((e as CustomEvent<CompareEntry[]>).detail);
    window.addEventListener(COMPARE_EVENT, onCustom);
    return () => window.removeEventListener(COMPARE_EVENT, onCustom);
  }, []);

  useEffect(() => {
    const ch = CHANNELS[activeIdx];
    if (!ch || fetchedChannelsRef.current.has(ch.key)) return;
    fetchedChannelsRef.current.add(ch.key);
    const ctrl = new AbortController();
    fetch(`/api/v1/offers?${ch.query}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: OfferDTO[] } | null) => {
        if (ctrl.signal.aborted) return;
        const list = d?.items;
        if (list && list.length > 0) {
          setSamples((prev) => ({ ...prev, [ch.key]: list }));
        }
      })
      .catch(() => {
        fetchedChannelsRef.current.delete(ch.key);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [activeIdx]);

  const current = CHANNELS[activeIdx]!;
  const rows = samples[current.key] || [];
  const chKey = current.key;
  const colSpan = chKey === "vps" ? 8 : chKey === "esim" || chKey === "gpu" ? 7 : 6;
  const tabLabel = (k: typeof current.key) =>
    k === "vps" ? mStr.tabs.vps : k === "ai" ? mStr.tabs.llm : k === "gpu" ? mStr.tabs.gpu : k === "esim" ? mStr.tabs.esim : mStr.tabs.domains;

  const openOffer = (o: OfferDTO) => {
    if (o.is_ephemeral) {
      requestOutboundJump({
        url: o.buy_url || o.source_url,
        title: o.title,
        provider: o.provider_name,
        price: formatCurrency(o.price_amount, o.currency),
        meta: o.datacenter || o.region,
        isAffiliate: o.is_affiliate,
      });
    } else {
      window.location.href = `${planBase}?id=${o.id}`;
    }
  };

  const onRowKeyDown = (e: KeyboardEvent<HTMLTableRowElement>, o: OfferDTO) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openOffer(o);
    }
  };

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
              {tabLabel(ch.key)}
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
              {chKey === "vps" && (
                <tr>
                  <th>{labels.planProvider}</th>
                  <th>{mStr.cols.vcpu}</th>
                  <th>{mStr.cols.ram}</th>
                  <th className="col-hide-sm">{mStr.cols.disk}</th>
                  <th className="col-hide-sm">{labels.region}</th>
                  <th>{labels.stock}</th>
                  <th className="col-num">{labels.price}</th>
                  <th className="col-num col-actions"><span className="sr-only">{labels.inspect}</span></th>
                </tr>
              )}
              {chKey === "ai" && (
                <tr>
                  <th>{labels.planProvider}</th>
                  <th>{mStr.cols.ctx}</th>
                  <th className="col-num">{mStr.cols.in1m}</th>
                  <th className="col-num">{mStr.cols.out1m}</th>
                  <th className="col-hide-sm col-num">{mStr.cols.blended}</th>
                  <th className="col-num col-actions"><span className="sr-only">{labels.inspect}</span></th>
                </tr>
              )}
              {chKey === "gpu" && (
                <tr>
                  <th>{labels.planProvider}</th>
                  <th>{mStr.cols.vram}</th>
                  <th className="col-hide-sm">{mStr.cols.interconnect}</th>
                  <th className="col-hide-sm">{mStr.cols.hostSpec}</th>
                  <th>{labels.stock}</th>
                  <th className="col-num">{mStr.cols.hourly}</th>
                  <th className="col-num col-actions"><span className="sr-only">{labels.inspect}</span></th>
                </tr>
              )}
              {chKey === "esim" && (
                <tr>
                  <th>{labels.planProvider}</th>
                  <th>{mStr.cols.data}</th>
                  <th>{mStr.cols.days}</th>
                  <th className="col-hide-sm">{mStr.cols.operators}</th>
                  <th className="col-num">{mStr.cols.perGb}</th>
                  <th className="col-num">{mStr.cols.totalPrice}</th>
                  <th className="col-num col-actions"><span className="sr-only">{labels.inspect}</span></th>
                </tr>
              )}
              {chKey === "cloud" && (
                <tr>
                  <th>{labels.planProvider}</th>
                  <th className="col-num">{mStr.cols.reg}</th>
                  <th className="col-num">{mStr.cols.renew}</th>
                  <th className="col-hide-sm col-num">{mStr.cols.renewRatio}</th>
                  <th className="col-num">{mStr.cols.tco3}</th>
                  <th className="col-num col-actions"><span className="sr-only">{labels.inspect}</span></th>
                </tr>
              )}
            </thead>
            <tbody>
              {rows.length > 0 ? (
                rows.slice(0, 8).map((o) => {
                  const s = o.specs || {};
                  const isIpv6 = Boolean(s.ipv6_only) || (o.tags || []).includes("ipv6-only") || o.offer_key.toLowerCase().includes("-v6:");
                  const isB2B = o.category === "esim" && (o.provider_slug === "esimaccess" || (o.tags || []).includes("b2b-wholesale"));
                  const cycleLock = o.category === "vps" ? mStr.cycleLock[o.billing_cycle] || "" : "";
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
                            <span>{chKey === "cloud" ? (s.tld || o.title.split(" ")[0]) : o.title}</span>
                            {isIpv6 && <span className="tag-badge tag-warn">{mStr.ipv6Badge}</span>}
                            {cycleLock && <span className="tag-badge tag-amber">{cycleLock}</span>}
                            {isB2B && <span className="tag-badge tag-amber">{mStr.b2bShort}</span>}
                          </span>
                          <span className="plan-sub">
                            {o.provider_name}
                            {chKey === "esim" && o.datacenter ? ` · ${o.datacenter}` : ""}
                            {o.provider_slug === "cloudflare_registrar" ? ` · ${mStr.cfDnsHint}` : ""}
                          </span>
                        </div>
                      </div>
                    </td>
                  );

                  if (chKey === "vps") {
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
                    return (
                      <tr key={o.id} className="clickable" tabIndex={0} onClick={() => openOffer(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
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
                            {formatCurrency(o.price_amount, o.currency, o.price_basis === "hour")}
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

                  if (chKey === "ai") {
                    const ctx = typeof s.context_length === "number" && s.context_length > 0 ? `${Math.round(s.context_length / 1000)}K` : "—";
                    const inP = typeof s.input_per_1m === "number" ? s.input_per_1m : null;
                    const outP = typeof s.output_per_1m === "number" ? s.output_per_1m : o.price_amount;
                    const blended = typeof s.blended_per_1m === "number" ? s.blended_per_1m : null;
                    return (
                      <tr key={o.id} className="clickable" tabIndex={0} onClick={() => openOffer(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
                        {planCell}
                        <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{ctx}</td>
                        <td className="mono col-num" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                          {inP != null ? `$${inP < 0.01 ? inP.toFixed(4) : inP.toFixed(2)}` : "—"}
                        </td>
                        <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 700, whiteSpace: "nowrap" }}>
                          ${outP < 0.01 ? outP.toFixed(4) : outP.toFixed(2)}
                        </td>
                        <td className="mono col-hide-sm col-num" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                          {blended != null ? `$${blended < 0.01 ? blended.toFixed(4) : blended.toFixed(2)}` : "—"}
                        </td>
                        {actionCell}
                      </tr>
                    );
                  }

                  if (chKey === "gpu") {
                    const hostSpec = [s.vcpu ? `${s.vcpu}C` : "", s.ram_gb ? `${s.ram_gb}G RAM` : ""].filter(Boolean).join(" · ") || "—";
                    return (
                      <tr key={o.id} className="clickable" tabIndex={0} onClick={() => openOffer(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
                        {planCell}
                        <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>{s.vram_gb ? `${s.vram_gb} GB` : "—"}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{s.interconnect || "—"}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{hostSpec}</td>
                        <td>
                          <span className="stock-pill stock-in">
                            <span className="stock-dot" />
                            {labels.inStock}
                          </span>
                        </td>
                        <td className="col-num">
                          <span className="price-main">{formatCurrency(o.price_amount, o.currency)}{mStr.perHr}</span>
                        </td>
                        {actionCell}
                      </tr>
                    );
                  }

                  if (chKey === "esim") {
                    const dataLbl = s.data_label || (s.data_gb ? `${s.data_gb} GB` : "—");
                    const daysLbl = s.days ? `${s.days} ${mStr.daysUnit}` : o.billing_cycle || "—";
                    const perGb = o.unit_metric_usd != null ? `$${o.unit_metric_usd.toFixed(2)}/GB` : "—";
                    return (
                      <tr key={o.id} className="clickable" tabIndex={0} onClick={() => openOffer(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
                        {planCell}
                        <td className="mono" style={{ fontSize: "12px", fontWeight: 600, whiteSpace: "nowrap" }}>{dataLbl}</td>
                        <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{daysLbl}</td>
                        <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                          <div>{s.operators ? String(s.operators).slice(0, 24) : "—"}</div>
                          {s.speed && <span className="price-sub">{String(s.speed)}</span>}
                        </td>
                        <td className="mono col-num" style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap" }}>{perGb}</td>
                        <td className="col-num"><span className="price-main">{formatCurrency(o.price_amount, o.currency)}</span></td>
                        {actionCell}
                      </tr>
                    );
                  }

                  // Domains
                  const reg = typeof s.registration === "number" ? s.registration : o.price_amount;
                  const ren = typeof s.renewal === "number" ? s.renewal : null;
                  const tco3 = typeof s.tco_3yr === "number" ? s.tco_3yr : ren != null ? reg + ren * 2 : null;
                  const ratio = ren != null && reg > 0 ? ren / reg : null;
                  return (
                    <tr key={o.id} className="clickable" tabIndex={0} onClick={() => openOffer(o)} onKeyDown={(e) => onRowKeyDown(e, o)}>
                      {planCell}
                      <td className="mono col-num" style={{ fontSize: "12.5px", whiteSpace: "nowrap" }}>${reg.toFixed(2)}</td>
                      <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 700, whiteSpace: "nowrap" }}>
                        {ren != null ? `$${ren.toFixed(2)}${mStr.perYr}` : "—"}
                      </td>
                      <td className="mono col-hide-sm col-num" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>
                        {ratio != null ? (
                          <span className={ratio >= 2.5 ? "tag-badge tag-warn" : ratio >= 1.5 ? "tag-badge tag-amber" : "tag-badge"}>
                            {ratio.toFixed(1)}×
                          </span>
                        ) : "—"}
                      </td>
                      <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 700, whiteSpace: "nowrap" }}>
                        {tco3 != null ? `$${tco3.toFixed(2)}` : "—"}
                      </td>
                      {actionCell}
                    </tr>
                  );
                })
              ) : loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={`hsk-${i}`} aria-hidden="true">
                    <td colSpan={colSpan}>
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
