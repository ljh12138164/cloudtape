import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  offer_id?: number;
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
  buy_url?: string;
  is_affiliate?: boolean;
  recorded_at: string;
}

interface ProviderBrief {
  slug: string;
  name: string;
  category: string;
}

interface AlertsWorkspaceProps {
  locale: SupportedLocale;
  t: Dictionary;
  planBase: string;
  providers: ProviderBrief[];
  initialEvents: AlertEventDTO[];
}

function fmtLocalTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).replace("T", " ").slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AlertsWorkspace({ locale, t, planBase, providers, initialEvents }: AlertsWorkspaceProps) {
  const [format, setFormat] = useState<"rss" | "atom">("rss");
  const [eventFilter, setEventFilter] = useState<string>("all");
  const [category, setCategory] = useState<string>("all");
  const [provider, setProvider] = useState<string>("all");
  const [region, setRegion] = useState<string>("all");
  const [maxUsd, setMaxUsd] = useState<string>("");
  const [includeAuctions, setIncludeAuctions] = useState<boolean>(false);
  const [events, setEvents] = useState<AlertEventDTO[]>(initialEvents);
  const [loading, setLoading] = useState<boolean>(initialEvents.length === 0);
  const [hasMore, setHasMore] = useState<boolean>(initialEvents.length >= 60);
  const [offset, setOffset] = useState<number>(0);
  const [origin, setOrigin] = useState<string>("");
  const [mounted, setMounted] = useState<boolean>(false);
  const [urlReady, setUrlReady] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [updatedLabel, setUpdatedLabel] = useState<string>("");
  const mStr = MARKET_STRINGS[locale];
  const reqSeqRef = useRef(0);
  const pageSize = 60;

  useEffect(() => {
    setOrigin(window.location.origin);
    setMounted(true);
    const p = new URLSearchParams(window.location.search);
    if (p.get("event_type")) setEventFilter(p.get("event_type")!);
    if (p.get("category")) setCategory(p.get("category")!);
    if (p.get("provider")) setProvider(p.get("provider")!);
    if (p.get("region")) setRegion(p.get("region")!);
    if (p.get("max_usd")) setMaxUsd(p.get("max_usd")!);
    if (p.get("include_auctions") === "1") setIncludeAuctions(true);
    setUrlReady(true);
  }, []);

  useEffect(() => {
    if (!urlReady) return;
    const p = new URLSearchParams();
    if (eventFilter !== "all") p.set("event_type", eventFilter);
    if (category !== "all") p.set("category", category);
    if (provider !== "all") p.set("provider", provider);
    if (region !== "all") p.set("region", region);
    if (maxUsd.trim()) p.set("max_usd", maxUsd.trim());
    if (includeAuctions) p.set("include_auctions", "1");
    const qs = p.toString();
    const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    if (next !== window.location.pathname + window.location.search) {
      window.history.replaceState({}, "", next);
    }
  }, [urlReady, eventFilter, category, provider, region, maxUsd, includeAuctions]);

  useEffect(() => {
    setUpdatedLabel(formatUpdatedAt(latestIso(events.map((e) => e.recorded_at)), locale));
  }, [events, locale]);

  const loadAlerts = useCallback(
    async (nextOffset: number, append: boolean) => {
      const seq = ++reqSeqRef.current;
      const p = new URLSearchParams();
      p.set("limit", String(pageSize));
      p.set("offset", String(nextOffset));
      if (category !== "all") p.set("category", category);
      if (provider !== "all") p.set("provider", provider);
      if (region !== "all") p.set("region", region);
      if (eventFilter !== "all") p.set("event_type", eventFilter);
      if (maxUsd.trim()) p.set("max_usd", maxUsd.trim());
      if (includeAuctions || provider === "hetzner_auction") p.set("include_auctions", "1");
      setLoading(true);
      try {
        const r = await fetch(`/api/v1/alerts?${p.toString()}`);
        if (!r.ok || seq !== reqSeqRef.current) return;
        const d = (await r.json()) as { items?: AlertEventDTO[] };
        if (seq !== reqSeqRef.current) return;
        const list = Array.isArray(d.items) ? d.items : [];
        setEvents((prev) => (append ? [...prev, ...list] : list));
        setOffset(nextOffset);
        setHasMore(list.length >= pageSize);
      } catch {
      } finally {
        if (seq === reqSeqRef.current) setLoading(false);
      }
    },
    [category, provider, region, eventFilter, maxUsd, includeAuctions],
  );

  useEffect(() => {
    if (!urlReady) return;
    void loadAlerts(0, false);
  }, [urlReady, loadAlerts]);

  const visibleProviders = useMemo(() => {
    if (category === "all") return providers;
    return providers.filter((p) => p.category === category);
  }, [providers, category]);

  const buildFeedPath = () => {
    const base = format === "rss" ? "/rss.xml" : "/atom.xml";
    const p = new URLSearchParams();
    if (locale !== DEFAULT_LOCALE) p.set("lang", locale);
    if (category !== "all") p.set("category", category);
    if (provider !== "all") p.set("provider", provider);
    if (region !== "all") p.set("region", region);
    if (eventFilter !== "all") p.set("event_type", eventFilter);
    if (maxUsd.trim()) p.set("max_usd", maxUsd.trim());
    if (includeAuctions || provider === "hetzner_auction") p.set("include_auctions", "1");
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
    { key: "price_up", label: t.events.price_up },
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
      <section className="sticky-filter-bar" aria-label={t.pages.alertsTitle}>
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
            <span className="update-stamp" style={{ visibility: updatedLabel ? "visible" : "hidden" }}>
              <span className="update-dot" aria-hidden="true" />
              <span>{updatedLabel || "—"}</span>
            </span>
            <span className="tag-badge tag-blue mono">
              {loading && !events.length ? <span className="sk sk-pill" style={{ width: "48px", height: "13px" }} /> : `${events.length} ${t.table.eventsUnit}`}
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
                onClick={() => {
                  setCategory(tab.key);
                  setProvider("all");
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ minWidth: "132px" }}>
              <UiSelect
                id="ab-prov"
                ariaLabel={t.filters.providers}
                value={provider}
                onValueChange={setProvider}
                options={[
                  { value: "all", label: `${t.filters.providers}: ${t.filters.all}` },
                  ...visibleProviders.map((p) => ({ value: p.slug, label: p.name })),
                ]}
              />
            </div>
            <div style={{ minWidth: "126px" }}>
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
              style={{ width: "136px", height: "32px", fontSize: "12px" }}
              type="number"
              min="0"
              value={maxUsd}
              onChange={(e) => setMaxUsd(e.target.value)}
              placeholder={t.filters.maxPrice}
            />
            <button
              type="button"
              className={includeAuctions ? "chip-btn active" : "chip-btn"}
              aria-pressed={includeAuctions}
              onClick={() => setIncludeAuctions((v) => !v)}
            >
              {mStr.includeAuctions}
            </button>
          </div>
        </div>
      </section>

      <section className="panel-box">
        <div className="table-wrap">
          <table className={`spec-table table-stable-rows${loading && events.length > 0 ? " table-refreshing" : ""}`}>
            <thead>
              <tr>
                <th>{t.table.event}</th>
                <th>{t.table.planProvider}</th>
                <th className="col-hide-sm">{t.table.region}</th>
                <th className="col-num">{t.table.price}</th>
                <th className="col-num">{t.table.timeUtc.replace(/\s*\(UTC\)/i, "")}</th>
              </tr>
            </thead>
            <tbody>
              {loading && events.length === 0 ? (
                <TableSkeletonRows rows={7} cols={5} hideCols={[2]} />
              ) : events.length > 0 ? (
                events.map((ev, idx) => {
                  const badgeCls =
                    ev.event_type === "price_drop"
                      ? "tag-drop"
                      : ev.event_type === "restock" || ev.event_type === "new"
                      ? "tag-restock"
                      : ev.event_type === "price_rise" || ev.event_type === "price_up"
                      ? "tag-amber"
                      : "";
                  const hasDelta = ev.old_price != null && ev.old_price > 0 && ev.old_price !== ev.new_price;
                  const pctDiff = hasDelta ? Math.round(((ev.new_price - ev.old_price!) / ev.old_price!) * 100) : null;
                  const price = hasDelta
                    ? `${formatCurrency(ev.old_price!, ev.currency)} → ${formatCurrency(ev.new_price, ev.currency)}`
                    : formatCurrency(ev.new_price, ev.currency);
                  const hasDetail = Boolean(ev.offer_id && ev.provider_slug !== "hetzner_auction");
                  return (
                    <tr key={idx}>
                      <td>
                        <span className={`tag-badge ${badgeCls}`}>{eventLabel(ev.event_type)}</span>
                      </td>
                      <td>
                        <div className="plan-cell">
                          <ProviderMark slug={ev.provider_slug} name={ev.provider_name} size="sm" />
                          <div className="plan-cell-body">
                            <span className="plan-title" style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "nowrap", maxWidth: "100%" }}>
                              {hasDetail ? (
                                <a href={`${planBase}?id=${ev.offer_id}`} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ev.offer_title}</a>
                              ) : (
                                <a
                                  href={ev.buy_url || ev.source_url}
                                  target="_blank"
                                  rel={ev.is_affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
                                  data-outbound-buy="1"
                                  data-outbound-affiliate={ev.is_affiliate ? "1" : "0"}
                                  data-outbound-title={ev.offer_title}
                                  data-outbound-provider={ev.provider_name}
                                  data-outbound-price={formatCurrency(ev.new_price, ev.currency)}
                                  style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                                >
                                  {ev.offer_title}
                                </a>
                              )}
                              <a
                                href={ev.buy_url || ev.source_url}
                                target="_blank"
                                rel={ev.is_affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
                                data-outbound-buy="1"
                                data-outbound-affiliate={ev.is_affiliate ? "1" : "0"}
                                data-outbound-title={ev.offer_title}
                                data-outbound-provider={ev.provider_name}
                                data-outbound-price={formatCurrency(ev.new_price, ev.currency)}
                                title={t.drawer.verifyCta}
                                aria-label={t.drawer.verifyCta}
                                style={{ color: "var(--ink-muted)", display: "inline-flex", alignItems: "center" }}
                              >
                                <ArrowUpRight size={12} aria-hidden="true" />
                              </a>
                            </span>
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
                            className={`tag-badge ${pctDiff < 0 ? "tag-drop" : "tag-amber"}`}
                            style={{ marginLeft: "6px" }}
                          >
                            {pctDiff > 0 ? `+${pctDiff}%` : `${pctDiff}%`}
                          </span>
                        )}
                      </td>
                      <td
                        className="mono col-num"
                        style={{ fontSize: "12px", color: "var(--ink-muted)", whiteSpace: "nowrap" }}
                        title={`${String(ev.recorded_at || "").replace("T", " ").slice(0, 19)} UTC`}
                      >
                        {mounted ? fmtLocalTime(ev.recorded_at) : String(ev.recorded_at || "").replace("T", " ").slice(5, 16)}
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

        {hasMore && (
          <div className="table-footer">
            <span>{events.length} {t.table.eventsUnit}</span>
            <button type="button" className="btn-ghost" disabled={loading} onClick={() => void loadAlerts(offset + pageSize, true)}>
              {loading ? t.table.loading : t.table.loadMore}
            </button>
          </div>
        )}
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
              <button
                type="button"
                className="btn-ghost btn-compact"
                onClick={handleCopy}
                data-umami-event="copy_feed"
                data-umami-event-format={format}
              >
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
