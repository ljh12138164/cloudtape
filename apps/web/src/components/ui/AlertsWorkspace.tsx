import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, ChevronDown, Copy, ExternalLink, Rss } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import { CANONICAL_REGIONS, DEFAULT_LOCALE, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency } from "@/lib/api";
import { formatUpdatedAt, latestIso } from "@/lib/specLabels";
import { ProviderMark } from "./ProviderMark";
import { TableSkeletonRows } from "./SkeletonRows";
import { UiSelect } from "./UiSelect";

export interface AlertEventDTO {
  id: number;
  event_type: string;
  offer_title: string;
  provider_slug?: string;
  provider_name: string;
  category: string;
  region: string;
  currency: string;
  old_price?: number | null;
  new_price: number;
  source_url: string;
  recorded_at: string;
}

interface AlertsWorkspaceProps {
  locale: SupportedLocale;
  t: Dictionary;
  initialEvents: AlertEventDTO[];
}

export function AlertsWorkspace({ locale, t, initialEvents }: AlertsWorkspaceProps) {
  const [format, setFormat] = useState<"rss" | "atom">("rss");
  const [eventFilter, setEventFilter] = useState<string>("all");
  const [category, setCategory] = useState<string>("all");
  const [region, setRegion] = useState<string>("all");
  const [maxUsd, setMaxUsd] = useState<string>("");
  const [includeAuctions, setIncludeAuctions] = useState<boolean>(false);
  const [events, setEvents] = useState<AlertEventDTO[]>(initialEvents);
  const [loading, setLoading] = useState<boolean>(initialEvents.length === 0);
  const [origin, setOrigin] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);
  const [updatedLabel, setUpdatedLabel] = useState<string>("");
  const mStr = MARKET_STRINGS[locale];

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    setUpdatedLabel(formatUpdatedAt(latestIso(events.map((e) => e.recorded_at)), locale));
  }, [events, locale]);

  useEffect(() => {
    const p = new URLSearchParams();
    p.set("limit", "100");
    if (category !== "all") p.set("category", category);
    if (region !== "all") p.set("region", region);
    if (maxUsd.trim()) p.set("max_usd", maxUsd.trim());
    if (includeAuctions) p.set("include_auctions", "1");
    const ctrl = new AbortController();
    setLoading(true);
    fetch(`/api/v1/alerts?${p.toString()}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: AlertEventDTO[] } | null) => {
        if (!ctrl.signal.aborted && d && Array.isArray(d.items)) setEvents(d.items);
      })
      .catch(() => {})
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [category, region, maxUsd, includeAuctions]);

  const filteredEvents = useMemo(() => {
    if (eventFilter === "all") return events;
    return events.filter((ev) => {
      if (eventFilter === "price_up") return ev.event_type === "price_up" || ev.event_type === "price_rise";
      if (eventFilter === "out_of_stock") return ev.event_type === "out_of_stock" || ev.event_type === "removed";
      return ev.event_type === eventFilter;
    });
  }, [events, eventFilter]);

  const buildFeedPath = () => {
    const base = format === "rss" ? "/rss.xml" : "/atom.xml";
    const p = new URLSearchParams();
    if (locale !== DEFAULT_LOCALE) p.set("lang", locale);
    if (category !== "all") p.set("category", category);
    if (region !== "all") p.set("region", region);
    if (maxUsd.trim()) p.set("max_usd", maxUsd.trim());
    if (includeAuctions) p.set("include_auctions", "1");
    const qs = p.toString();
    return qs ? `${base}?${qs}` : base;
  };

  const feedPath = buildFeedPath();
  const fullUrl = origin ? `${origin}${feedPath}` : feedPath;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      window.open(fullUrl, "_blank");
    }
  };

  const eventLabel = (kind: string) => {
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

  const eventTabs = [
    { key: "all", label: t.filters.all },
    { key: "price_drop", label: t.events.price_drop },
    { key: "restock", label: t.events.restock },
    { key: "new", label: t.events.new },
    { key: "out_of_stock", label: t.events.out_of_stock },
  ];

  const catTabs = [
    { key: "all", label: t.filters.all },
    { key: "vps", label: t.cats.vps },
    { key: "ai", label: t.cats.ai },
    { key: "esim", label: t.cats.esim },
    { key: "cloud", label: t.cats.cloud },
  ];

  return (
    <>
      <section className="sticky-filter-bar" aria-label="Alert filters">
        <div className="alerts-toolbar-row">
          <div className="chip-grid" role="tablist" aria-label={t.table.event}>
            {eventTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={eventFilter === tab.key}
                className={eventFilter === tab.key ? "chip-btn active" : "chip-btn"}
                onClick={() => setEventFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            {updatedLabel && (
              <span className="update-stamp">
                <span className="update-dot" aria-hidden="true" />
                <span>{updatedLabel}</span>
              </span>
            )}
            <span className="tag-badge tag-blue mono">
              {loading ? <span className="sk sk-pill" style={{ width: "48px", height: "13px" }} /> : `${filteredEvents.length} ${t.table.eventsUnit}`}
            </span>
          </div>
        </div>

        <div className="alerts-toolbar-row">
          <div className="chip-grid" role="tablist" aria-label={t.filters.type}>
            {catTabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={category === tab.key}
                className={category === tab.key ? "chip-btn active" : "chip-btn"}
                onClick={() => setCategory(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className={includeAuctions ? "chip-btn active" : "chip-btn"}
              aria-pressed={includeAuctions}
              onClick={() => setIncludeAuctions((v) => !v)}
            >
              {mStr.includeAuctions}
            </button>
            <div style={{ width: "145px" }}>
              <UiSelect
                id="ab-reg"
                ariaLabel={t.filters.region}
                value={region}
                onValueChange={setRegion}
                options={[
                  { value: "all", label: `${t.filters.region}: ${t.filters.all}` },
                  ...CANONICAL_REGIONS.map((r) => ({ value: r, label: t.regions[r] || r.toUpperCase() })),
                ]}
              />
            </div>
            <input
              id="ab-max"
              className="text-input mono"
              style={{ width: "148px", height: "32px", fontSize: "12px" }}
              type="number"
              min="0"
              value={maxUsd}
              onChange={(e) => setMaxUsd(e.target.value)}
              placeholder={t.filters.maxPrice}
            />
          </div>
        </div>
      </section>

      <section className="panel-box">
        <div className="table-wrap">
          <table className={`spec-table${loading && filteredEvents.length > 0 ? " table-refreshing" : ""}`}>
            <thead>
              <tr>
                <th>{t.table.event}</th>
                <th>{t.table.planProvider}</th>
                <th className="col-hide-sm">{t.table.region}</th>
                <th className="col-num">{t.table.price}</th>
                <th className="col-num">{t.table.timeUtc}</th>
              </tr>
            </thead>
            <tbody>
              {loading && filteredEvents.length === 0 ? (
                <TableSkeletonRows rows={7} cols={5} hideCols={[2]} />
              ) : filteredEvents.length > 0 ? (
                filteredEvents.map((ev) => {
                  const badgeCls =
                    ev.event_type === "price_drop"
                      ? "tag-drop"
                      : ev.event_type === "restock" || ev.event_type === "new"
                      ? "tag-restock"
                      : "";
                  const hasDelta = ev.old_price != null && ev.old_price > 0 && ev.old_price !== ev.new_price;
                  const pctDiff = hasDelta ? Math.round(((ev.new_price - ev.old_price!) / ev.old_price!) * 100) : null;
                  const price = hasDelta
                    ? `${formatCurrency(ev.old_price!, ev.currency)} → ${formatCurrency(ev.new_price, ev.currency)}`
                    : formatCurrency(ev.new_price, ev.currency);
                  return (
                    <tr key={ev.id}>
                      <td>
                        <span className={`tag-badge ${badgeCls}`}>{eventLabel(ev.event_type)}</span>
                      </td>
                      <td>
                        <div className="plan-cell">
                          <ProviderMark slug={ev.provider_slug} name={ev.provider_name} size="sm" />
                          <div className="plan-cell-body">
                            <a
                              className="plan-title"
                              style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                              href={ev.source_url}
                              target="_blank"
                              rel="noopener"
                            >
                              <span>{ev.offer_title}</span>
                              <ArrowUpRight size={12} style={{ color: "var(--accent)", flexShrink: 0 }} aria-hidden="true" />
                            </a>
                            <span className="plan-sub">
                              {ev.provider_name} · {t.cats[ev.category as keyof Dictionary["cats"]] || ev.category}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="mono col-hide-sm">
                        {t.regions[ev.region] || String(ev.region || "").toUpperCase()}
                      </td>
                      <td className="mono col-num" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                        <span>{price}</span>
                        {pctDiff !== null && pctDiff !== 0 && (
                          <span
                            className={`tag-badge ${pctDiff < 0 ? "tag-drop" : ""}`}
                            style={{ marginLeft: "6px" }}
                          >
                            {pctDiff > 0 ? `+${pctDiff}%` : `${pctDiff}%`}
                          </span>
                        )}
                      </td>
                      <td className="mono col-num" style={{ fontSize: "12px", color: "var(--ink-muted)", whiteSpace: "nowrap" }}>
                        {String(ev.recorded_at || "").replace("T", " ").slice(0, 16)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} style={{ padding: "36px", textAlign: "center", color: "var(--ink-muted)" }}>
                    {t.drawer.noHistory}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <details className="rss-details">
        <summary>
          <Rss size={13.5} aria-hidden="true" />
          <span>{t.pages.feedBuilderTitle}</span>
          <ChevronDown size={13.5} style={{ marginLeft: "auto" }} aria-hidden="true" />
        </summary>
        <div className="rss-details-body">
          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ width: "180px" }}>
              <UiSelect
                id="ab-fmt"
                ariaLabel={t.filters.feedFormat}
                value={format}
                onValueChange={(v) => setFormat(v as "rss" | "atom")}
                options={[
                  { value: "rss", label: "RSS 2.0 (/rss.xml)" },
                  { value: "atom", label: "Atom 1.0 (/atom.xml)" },
                ]}
              />
            </div>
            <div
              className="mono"
              style={{
                flex: "1 1 260px",
                padding: "7px 10px",
                background: "var(--bg-canvas)",
                border: "1px solid var(--border-hair)",
                fontSize: "12px",
                wordBreak: "break-all",
              }}
            >
              {fullUrl}
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button type="button" className="btn-ghost btn-compact" onClick={handleCopy}>
                {copied ? <Check size={12.5} aria-hidden="true" /> : <Copy size={12.5} aria-hidden="true" />}
                <span>{copied ? t.filters.copied : format === "rss" ? t.filters.copyRss : t.filters.copyAtom}</span>
              </button>
              <a className="btn-ghost btn-compact" href={feedPath} target="_blank" rel="noopener" title={t.filters.openFeed}>
                <ExternalLink size={12.5} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </details>
    </>
  );
}
