import { useEffect, useState } from "react";
import { ArrowUpRight, Pause, Play } from "lucide-react";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import type { SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, summarizeSpecs, type OfferDTO } from "@/lib/api";

interface HomeShowcaseProps {
  locale: SupportedLocale;
  samples: Record<"vps" | "ai" | "esim" | "cloud", OfferDTO[]>;
  radarBase: string;
  planBase: string;
  labels: {
    heading: string;
    openChannel: string;
    paused: string;
    live: string;
    inStock: string;
    cats: { vps: string; ai: string; esim: string; cloud: string };
  };
}

const CHANNELS: Array<{ key: "vps" | "ai" | "esim" | "cloud"; num: string; query: string }> = [
  { key: "vps", num: "01", query: "category=vps&stock=in_stock&exclude_ipv6=1&group_sku=1&sort=price_asc&limit=5" },
  { key: "ai", num: "02", query: "category=ai&sub_category=llm-api&hide_free=1&stock=in_stock&sort=output_asc&limit=5" },
  { key: "esim", num: "03", query: "category=esim&stock=in_stock&min_data_gb=1&sort=unit_asc&limit=5" },
  { key: "cloud", num: "04", query: "category=cloud&sub_category=domain&stock=in_stock&sort=renewal_asc&limit=5" },
];

export function HomeShowcase({ locale, samples: initialSamples, radarBase, planBase, labels }: HomeShowcaseProps) {
  const mStr = MARKET_STRINGS[locale];
  const [samples, setSamples] = useState(initialSamples);
  const [loading, setLoading] = useState<boolean>(initialSamples.vps.length === 0);
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  // Live refresh on mount so static builds (e.g. Docker/CI without DB at build time) hydrate real offers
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

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % CHANNELS.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [paused]);

  const current = CHANNELS[activeIdx]!;
  const rows = samples[current.key] || [];

  return (
    <div
      className="showcase-card"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="showcase-head">
        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
          <span
            className="stock-dot"
            style={{ background: paused ? "var(--stock-warn)" : "var(--stock-in-dot)" }}
            aria-hidden="true"
          />
          <span className="mono" style={{ fontSize: "11px", fontWeight: 700, letterSpacing: "0.05em", color: "var(--ink-muted)" }}>
            CH {current.num}/04 · {labels.heading}
          </span>
        </div>
        <button
          type="button"
          className="btn-ghost"
          style={{ height: "24px", padding: "0 8px", fontSize: "11px" }}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? <Play size={11} aria-hidden="true" /> : <Pause size={11} aria-hidden="true" />}
          <span>{paused ? labels.paused : labels.live}</span>
        </button>
      </div>

      <div className="showcase-tabs" role="tablist">
        {CHANNELS.map((ch, idx) => {
          const isAct = idx === activeIdx;
          return (
            <button
              key={ch.key}
              type="button"
              role="tab"
              aria-selected={isAct}
              className={isAct ? "showcase-tab active" : "showcase-tab"}
              onClick={() => setActiveIdx(idx)}
            >
              <span className="showcase-tab-num">{ch.num}</span>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {labels.cats[ch.key]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="showcase-list">
        {rows.length > 0 ? (
          rows.slice(0, 5).map((o) => {
            const href = o.is_ephemeral ? o.source_url : `${planBase}?id=${o.id}`;
            const isB2B = o.category === "esim" && (o.provider_slug === "esimaccess" || (o.tags || []).includes("b2b-wholesale"));
            const isB2C = o.category === "esim" && !isB2B;
            return (
              <a
                key={o.id}
                className="showcase-row"
                href={href}
                target={o.is_ephemeral ? "_blank" : undefined}
                rel={o.is_ephemeral ? "noopener" : undefined}
              >
                <div style={{ minWidth: 0 }}>
                  <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.title}</span>
                    {isB2B && <span className="tag-badge tag-amber" style={{ flexShrink: 0 }}>{mStr.b2bShort}</span>}
                    {isB2C && <span className="tag-badge tag-restock" style={{ flexShrink: 0 }}>{mStr.b2cShort}</span>}
                  </span>
                  <span className="plan-sub mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {o.provider_name} · {o.datacenter || o.region.toUpperCase()} · {summarizeSpecs(o)}
                  </span>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <span className="price-main">
                    {formatCurrency(o.price_amount, o.currency)}
                    {formatCycle(o.price_basis, o.billing_cycle, locale)}
                  </span>
                  <span className="price-sub" style={{ color: "var(--stock-in)" }}>
                    ● {labels.inStock}
                  </span>
                </div>
              </a>
            );
          })
        ) : loading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={`hsk-${i}`} className="showcase-row" aria-hidden="true">
              <div style={{ minWidth: 0, flex: 1 }}>
                <span className="sk sk-line" style={{ width: `${62 + (i % 3) * 10}%` }} />
                <span className="sk sk-line-sm" style={{ width: "48%" }} />
              </div>
              <div style={{ width: "74px", flexShrink: 0 }}>
                <span className="sk sk-line" style={{ width: "100%" }} />
                <span className="sk sk-line-sm" style={{ width: "65%", marginLeft: "auto" }} />
              </div>
            </div>
          ))
        ) : null}
      </div>

      <div className="showcase-foot">
        <span className="mono" style={{ color: "var(--ink-muted)" }}>
          {labels.cats[current.key]}
        </span>
        <a
          className="inspect-link"
          href={`${radarBase}?market=${current.key === "ai" ? "llm" : current.key === "cloud" ? "domains" : current.key}`}
        >
          <span>{labels.openChannel}</span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
