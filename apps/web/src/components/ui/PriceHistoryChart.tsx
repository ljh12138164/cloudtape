import { useState } from "react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import type { SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, type OfferDTO } from "@/lib/api";
import { formatCNY, formatDatacenter, toApproxCNY } from "@/lib/specLabels";

export interface OfferHistoryItem {
  id: number;
  event_type: string;
  currency?: string;
  old_price?: number | null;
  new_price: number;
  old_stock?: string;
  new_stock?: string;
  recorded_at: string;
}

function fmtLocalShort(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PriceHistoryChart({
  offer,
  history,
  locale,
  t,
  maxLogRows = 8,
}: {
  offer: OfferDTO;
  history: OfferHistoryItem[];
  locale: SupportedLocale;
  t: Dictionary;
  maxLogRows?: number;
}) {
  const mStr = MARKET_STRINGS[locale];
  const ordered = (history || []).slice().reverse();
  const points = ordered.map((h) => ({
    price: Number(h.new_price),
    ts: h.recorded_at,
    kind: h.event_type,
  }));
  if (!points.length) {
    points.push({ price: Number(offer.price_amount), ts: offer.last_seen_at, kind: "current" });
  }
  const plotPts = points.length === 1 ? [points[0]!, points[0]!] : points;
  const values = plotPts.map((p) => p.price);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 380;
  const h = 90;
  const pad = 12;

  const xy = plotPts.map((p, i) => ({
    ...p,
    x: Number((pad + (i / (plotPts.length - 1)) * (w - pad * 2)).toFixed(1)),
    y: Number((h - pad - ((p.price - min) / span) * (h - pad * 2)).toFixed(1)),
  }));
  const coords = xy.map((p) => `${p.x},${p.y}`).join(" ");

  const evLabel = (kind: string) => {
    const map: Record<string, string> = {
      price_drop: t.events.price_drop,
      price_up: t.events.price_up,
      price_rise: t.events.price_up,
      restock: t.events.restock,
      new: t.events.new,
      out_of_stock: t.events.out_of_stock,
      removed: t.events.out_of_stock,
    };
    return map[kind] || kind.toUpperCase();
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "var(--ink-muted)", marginBottom: "4px" }} className="mono">
        <span>
          {formatCurrency(min, offer.currency)} ~ {formatCurrency(max, offer.currency)}
        </span>
        <span>
          {points.length > 1
            ? `${fmtLocalShort(points[0]!.ts)} → ${fmtLocalShort(points[points.length - 1]!.ts)}`
            : fmtLocalShort(offer.last_seen_at)}
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="90" role="img" aria-label={t.drawer.historyTitle}>
        <line x1={pad} y1={pad} x2={w - pad} y2={pad} stroke="var(--border-hair)" strokeDasharray="3 3" />
        <line x1={pad} y1={h / 2} x2={w - pad} y2={h / 2} stroke="var(--border-hair)" strokeDasharray="3 3" />
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="var(--border-hair)" strokeDasharray="3 3" />
        <polyline fill="none" stroke="var(--accent)" strokeWidth="2" points={coords} />
        {xy.slice(points.length === 1 ? 1 : 0).map((pt, idx) => (
          <circle
            key={idx}
            cx={pt.x}
            cy={pt.y}
            r={idx === xy.length - 1 || points.length === 1 ? 3.5 : 2.5}
            fill={pt.kind === "price_drop" ? "var(--stock-drop)" : pt.kind === "restock" ? "var(--stock-in)" : "var(--accent)"}
          >
            <title>{`${fmtLocalShort(pt.ts)} · ${formatCurrency(pt.price, offer.currency)}`}</title>
          </circle>
        ))}
      </svg>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11.5px", color: "var(--ink-muted)", marginTop: "6px", gap: "8px" }}>
        <span>{history.length ? `${history.length} ${t.table.eventsUnit}` : t.drawer.noHistory}</span>
        <strong className="mono" style={{ color: "var(--ink)", whiteSpace: "nowrap" }}>
          {formatCurrency(offer.price_amount, offer.currency, offer.price_basis === "hour")}
          {formatCycle(offer.price_basis, offer.billing_cycle, locale)}
        </strong>
      </div>

      {history.length > 0 && (
        <div className="history-log" aria-label={mStr.historyEvents}>
          {history.slice(0, maxLogRows).map((ev) => {
            const cls = ev.event_type === "price_drop" ? "tag-drop" : ev.event_type === "restock" || ev.event_type === "new" ? "tag-restock" : "";
            const hasDelta = ev.old_price != null && ev.old_price > 0 && ev.old_price !== ev.new_price;
            const cur = ev.currency || offer.currency;
            return (
              <div className="history-log-row" key={ev.id}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                  <span className={`tag-badge ${cls}`}>{evLabel(ev.event_type)}</span>
                  <span className="mono" style={{ color: "var(--ink-muted)" }} title={ev.recorded_at}>
                    {fmtLocalShort(ev.recorded_at)}
                  </span>
                </span>
                <span className="mono" style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                  {hasDelta
                    ? `${formatCurrency(ev.old_price!, cur)} → ${formatCurrency(ev.new_price, cur)}`
                    : formatCurrency(ev.new_price, cur)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SetupTcoStrip({
  offer,
  locale,
  showCny,
  fxRates,
}: {
  offer: OfferDTO;
  locale: SupportedLocale;
  showCny: boolean;
  fxRates: Record<string, number>;
}) {
  const [months, setMonths] = useState<number>(12);
  const reg = typeof offer.specs?.registration === "number" ? offer.specs.registration : null;
  const ren = typeof offer.specs?.renewal === "number" ? offer.specs.renewal : null;
  if (reg != null && ren != null && reg > 0 && ren > 0) {
    const tco3 = typeof offer.specs?.tco_3yr === "number" ? offer.specs.tco_3yr : reg + ren * 2;
    const markupPct = Math.round(((ren - reg) / reg) * 100);
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", padding: "8px 10px", background: "var(--bg-canvas)", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}>
        <span style={{ fontSize: "11.5px", color: "var(--ink-muted)" }}>
          {locale === "zh" ? "1年 / 3年持有成本 (TCO)" : "1-Yr / 3-Yr TCO"}
        </span>
        <div className="mono" style={{ fontSize: "12px", fontWeight: 700, display: "inline-flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <span>1Y: {formatCurrency(reg, offer.currency)}</span>
          <span>3Y: {formatCurrency(tco3, offer.currency)}</span>
          {markupPct > 10 && (
            <span className="tag-badge tag-amber" style={{ fontSize: "10.5px", padding: "1px 6px" }}>
              {locale === "zh" ? `续费 +${markupPct}%` : `Renew +${markupPct}%`}
            </span>
          )}
        </div>
      </div>
    );
  }
  if (!(offer.setup_fee > 0 && offer.billing_cycle === "monthly")) return null;
  const mStr = MARKET_STRINGS[locale];
  const monthlyAvg = offer.price_amount + offer.setup_fee / months;
  const cny = showCny ? toApproxCNY(monthlyAvg, offer.currency, fxRates) : null;

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", padding: "8px 10px", background: "var(--bg-canvas)", border: "1px solid var(--border)", borderRadius: "var(--radius)" }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: "4px", flexWrap: "wrap" }}>
        <span style={{ fontSize: "11.5px", color: "var(--ink-muted)", marginRight: "4px" }}>{mStr.tcoMonths}:</span>
        {[3, 6, 12, 24].map((n) => (
          <button
            key={n}
            type="button"
            className={months === n ? "chip-btn active" : "chip-btn"}
            aria-pressed={months === n}
            style={{ height: "23px", padding: "0 7px", fontSize: "11px" }}
            onClick={() => setMonths(n)}
          >
            {n}{mStr.tcoMonthsUnit}
          </button>
        ))}
      </div>
      <div className="mono" style={{ fontSize: "12.5px", fontWeight: 700, whiteSpace: "nowrap" }}>
        {formatCurrency(monthlyAvg, offer.currency)}{mStr.perMo}
        {cny != null && <span style={{ color: "var(--ink-muted)", fontWeight: 500, marginLeft: "6px" }}>≈ {formatCNY(cny)}{mStr.perMo}</span>}
      </div>
    </div>
  );
}

export function OfferVariantsList({
  variants,
  currentId,
  locale,
  t,
  planBase,
  onSelectVariant,
}: {
  variants: OfferDTO[];
  currentId: number;
  locale: SupportedLocale;
  t: Dictionary;
  planBase: string;
  onSelectVariant?: (o: OfferDTO) => void;
}) {
  if (!variants || variants.length <= 1) return null;
  const mStr = MARKET_STRINGS[locale];
  const stockLbl = (st: string) =>
    st === "in_stock" ? t.table.inStock : st === "low_stock" ? t.table.lowStock : st === "out_of_stock" ? t.table.outOfStock : t.table.unknown;
  const stockCls = (st: string) => (st === "in_stock" ? "stock-in" : st === "low_stock" ? "stock-low" : "stock-out");

  return (
    <div>
      <div className="filter-label" style={{ marginBottom: "8px" }}>
        {mStr.allVariants} ({variants.length})
      </div>
      <div className="variant-list">
        {variants.map((v) => {
          const isCur = v.id === currentId;
          const dcLabel = formatDatacenter(v.datacenter, t.regions[v.region] || v.region.toUpperCase(), locale);
          const priceStr = `${formatCurrency(v.price_amount, v.currency, v.price_basis === "hour")}${formatCycle(v.price_basis, v.billing_cycle, locale)}`;
          const inner = (
            <>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "7px", minWidth: 0 }}>
                <span className={`stock-pill ${stockCls(v.stock_status)}`}>
                  <span className="stock-dot" />
                  <span>{stockLbl(v.stock_status)}</span>
                </span>
                <span className="mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={dcLabel}>
                  {dcLabel}
                </span>
              </span>
              <span className="mono" style={{ fontWeight: 700, whiteSpace: "nowrap", flexShrink: 0 }}>{priceStr}</span>
            </>
          );
          if (onSelectVariant) {
            return (
              <button
                key={v.id}
                type="button"
                className={`variant-row${isCur ? " current" : ""}`}
                style={{ width: "100%", border: "none", borderBottom: "1px solid var(--border-hair)", cursor: "pointer", textAlign: "left" }}
                onClick={() => onSelectVariant(v)}
              >
                {inner}
              </button>
            );
          }
          return (
            <a key={v.id} className={`variant-row${isCur ? " current" : ""}`} href={`${planBase}?id=${v.id}`}>
              {inner}
            </a>
          );
        })}
      </div>
    </div>
  );
}
