import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy, Plus } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import { localizePath, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, type OfferDTO } from "@/lib/api";
import { useCnyPreference } from "@/lib/cnyStore";
import { formatBandwidth, formatCNY, formatDatacenter, formatUpdatedAt, latestIso, toApproxCNY } from "@/lib/specLabels";
import { applyCollectionFilter, getCollectionBySlug } from "@/lib/collections";
import {
  COMPARE_EVENT,
  MAX_COMPARE_ITEMS,
  formatOffersMarkdownTable,
  readCompareList,
  toggleCompareOffer,
  type CompareEntry,
} from "@/lib/compareStore";
import { TableSkeletonRows } from "./SkeletonRows";
import { ProviderMark } from "./ProviderMark";

interface CollectionWorkspaceProps {
  slug: string;
  locale: SupportedLocale;
  t: Dictionary;
  title: string;
  initialItems: OfferDTO[];
}

export function CollectionWorkspace({ slug, locale, t, title, initialItems }: CollectionWorkspaceProps) {
  const col = getCollectionBySlug(slug);
  const [items, setItems] = useState<OfferDTO[]>(initialItems);
  const [loading, setLoading] = useState<boolean>(initialItems.length === 0);
  const [compareIds, setCompareIds] = useState<Set<number>>(new Set());
  const [copied, setCopied] = useState(false);
  const [updatedLabel, setUpdatedLabel] = useState("");
  const { showCny, toggleCny, fxRates } = useCnyPreference(locale === "zh");

  useEffect(() => {
    const sync = (list?: CompareEntry[]) => setCompareIds(new Set((list ?? readCompareList()).map((x) => x.id)));
    sync();
    const onCustom = (e: Event) => sync((e as CustomEvent<CompareEntry[]>).detail);
    window.addEventListener(COMPARE_EVENT, onCustom);
    return () => window.removeEventListener(COMPARE_EVENT, onCustom);
  }, []);

  useEffect(() => {
    if (!col) {
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    fetch(col.endpoint, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: OfferDTO[] } | null) => {
        if (!ctrl.signal.aborted && d && Array.isArray(d.items)) {
          setItems(applyCollectionFilter(col, d.items));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [slug]);

  useEffect(() => {
    setUpdatedLabel(formatUpdatedAt(latestIso(items.map((o) => o.last_seen_at)), locale));
  }, [items, locale]);

  const planBase = localizePath("/plan", locale);
  const mStr = MARKET_STRINGS[locale];
  const sample = items[0];
  const kind: "vps" | "llm" | "gpu" | "esim" | "domain" =
    sample?.category === "ai"
      ? sample.sub_category === "llm-api"
        ? "llm"
        : "gpu"
      : sample?.category === "esim"
      ? "esim"
      : sample?.category === "cloud" && sample.sub_category === "domain"
      ? "domain"
      : col?.category === "ai"
      ? slug.includes("gpu")
        ? "gpu"
        : "llm"
      : col?.category === "esim"
      ? "esim"
      : col?.category === "cloud"
      ? "domain"
      : "vps";

  const handleCopyMarkdown = async () => {
    const md = formatOffersMarkdownTable(
      title,
      items.slice(0, 30),
      {
        plan: t.table.planProvider,
        provider: t.drawer.provider,
        region: t.table.region,
        specs: t.table.specs,
        stock: t.table.stock,
        price: t.table.price,
        sourcePrefix: mStr.sourcePrefix,
        stockLabels: {
          in_stock: t.table.inStock,
          low_stock: t.table.lowStock,
          out_of_stock: t.table.outOfStock,
          unknown: t.table.unknown,
        },
      },
      window.location.href,
      locale,
    );
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {}
  };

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
            onClick={() => toggleCompareOffer(o, locale)}
            title={disabled ? t.compare.maxTip : t.compare.addBtn}
          >
            {inCompare ? <Check size={12} aria-hidden="true" /> : <Plus size={12} aria-hidden="true" />}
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

  const colCount = kind === "vps" ? 8 : 7;

  return (
    <div className="panel-box">
      <div className="showcase-head">
        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <span className="mono" style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink-muted)" }}>
            {loading ? <span className="sk sk-pill" style={{ width: "86px", height: "14px" }} /> : `${items.length} ${t.collections.liveCount}`}
          </span>
          <span className="update-stamp" style={{ visibility: updatedLabel ? "visible" : "hidden" }}>
            <span className="update-dot" aria-hidden="true" />
            <span>{updatedLabel || "—"}</span>
          </span>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className={showCny ? "chip-btn active" : "chip-btn"} aria-pressed={showCny} onClick={toggleCny}>
            {showCny ? mStr.cnyHint : mStr.cnyBtn}
          </button>
          <button type="button" className="btn-ghost btn-compact" onClick={handleCopyMarkdown}>
            {copied ? <Check size={12.5} aria-hidden="true" /> : <Copy size={12.5} aria-hidden="true" />}
            <span>{copied ? t.collections.copiedMd : t.collections.copyMd}</span>
          </button>
          {col && (
            <a className="btn-primary btn-compact" href={`${localizePath("/radar", locale)}?${col.radarQuery}`}>
              <span>{t.collections.filterInRadar}</span>
              <ArrowRight size={12.5} aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      <div className="table-wrap">
        <table className="spec-table">
          <thead>
            {kind === "vps" && (
              <tr>
                <th>{t.table.planProvider}</th>
                <th>{mStr.cols.vcpu}</th>
                <th>{mStr.cols.ram}</th>
                <th>{mStr.cols.disk}</th>
                <th className="col-hide-sm">{mStr.cols.traffic}</th>
                <th className="col-hide-sm">{t.table.region}</th>
                <th className="col-num">{t.table.price}</th>
                <th className="col-num"><span className="sr-only">{t.table.inspect}</span></th>
              </tr>
            )}
            {kind === "llm" && (
              <tr>
                <th>{t.table.planProvider}</th>
                <th>{mStr.cols.ctx}</th>
                <th className="col-num">{mStr.cols.in1m}</th>
                <th className="col-num">{mStr.cols.out1m}</th>
                <th className="col-hide-sm col-num">{mStr.cols.blended}</th>
                <th className="col-hide-sm">{mStr.cols.extra}</th>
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
          </thead>
          <tbody>
            {loading ? (
              <TableSkeletonRows rows={6} cols={colCount} hideCols={[4, 5]} />
            ) : items.length > 0 ? (
              items.map((o) => {
                const s = o.specs || {};
                const isIpv6Only = Boolean(s.ipv6_only) || (o.tags || []).includes("ipv6-only") || o.offer_key.toLowerCase().includes("-v6:");
                const isB2B = o.provider_slug === "esimaccess" || (o.tags || []).includes("b2b-wholesale");
                const isB2C = o.category === "esim" && !isB2B;
                const isRunpodOverlap = o.provider_slug === "shadeform" && (String(s.cloud || "").toLowerCase() === "runpod" || s.direct_source === "runpod");
                const skuDcs = Array.isArray(s.sku_dcs) ? (s.sku_dcs as string[]) : [];
                const extraDcs = skuDcs.length > 1 ? skuDcs.length - 1 : 0;
                const firstYr = o.setup_fee > 0 && o.billing_cycle === "monthly" ? o.price_amount + o.setup_fee / 12 : null;
                const cycleTag = o.category === "vps" ? mStr.cycleLock[o.billing_cycle] || "" : "";
                const routeTag = typeof s.route === "string" && s.route && s.route !== "Standard KVM" ? s.route : "";

                if (kind === "vps") {
                  const cpuLbl = s.vcpu ? `${s.vcpu} vCPU` : s.cpu ? String(s.cpu).slice(0, 22) : "—";
                  const ramLbl = s.ram_gb ? `${Number(s.ram_gb) >= 1 ? Math.round(Number(s.ram_gb)) : Number(s.ram_gb).toFixed(1)} GB` : "—";
                  const diskLbl = s.disk_summary ? String(s.disk_summary).slice(0, 40) : s.disk_gb ? `${s.disk_gb} GB${s.has_nvme ? " NVMe" : ""}` : "—";
                  const bwLbl =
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
                              {isIpv6Only && <span className="tag-badge tag-warn">{mStr.ipv6Badge}</span>}
                              {routeTag && <span className="tag-badge tag-blue">{routeTag}</span>}
                              {cycleTag && <span className="tag-badge tag-amber">{cycleTag}</span>}
                            </span>
                            <span className="plan-sub">{o.provider_name}</span>
                          </div>
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{cpuLbl}</td>
                      <td className="mono" style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap" }}>
                        {ramLbl}
                        {s.ecc ? <span className="tag-badge" style={{ marginLeft: "5px" }}>ECC</span> : null}
                      </td>
                      <td className="mono" style={{ fontSize: "12px" }}>{diskLbl}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px", whiteSpace: "nowrap" }}>{bwLbl}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                        <div className="dc-cell">
                          <span className="dc-main">{formatDatacenter(o.datacenter, t.regions[o.region] || o.region.toUpperCase(), locale)}</span>
                          {extraDcs > 0 && <span className="tag-badge tag-blue" title={skuDcs.join(", ")}>+{extraDcs} {mStr.moreDcs}</span>}
                        </div>
                      </td>
                      <td className="col-num">
                        <span className="price-main">{formatCurrency(o.price_amount, o.currency)}{formatCycle(o.price_basis, o.billing_cycle, locale)}</span>
                        {firstYr != null && <span className="price-sub">+ {formatCurrency(o.setup_fee, o.currency)} ({mStr.setupFirstYrShort} {formatCurrency(firstYr, o.currency)})</span>}
                        {o.billing_cycle !== "monthly" && o.normalized_monthly_usd != null && <span className="price-sub">≈ ${o.normalized_monthly_usd.toFixed(2)}{mStr.perMo}</span>}
                        {renderApproxCny(o.normalized_monthly_usd ?? o.price_amount, o.normalized_monthly_usd != null ? "USD" : o.currency, mStr.perMo)}
                      </td>
                      {renderActions(o)}
                    </tr>
                  );
                }

                if (kind === "llm") {
                  const inP = typeof s.input_per_1m === "number" ? s.input_per_1m : null;
                  const outP = typeof s.output_per_1m === "number" ? s.output_per_1m : o.price_amount;
                  const blended = typeof s.blended_per_1m === "number" ? s.blended_per_1m : null;
                  const ctx = typeof s.context_length === "number" && s.context_length > 0 ? `${Math.round(s.context_length / 1000)}K` : "—";
                  const extra = [s.supports_reasoning ? "Reasoning" : "", s.supports_tools ? "Tools" : "", s.quantization || "", s.is_open_weight ? "Open" : ""].filter(Boolean).join(" · ") || "—";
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
                      <td className="mono" style={{ fontSize: "12px" }}>{ctx}</td>
                      <td className="mono col-num" style={{ fontSize: "12.5px" }}>{inP != null ? `$${inP < 0.01 ? inP.toFixed(4) : inP.toFixed(2)}` : "—"}</td>
                      <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 700 }}>${outP < 0.01 ? outP.toFixed(4) : outP.toFixed(2)}</td>
                      <td className="mono col-hide-sm col-num" style={{ fontSize: "12px" }}>{blended != null ? `$${blended < 0.01 ? blended.toFixed(4) : blended.toFixed(2)}` : "—"}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>{extra}</td>
                      {renderActions(o)}
                    </tr>
                  );
                }

                if (kind === "gpu") {
                  const host = [s.vcpu ? `${s.vcpu}C` : "", s.ram_gb ? `${s.ram_gb}G` : "", s.disk_gb ? `${s.disk_gb}G` : ""].filter(Boolean).join(" · ") || "—";
                  return (
                    <tr key={o.id}>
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
                      <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700 }}>{s.vram_gb ? `${s.vram_gb} GB` : "—"}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{s.interconnect || "—"}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{host}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>{o.datacenter || "—"}</td>
                      <td className="col-num">
                        <span className="price-main">{formatCurrency(o.price_amount, o.currency)}{mStr.perHr}</span>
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
                  return (
                    <tr key={o.id}>
                      <td>
                        <div className="plan-cell">
                          <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                          <div className="plan-cell-body">
                            <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                              <span>{o.title}</span>
                              {isB2B && <span className="tag-badge tag-amber">{mStr.b2bBadge}</span>}
                              {isB2C && <span className="tag-badge tag-restock">{mStr.b2cBadge}</span>}
                            </span>
                            <span className="plan-sub">{o.provider_name} · {o.datacenter || t.regions[o.region] || o.region}</span>
                          </div>
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: "12.5px", fontWeight: 700 }}>{dataLbl}</td>
                      <td className="mono" style={{ fontSize: "12px" }}>{daysLbl}</td>
                      <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                        <div>{s.operators ? String(s.operators).slice(0, 28) : "—"}</div>
                        {s.speed && <span className="price-sub">{String(s.speed)}</span>}
                      </td>
                      <td className="mono col-num" style={{ fontSize: "12px", fontWeight: 700 }}>{perGb}</td>
                      <td className="col-num">
                        <span className="price-main">{formatCurrency(o.price_amount, o.currency)}</span>
                        {renderApproxCny(o.price_amount, o.currency, "")}
                      </td>
                      {renderActions(o)}
                    </tr>
                  );
                }

                // Domain
                const tld = s.tld || o.title.split(" ")[0];
                const reg = typeof s.registration === "number" ? s.registration : o.price_amount;
                const ren = typeof s.renewal === "number" ? s.renewal : null;
                const trn = typeof s.transfer === "number" ? s.transfer : null;
                const tco3 = typeof s.tco_3yr === "number" ? s.tco_3yr : ren != null ? reg + ren * 2 : null;
                const ratio = ren != null && reg > 0 ? ren / reg : null;
                return (
                  <tr key={o.id}>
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
                    <td className="mono col-num" style={{ fontSize: "12.5px" }}>${reg.toFixed(2)}</td>
                    <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 700 }}>{ren != null ? `$${ren.toFixed(2)}${mStr.perYr}` : "—"}</td>
                    <td className="mono col-hide-sm col-num" style={{ fontSize: "12px" }}>
                      {ratio != null ? <span className={ratio >= 2.5 ? "tag-badge tag-warn" : ratio >= 1.5 ? "tag-badge tag-amber" : "tag-badge"}>{ratio.toFixed(1)}×</span> : "—"}
                    </td>
                    <td className="mono col-hide-sm col-num" style={{ fontSize: "12px" }}>{trn != null ? `$${trn.toFixed(2)}` : "—"}</td>
                    <td className="mono col-num" style={{ fontSize: "13px", fontWeight: 700 }}>
                      {tco3 != null ? `$${tco3.toFixed(2)}` : "—"}
                      {tco3 != null && renderApproxCny(tco3, "USD", "")}
                    </td>
                    {renderActions(o)}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={colCount} style={{ padding: "32px", textAlign: "center", color: "var(--ink-muted)" }}>
                  {t.table.empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
