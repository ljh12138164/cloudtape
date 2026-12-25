import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Search } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import type { SupportedLocale } from "@/i18n/locales";
import { formatCurrency, type OfferDTO } from "@/lib/api";
import { formatDatacenter } from "@/lib/specLabels";
import { ProviderMark } from "./ProviderMark";
import { TableSkeletonRows } from "./SkeletonRows";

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
  const [q, setQ] = useState("");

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

  const needle = q.trim().toLowerCase();
  const filtered = items.filter((o) => {
    const s = o.specs || {};
    if (nvmeOnly && !s.has_nvme) return false;
    if (eccOnly && !s.ecc) return false;
    if (needle && !(o.title + " " + o.datacenter + " " + (s.disk_summary || "")).toLowerCase().includes(needle)) {
      return false;
    }
    return true;
  });

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{t.pages.auctionsTitle}</h1>
          <p className="page-desc">{t.pages.auctionsDesc}</p>
        </div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className={nvmeOnly ? "chip-btn active" : "chip-btn"}
            aria-pressed={nvmeOnly}
            onClick={() => setNvmeOnly((v) => !v)}
          >
            {nvmeOnly && <Check size={12} aria-hidden="true" />}
            <span>NVMe</span>
          </button>
          <button
            type="button"
            className={eccOnly ? "chip-btn active" : "chip-btn"}
            aria-pressed={eccOnly}
            onClick={() => setEccOnly((v) => !v)}
          >
            {eccOnly && <Check size={12} aria-hidden="true" />}
            <span>ECC</span>
          </button>
          <div className="ct-input-wrap" style={{ width: "200px" }}>
            <Search size={13.5} className="ct-input-icon" aria-hidden="true" />
            <input
              className="text-input"
              style={{ height: "30px", fontSize: "12.5px" }}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t.pages.auctionsPlaceholder}
            />
          </div>
          <span className="tag-badge tag-blue mono">
            {loading ? <span className="sk sk-pill" style={{ width: "52px", height: "13px" }} /> : `${filtered.length} ${t.table.liveUnit}`}
          </span>
        </div>
      </div>

      <div className="panel-box">
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th>{t.table.planProvider}</th>
                <th>{t.table.specs}</th>
                <th className="col-hide-sm">{t.table.dc}</th>
                <th>{t.pages.nextDrop}</th>
                <th className="col-num">{t.table.price}</th>
                <th className="col-num"></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeletonRows rows={8} cols={6} hideCols={[2]} />
              ) : filtered.length > 0 ? (
                filtered.map((o) => {
                  const s = o.specs || {};
                  const secs = Number(s.reduce_next_s || 0);
                  const mins = Math.max(1, Math.round(secs / 60));
                  const pct = s.fixed_price
                    ? 0
                    : Math.max(8, Math.min(100, Math.round((1 - Math.min(secs, 43200) / 43200) * 100)));
                  return (
                    <tr key={o.id}>
                      <td>
                        <div className="plan-cell">
                          <ProviderMark slug={o.provider_slug || "hetzner_auction"} name={o.provider_name || "Hetzner"} size="md" />
                          <div className="plan-cell-body">
                            <span className="plan-title">{o.title}</span>
                            <span className="plan-sub mono">
                              {s.has_nvme ? "NVMe" : "HDD/SATA"} · {s.ecc ? "ECC" : "Non-ECC"}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: "12px" }}>
                        {s.ram_gb} GB RAM · {s.disk_summary}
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
                  <td colSpan={6} style={{ padding: "32px", textAlign: "center", color: "var(--ink-muted)" }}>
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
