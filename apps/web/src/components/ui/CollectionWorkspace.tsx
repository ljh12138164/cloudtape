import { useEffect, useState } from "react";
import { ArrowRight, Check, Copy, Plus } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { localizePath, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, summarizeSpecs, type OfferDTO } from "@/lib/api";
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
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeletonRows rows={6} cols={5} hideCols={[2]} />
            ) : items.length > 0 ? (
              items.map((o) => {
                const inCompare = compareIds.has(o.id);
                const disabled = !inCompare && compareIds.size >= MAX_COMPARE_ITEMS;
                return (
                  <tr key={o.id}>
                    <td>
                      <span className="plan-title">{o.title}</span>
                      <span className="plan-sub">{o.provider_name}</span>
                    </td>
                    <td className="mono" style={{ fontSize: "12px" }}>{summarizeSpecs(o)}</td>
                    <td className="mono col-hide-sm" style={{ fontSize: "12px" }}>
                      {o.datacenter || t.regions[o.region] || o.region.toUpperCase()}
                    </td>
                    <td>
                      <span className="price-main">
                        {formatCurrency(o.price_amount, o.currency)}
                        {formatCycle(o.price_basis, o.billing_cycle)}
                      </span>
                      {o.billing_cycle !== "monthly" && o.normalized_monthly_usd != null && o.category === "vps" && (
                        <span className="price-sub">≈ ${o.normalized_monthly_usd.toFixed(2)}/mo</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                        <button
                          type="button"
                          disabled={disabled}
                          className={inCompare ? "compare-mini-btn active" : "compare-mini-btn"}
                          onClick={() => toggleCompareOffer(o)}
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
