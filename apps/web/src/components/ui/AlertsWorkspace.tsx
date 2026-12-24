import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { CANONICAL_REGIONS, DEFAULT_LOCALE, type SupportedLocale } from "@/i18n/locales";
import { UiSelect } from "./UiSelect";

export interface AlertEventDTO {
  id: number;
  event_type: string;
  offer_title: string;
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
  const [category, setCategory] = useState<string>("all");
  const [region, setRegion] = useState<string>("all");
  const [maxUsd, setMaxUsd] = useState<string>("");
  const [events, setEvents] = useState<AlertEventDTO[]>(initialEvents);
  const [origin, setOrigin] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const buildFeedPath = () => {
    const base = format === "rss" ? "/rss.xml" : "/atom.xml";
    const p = new URLSearchParams();
    if (locale !== DEFAULT_LOCALE) p.set("lang", locale);
    if (category !== "all") p.set("category", category);
    if (region !== "all") p.set("region", region);
    if (maxUsd.trim()) p.set("max_usd", maxUsd.trim());
    const qs = p.toString();
    return qs ? `${base}?${qs}` : base;
  };

  useEffect(() => {
    const p = new URLSearchParams();
    if (category !== "all") p.set("category", category);
    if (region !== "all") p.set("region", region);
    if (maxUsd.trim()) p.set("max_usd", maxUsd.trim());
    const qs = p.toString();
    const ctrl = new AbortController();
    fetch(qs ? `/api/v1/alerts?${qs}` : "/api/v1/alerts", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { items?: AlertEventDTO[] } | null) => {
        if (d && Array.isArray(d.items)) setEvents(d.items);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [category, region, maxUsd]);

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

  return (
    <>
      <section className="panel-box" style={{ padding: "18px" }}>
        <div className="filter-label" style={{ marginBottom: "12px" }}>{t.pages.feedBuilderTitle}</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))",
            gap: "12px",
            alignItems: "end",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label className="filter-label" htmlFor="ab-fmt">{t.filters.feedFormat}</label>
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

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label className="filter-label" htmlFor="ab-cat">{t.filters.type}</label>
            <UiSelect
              id="ab-cat"
              ariaLabel={t.filters.type}
              value={category}
              onValueChange={setCategory}
              options={[
                { value: "all", label: t.filters.all },
                { value: "vps", label: t.cats.vps },
                { value: "ai", label: t.cats.ai },
                { value: "esim", label: t.cats.esim },
                { value: "cloud", label: t.cats.cloud },
              ]}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label className="filter-label" htmlFor="ab-reg">{t.filters.region}</label>
            <UiSelect
              id="ab-reg"
              ariaLabel={t.filters.region}
              value={region}
              onValueChange={setRegion}
              options={[
                { value: "all", label: t.filters.all },
                ...CANONICAL_REGIONS.map((r) => ({ value: r, label: t.regions[r] || r.toUpperCase() })),
              ]}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label className="filter-label" htmlFor="ab-max">{t.filters.maxPrice}</label>
            <input
              id="ab-max"
              className="text-input mono"
              type="number"
              min="0"
              value={maxUsd}
              onChange={(e) => setMaxUsd(e.target.value)}
              placeholder="25"
            />
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
            <button type="button" className="btn-primary" style={{ flex: 1 }} onClick={handleCopy}>
              {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
              <span>{copied ? t.filters.copied : format === "rss" ? t.filters.copyRss : t.filters.copyAtom}</span>
            </button>
            <a className="btn-ghost" href={feedPath} target="_blank" rel="noopener" title={t.filters.openFeed}>
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          </div>
        </div>

        <div
          className="mono"
          style={{
            marginTop: "12px",
            padding: "9px 12px",
            background: "var(--bg-canvas)",
            border: "1px solid var(--border-hair)",
            fontSize: "12px",
            wordBreak: "break-all",
          }}
        >
          {fullUrl}
        </div>
      </section>

      <section className="panel-box">
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th>{t.table.event}</th>
                <th>{t.table.planProvider}</th>
                <th className="col-hide-sm">{t.table.region}</th>
                <th>{t.table.price}</th>
                <th>{t.table.timeUtc}</th>
              </tr>
            </thead>
            <tbody>
              {events.length > 0 ? (
                events.map((ev) => {
                  const badgeCls =
                    ev.event_type === "price_drop"
                      ? "tag-drop"
                      : ev.event_type === "restock" || ev.event_type === "new"
                      ? "tag-restock"
                      : "";
                  const price =
                    ev.old_price != null && ev.old_price !== ev.new_price
                      ? `${ev.currency} ${ev.old_price} → ${ev.new_price}`
                      : `${ev.currency} ${ev.new_price}`;
                  return (
                    <tr key={ev.id}>
                      <td>
                        <span className={`tag-badge ${badgeCls}`}>{eventLabel(ev.event_type)}</span>
                      </td>
                      <td>
                        <a className="plan-title" href={ev.source_url} target="_blank" rel="noopener">
                          {ev.offer_title}
                        </a>
                        <span className="plan-sub">
                          {ev.provider_name} · {t.cats[ev.category as keyof Dictionary["cats"]] || ev.category}
                        </span>
                      </td>
                      <td className="mono col-hide-sm">
                        {t.regions[ev.region] || String(ev.region || "").toUpperCase()}
                      </td>
                      <td className="mono" style={{ fontWeight: 700 }}>{price}</td>
                      <td className="mono" style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
                        {String(ev.recorded_at || "").replace("T", " ").slice(0, 19)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} style={{ padding: "32px", textAlign: "center", color: "var(--ink-muted)" }}>
                    {t.drawer.noHistory}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
