import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy, Plus } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import { localizePath, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, summarizeSpecs, type OfferDTO } from "@/lib/api";
import { formatDatacenter } from "@/lib/specLabels";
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

  const planBase = localizePath("/plan", locale);
  const mStr = MARKET_STRINGS[locale];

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

  return (
    <div className="panel-box">
      <div className="showcase-head">
        <span className="mono" style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink-muted)" }}>
          {loading ? <span className="sk sk-pill" style={{ width: "86px", height: "14px" }} /> : `${items.length} ${t.collections.liveCount}`}
        </span>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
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
            <tr>
              <th>{t.table.planProvider}</th>
              <th>{t.table.specs}</th>
              <th className="col-hide-sm">{t.table.region}</th>
              <th>{t.table.price}</th>
              <th className="col-num"></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeletonRows rows={6} cols={5} hideCols={[2]} />
            ) : items.length > 0 ? (
              items.map((o) => {
                const inCompare = compareIds.has(o.id);
                const disabled = !inCompare && compareIds.size >= MAX_COMPARE_ITEMS;
                const s = o.specs || {};
                const isIpv6Only = Boolean(s.ipv6_only) || (o.tags || []).includes("ipv6-only") || o.offer_key.toLowerCase().includes("-v6:");
                const isB2B = o.provider_slug === "esimaccess" || (o.tags || []).includes("b2b-wholesale");
                const isB2C = o.category === "esim" && !isB2B;
                const isRunpodOverlap = o.provider_slug === "shadeform" && (String(s.cloud || "").toLowerCase() === "runpod" || s.direct_source === "runpod");
                const skuDcs = Array.isArray(s.sku_dcs) ? (s.sku_dcs as string[]) : [];
                const extraDcs = skuDcs.length > 1 ? skuDcs.length - 1 : 0;
                const firstYr = o.setup_fee > 0 && o.billing_cycle === "monthly" ? o.price_amount + o.setup_fee / 12 : null;
                const cycleTag = o.category === "vps" ? mStr.cycleLock[o.billing_cycle] || "" : "";
                return (
                  <tr key={o.id}>
                    <td>
                      <div className="plan-cell">
                        <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                        <div className="plan-cell-body">
                          <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                            <span>{o.title}</span>
                            {isIpv6Only && <span className="tag-badge tag-warn">{mStr.ipv6Badge}</span>}
                            {cycleTag && <span className="tag-badge tag-amber">{cycleTag}</span>}
                            {isB2B && <span className="tag-badge tag-amber">{mStr.b2bBadge}</span>}
                            {isB2C && <span className="tag-badge tag-restock">{mStr.b2cBadge}</span>}
                            {isRunpodOverlap && <span className="tag-badge">{mStr.runpodOverlap}</span>}
                          </span>
                          <span className="plan-sub">
                            {o.provider_name}
                            {o.provider_slug === "cloudflare_registrar" ? ` · ${mStr.cfDnsHint}` : ""}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="mono" style={{ fontSize: "12px" }}>{summarizeSpecs(o)}</td>
                    <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                      <span>{formatDatacenter(o.datacenter, t.regions[o.region] || o.region.toUpperCase(), locale)}</span>
                      {extraDcs > 0 && (
                        <span className="tag-badge tag-blue" style={{ marginLeft: "6px" }} title={skuDcs.join(", ")}>
                          +{extraDcs} {mStr.moreDcs}
                        </span>
                      )}
                    </td>
                    <td className="col-num">
                      <span className="price-main">
                        {formatCurrency(o.price_amount, o.currency)}
                        {formatCycle(o.price_basis, o.billing_cycle, locale)}
                      </span>
                      {firstYr != null && (
                        <span className="price-sub">
                          + {formatCurrency(o.setup_fee, o.currency)} ({mStr.setupFirstYrShort} {formatCurrency(firstYr, o.currency)})
                        </span>
                      )}
                      {o.billing_cycle !== "monthly" && o.normalized_monthly_usd != null && o.category === "vps" && (
                        <span className="price-sub">≈ ${o.normalized_monthly_usd.toFixed(2)}{mStr.perMo}</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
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
                          href={o.is_ephemeral ? o.source_url : `${planBase}?id=${o.id}`}
                          target={o.is_ephemeral ? "_blank" : undefined}
                          rel={o.is_ephemeral ? "noopener" : undefined}
                        >
                          {t.table.inspect} →
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={5} style={{ padding: "32px", textAlign: "center", color: "var(--ink-muted)" }}>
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
