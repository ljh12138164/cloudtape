import { useEffect, useRef, useState } from "react";
import { ArrowRight, CornerDownLeft, Flame, Globe, Layers, Scale, Search, Server, X } from "lucide-react";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import { localizePath, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, summarizeSpecs, type OfferDTO } from "@/lib/api";
import { requestOutboundJump } from "@/lib/outboundDisclaimer";
import { ProviderMark } from "./ProviderMark";

export interface CommandSearchLabels {
  dialogAria: string;
  placeholder: string;
  quickNav: string;
  matchesHeading: string;
  searching: string;
  noMatches: string;
  viewAllRadar: string;
  hintKeys: string;
  close: string;
  navRadar: string;
  navAuctions: string;
  navCollections: string;
  navCompare: string;
  navAlerts: string;
  navMcp: string;
}

interface CommandSearchProps {
  open: boolean;
  onClose: () => void;
  locale: SupportedLocale;
  labels: CommandSearchLabels;
}

export function CommandSearch({ open, onClose, locale, labels }: CommandSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<OfferDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const mStr = MARKET_STRINGS[locale];

  const offerMarket = (o?: OfferDTO): string => {
    if (!o) return "vps";
    if (o.category === "ai") return o.sub_category === "gpu-cloud" ? "gpu" : "llm";
    if (o.category === "esim") return "esim";
    if (o.category === "cloud") return "domains";
    return "vps";
  };

  const offerMarketLabel = (o: OfferDTO): string => {
    const mk = offerMarket(o) as keyof typeof mStr.tabs;
    return mStr.tabs[mk] || o.category.toUpperCase();
  };

  const quickLinks = [
    { label: labels.navRadar, hint: "/radar", href: localizePath("/radar", locale), Icon: Server },
    { label: labels.navAuctions, hint: "/auctions", href: localizePath("/auctions", locale), Icon: Flame },
    { label: labels.navCollections, hint: "/collections", href: localizePath("/collections", locale), Icon: Layers },
    { label: labels.navCompare, hint: "/compare", href: localizePath("/compare", locale), Icon: Scale },
    { label: labels.navAlerts, hint: "/alerts", href: localizePath("/alerts", locale), Icon: Globe },
    { label: labels.navMcp, hint: "/mcp-guide", href: localizePath("/mcp-guide", locale), Icon: ArrowRight },
  ];

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResults([]);
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      setActiveIndex(0);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/v1/offers?q=${encodeURIComponent(trimmed)}&stock=in_stock&group_sku=1&sort=relevance&limit=10`,
          { signal: ctrl.signal },
        );
        if (!res.ok) return;
        const d = (await res.json()) as { items?: OfferDTO[] };
        if (!ctrl.signal.aborted) {
          setResults(Array.isArray(d.items) ? d.items : []);
          setActiveIndex(0);
        }
      } catch {
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 170);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, query]);

  if (!open) return null;

  const trimmed = query.trim();
  const showQuick = !trimmed;
  const totalCount = showQuick ? quickLinks.length : results.length;
  const topMarket = offerMarket(results[0]);
  const radarAllHref = `${localizePath("/radar", locale)}?market=${topMarket}&q=${encodeURIComponent(trimmed)}&sort=relevance`;

  const openEntry = (idx: number) => {
    if (showQuick) {
      const target = quickLinks[idx];
      if (target) {
        onClose();
        window.location.href = target.href;
      }
      return;
    }
    const offer = results[idx];
    if (offer) {
      onClose();
      if (offer.is_ephemeral) {
        requestOutboundJump({
          url: offer.buy_url || offer.source_url,
          title: offer.title,
          provider: offer.provider_name,
          price: formatCurrency(offer.price_amount, offer.currency),
          meta: offer.datacenter || offer.region,
          isAffiliate: offer.is_affiliate,
        });
      } else {
        window.location.href = `${localizePath("/plan", locale)}?id=${offer.id}`;
      }
    } else if (trimmed) {
      onClose();
      window.location.href = radarAllHref;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (totalCount > 0) setActiveIndex((i) => (i + 1) % totalCount);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (totalCount > 0) setActiveIndex((i) => (i - 1 + totalCount) % totalCount);
    } else if (e.key === "Enter") {
      e.preventDefault();
      openEntry(activeIndex);
    }
  };

  return (
    <div
      className="cmd-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={labels.dialogAria}
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div className="cmd-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="cmd-head">
          <Search size={16} style={{ color: "var(--ink-muted)", flexShrink: 0 }} aria-hidden="true" />
          <input
            ref={inputRef}
            className="cmd-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={labels.placeholder}
            autoComplete="off"
          />
          <button type="button" className="btn-ghost btn-compact" onClick={onClose} aria-label={labels.close}>
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="cmd-body">
          {showQuick ? (
            <>
              <div className="cmd-section-lbl">{labels.quickNav}</div>
              {quickLinks.map((ql, idx) => {
                const Icon = ql.Icon;
                return (
                  <button
                    key={ql.href}
                    type="button"
                    className={idx === activeIndex ? "cmd-item active" : "cmd-item"}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => openEntry(idx)}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                      <Icon size={14} style={{ color: "var(--accent)", flexShrink: 0 }} aria-hidden="true" />
                      <span style={{ fontWeight: 700 }}>{ql.label}</span>
                    </span>
                    <span className="mono" style={{ fontSize: "11px", color: "var(--ink-muted)" }}>{ql.hint}</span>
                  </button>
                );
              })}
            </>
          ) : loading ? (
            <div aria-hidden="true" style={{ padding: "4px 2px", display: "flex", flexDirection: "column", gap: "4px" }}>
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={`csk-${i}`} className="cmd-item" style={{ cursor: "default" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <span className="sk sk-line" style={{ width: `${55 + (i % 3) * 14}%` }} />
                    <span className="sk sk-line-sm" style={{ width: "42%" }} />
                  </div>
                  <span className="sk sk-line" style={{ width: "64px", flexShrink: 0 }} />
                </div>
              ))}
            </div>
          ) : results.length > 0 ? (
            <>
              <div className="cmd-section-lbl">{labels.matchesHeading}</div>
              {results.map((o, idx) => (
                <button
                  key={o.id}
                  type="button"
                  className={idx === activeIndex ? "cmd-item active" : "cmd-item"}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => openEntry(idx)}
                >
                  <span className="plan-cell" style={{ textAlign: "left" }}>
                    <ProviderMark slug={o.provider_slug} name={o.provider_name} size="sm" />
                    <span className="plan-cell-body">
                      <span className="plan-title" style={{ display: "flex", alignItems: "center", gap: "6px", overflow: "hidden" }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.title}</span>
                        <span className="tag-badge" style={{ flexShrink: 0 }}>{offerMarketLabel(o)}</span>
                      </span>
                      <span className="plan-sub mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {o.provider_name} · {o.datacenter || o.region.toUpperCase()} · {summarizeSpecs(o)}
                      </span>
                    </span>
                  </span>
                  <span className="mono" style={{ fontWeight: 800, whiteSpace: "nowrap", flexShrink: 0 }}>
                    {formatCurrency(o.price_amount, o.currency)}
                    {formatCycle(o.price_basis, o.billing_cycle, locale)}
                  </span>
                </button>
              ))}
              <a
                className="cmd-all-link"
                href={radarAllHref}
              >
                <span>{labels.viewAllRadar}</span>
                <CornerDownLeft size={13} aria-hidden="true" />
              </a>
            </>
          ) : (
            <div className="cmd-empty">
              <div>{labels.noMatches}</div>
              <a
                className="inspect-link"
                style={{ marginTop: "8px" }}
                href={radarAllHref}
              >
                {labels.viewAllRadar} →
              </a>
            </div>
          )}
        </div>

        <div className="cmd-foot mono">{labels.hintKeys}</div>
      </div>
    </div>
  );
}
