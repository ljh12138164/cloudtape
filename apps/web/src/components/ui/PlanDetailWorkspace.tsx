import { useEffect, useState } from "react";
import { Check, ExternalLink, Plus, Star } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import { localizePath, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, type OfferDTO } from "@/lib/api";
import { useCnyPreference } from "@/lib/cnyStore";
import {
  COMPARE_EVENT,
  MAX_COMPARE_ITEMS,
  readCompareList,
  toggleCompareOffer,
  type CompareEntry,
} from "@/lib/compareStore";
import { getProviderPolicyRows } from "@/lib/providerPolicies";
import { buildOfferDescription, formatCNY, formatDatacenter, formatSpecKey, formatSpecValue, formatUpdatedAt, toApproxCNY } from "@/lib/specLabels";
import { WATCHLIST_EVENT, readWatchlistIds, toggleWatchlistId } from "@/lib/watchlistStore";
import { OfferVariantsList, PriceHistoryChart, SetupTcoStrip, type OfferHistoryItem } from "./PriceHistoryChart";
import { ProviderMark } from "./ProviderMark";

interface PlanDetailWorkspaceProps {
  locale: SupportedLocale;
  t: Dictionary;
}

interface OfferDetailPayload {
  offer: OfferDTO;
  history: OfferHistoryItem[];
  variants?: OfferDTO[];
}

export function PlanDetailWorkspace({ locale, t }: PlanDetailWorkspaceProps) {
  const mStr = MARKET_STRINGS[locale];
  const radarBase = localizePath("/radar", locale);
  const providerBase = localizePath("/providers", locale);
  const planBase = localizePath("/plan", locale);

  const [data, setData] = useState<OfferDetailPayload | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "not_found">("loading");
  const [compareIds, setCompareIds] = useState<Set<number>>(new Set());
  const [watchIds, setWatchIds] = useState<Set<number>>(new Set());
  const { showCny, toggleCny, fxRates } = useCnyPreference(locale === "zh");

  useEffect(() => {
    const syncCmp = (list?: CompareEntry[]) => setCompareIds(new Set((list ?? readCompareList()).map((x) => x.id)));
    const syncWatch = (ids?: number[]) => setWatchIds(new Set(ids ?? readWatchlistIds()));
    syncCmp();
    syncWatch();
    const onCmp = (e: Event) => syncCmp((e as CustomEvent<CompareEntry[]>).detail);
    const onWatch = (e: Event) => syncWatch((e as CustomEvent<number[]>).detail);
    window.addEventListener(COMPARE_EVENT, onCmp);
    window.addEventListener(WATCHLIST_EVENT, onWatch);
    return () => {
      window.removeEventListener(COMPARE_EVENT, onCmp);
      window.removeEventListener(WATCHLIST_EVENT, onWatch);
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");
    const prov = params.get("provider");
    const slug = params.get("slug");
    const endpoint = id
      ? `/api/v1/offers/${encodeURIComponent(id)}`
      : prov && slug
      ? `/api/v1/plans/${encodeURIComponent(prov)}/${encodeURIComponent(slug)}`
      : null;
    if (!endpoint) {
      setStatus("missing");
      return;
    }
    const ctrl = new AbortController();
    setStatus("loading");
    const w = window as Window & { __ctPlanEndpoint?: string; __ctPlanPromise?: Promise<OfferDetailPayload | null> };
    const reqPromise =
      w.__ctPlanEndpoint === endpoint && w.__ctPlanPromise
        ? w.__ctPlanPromise
        : fetch(endpoint, { signal: ctrl.signal }).then((r) => (r.ok ? r.json() : null));
    reqPromise
      .then((payload: OfferDetailPayload | null) => {
        if (ctrl.signal.aborted) return;
        if (!payload?.offer) {
          setStatus("not_found");
          return;
        }
        setData(payload);
        setStatus("ready");
        document.title = `${payload.offer.title} — ${t.brand}`;
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setStatus("not_found");
      });
    return () => ctrl.abort();
  }, [t.brand]);

  if (status === "missing" || status === "not_found") {
    return (
      <div className="panel-box" style={{ padding: "32px 24px", display: "flex", flexDirection: "column", gap: "12px", alignItems: "flex-start" }}>
        <h1 className="page-title" style={{ fontSize: "19px" }}>
          {status === "missing" ? t.drawer.missingPlan : t.drawer.notFoundPlan}
        </h1>
        <a className="btn-primary btn-compact" href={radarBase}>
          ← {t.nav.radar}
        </a>
      </div>
    );
  }

  if (status === "loading" || !data) {
    return (
      <div style={{ minHeight: "82vh" }}>
        <div className="page-header">
          <div>
            <span className="sk sk-line" style={{ width: "260px", height: "26px" }} />
            <span className="sk sk-line-sm" style={{ width: "320px", height: "14px", marginTop: "8px" }} />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: "18px", marginTop: "18px" }}>
          <section className="panel-box" style={{ marginTop: 0, padding: "20px" }}>
            <span className="sk sk-spark" />
          </section>
          <section className="panel-box" style={{ marginTop: 0, padding: "20px" }}>
            {[0, 1, 2, 3, 4].map((i) => (
              <div className="kv-row" key={i} aria-hidden="true">
                <span className="sk sk-line" style={{ width: "90px" }} />
                <span className="sk sk-line" style={{ width: "120px" }} />
              </div>
            ))}
          </section>
        </div>
      </div>
    );
  }

  const { offer, history, variants = [] } = data;
  const cycleSuffix = formatCycle(offer.price_basis, offer.billing_cycle, locale);
  const formattedPrice = `${formatCurrency(offer.price_amount, offer.currency, offer.price_basis === "hour")}${cycleSuffix}`;
  const cnyPrice = showCny ? toApproxCNY(offer.price_amount, offer.currency, fxRates) : null;
  const lastSeenDate = new Date(offer.last_seen_at);
  const lastSeenUtc = Number.isNaN(lastSeenDate.getTime())
    ? String(offer.last_seen_at || "—")
    : `${lastSeenDate.toISOString().replace("T", " ").slice(0, 19)} UTC`;
  const inCompare = compareIds.has(offer.id);
  const cmpDisabled = !inCompare && compareIds.size >= MAX_COMPARE_ITEMS;
  const isSaved = watchIds.has(offer.id);
  const updatedLabel = formatUpdatedAt(offer.last_seen_at, locale);
  const policyRows = getProviderPolicyRows(offer.provider_slug, offer.category, locale);
  const stockText =
    offer.stock_status === "in_stock"
      ? t.table.inStock
      : offer.stock_status === "low_stock"
      ? t.table.lowStock
      : offer.stock_status === "out_of_stock"
      ? t.table.outOfStock
      : t.table.unknown;
  const offerMarket = offer.category === "ai" ? (offer.sub_category === "gpu-cloud" ? "gpu" : "llm") : offer.category === "esim" ? "esim" : offer.category === "cloud" ? "domains" : "vps";

  return (
    <>
      <div className="page-header" style={{ flexDirection: "column", alignItems: "flex-start", gap: "12px" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}>
            <a className="inspect-link" href={`${radarBase}?market=${offerMarket}`}>← {t.nav.radar}</a>
            <span style={{ color: "var(--ink-faint)" }}>/</span>
            <a className="inspect-link" href={`${providerBase}${offer.provider_slug}/`}>{offer.provider_name}</a>
            <span className="tag-badge">{t.cats[offer.category] || offer.category.toUpperCase()}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <ProviderMark slug={offer.provider_slug} name={offer.provider_name} size="lg" />
            <div>
              <h1 className="page-title">{offer.title}</h1>
              <p className="page-desc mono" style={{ marginTop: "3px" }}>
                {offer.provider_name} · {formatDatacenter(offer.datacenter, t.regions[offer.region] || offer.region.toUpperCase(), locale)} · {formattedPrice}
                {cnyPrice != null ? ` (≈ ${formatCNY(cnyPrice)}${cycleSuffix})` : ""}
              </p>
            </div>
          </div>
          {updatedLabel && (
            <span className="update-stamp" style={{ marginTop: "8px" }}>
              <span className="update-dot" aria-hidden="true" />
              <span>{updatedLabel}</span>
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <button type="button" className={showCny ? "chip-btn active" : "chip-btn"} aria-pressed={showCny} onClick={toggleCny}>
            {showCny ? mStr.cnyHint : mStr.cnyBtn}
          </button>
          <button
            type="button"
            className={isSaved ? "btn-ghost btn-compact active" : "btn-ghost btn-compact"}
            aria-pressed={isSaved}
            onClick={() => toggleWatchlistId(offer.id)}
          >
            <Star size={13} fill={isSaved ? "currentColor" : "none"} aria-hidden="true" />
            <span>{isSaved ? mStr.watchSaved : mStr.watchAdd}</span>
          </button>
          <button
            type="button"
            disabled={cmpDisabled}
            className={inCompare ? "btn-primary btn-compact" : "btn-ghost btn-compact"}
            title={cmpDisabled ? t.compare.maxTip : t.compare.addBtn}
            onClick={() => toggleCompareOffer(offer, locale)}
          >
            {inCompare ? <Check size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
            <span>{inCompare ? t.compare.addedBtn : t.compare.addBtn}</span>
          </button>
          <a
            className="btn-primary btn-compact"
            href={offer.buy_url || offer.source_url}
            target="_blank"
            rel={offer.is_affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
            data-outbound-buy="1"
            data-outbound-affiliate={offer.is_affiliate ? "1" : "0"}
            data-outbound-title={offer.title}
            data-outbound-provider={offer.provider_name}
            data-outbound-price={`${formatCurrency(offer.price_amount, offer.currency)} / ${formatCycle(offer.billing_cycle, locale)}`}
            data-outbound-meta={formatDatacenter(offer.datacenter, offer.region, locale)}
          >
            <span>{t.drawer.verifyCta}</span>
            <ExternalLink size={12.5} aria-hidden="true" />
          </a>
        </div>
      </div>

      {policyRows.length > 0 && (
        <section className="policy-strip" aria-label={mStr.compareMeta.secPolicy}>
          {policyRows.map((row) => (
            <div className="policy-cell" key={row.key}>
              <span className="policy-lbl">{row.label}</span>
              <span className="policy-val">{row.value}</span>
            </div>
          ))}
        </section>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: "18px", marginTop: "18px" }}>
        <section className="panel-box" style={{ marginTop: 0, padding: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
          <div>
            <div className="filter-label" style={{ marginBottom: "8px" }}>{t.drawer.historyTitle}</div>
            <div className="spark-box">
              <PriceHistoryChart offer={offer} history={history} locale={locale} t={t} maxLogRows={12} />
            </div>
          </div>

          <SetupTcoStrip offer={offer} locale={locale} showCny={showCny} fxRates={fxRates} />

          <div className="kv-list">
            <div className="kv-row">
              <span className="kv-k">{t.drawer.provider}</span>
              <span className="kv-v">
                <a className="inspect-link" href={`${providerBase}${offer.provider_slug}/`}>{offer.provider_name}</a>
              </span>
            </div>
            <div className="kv-row">
              <span className="kv-k">{t.drawer.region}</span>
              <span className="kv-v">{formatDatacenter(offer.datacenter, t.regions[offer.region] || offer.region.toUpperCase(), locale)}</span>
            </div>
            <div className="kv-row">
              <span className="kv-k">{t.drawer.availability}</span>
              <span className="kv-v">{stockText}</span>
            </div>
            <div className="kv-row">
              <span className="kv-k">{t.drawer.price}</span>
              <span className="kv-v">{formattedPrice}</span>
            </div>
            {(offer.setup_fee > 0 || offer.specs?.setup_fee_unknown) && (
              <div className="kv-row">
                <span className="kv-k">{t.compare.setupFee}</span>
                <span className="kv-v">{offer.specs?.setup_fee_unknown ? t.table.unknown : formatCurrency(offer.setup_fee, offer.currency)}</span>
              </div>
            )}
            <div className="kv-row">
              <span className="kv-k">{t.drawer.lastSeen}</span>
              <span className="kv-v">{lastSeenUtc}</span>
            </div>
          </div>

          <OfferVariantsList variants={variants} currentId={offer.id} locale={locale} t={t} planBase={planBase} />
        </section>

        <section className="panel-box" style={{ marginTop: 0, padding: "20px" }}>
          {(() => {
            const desc = buildOfferDescription(offer, locale);
            if (!desc) return null;
            return (
              <div className="offer-summary-box">
                <div className="filter-label" style={{ marginBottom: "6px" }}>{t.drawer.summaryTitle}</div>
                <p className="offer-summary-text">{desc}</p>
              </div>
            );
          })()}
          <div className="filter-label" style={{ marginBottom: "10px" }}>{t.drawer.specsTitle}</div>
          <div className="kv-list">
            {Object.entries(offer.specs || {})
              .filter(([k, v]) => k !== "legacy_slug" && k !== "setup_fee_unknown" && v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length))
              .map(([k, v]) => (
                <div className="kv-row" key={k}>
                  <span className="kv-k">{formatSpecKey(k, locale)}</span>
                  <span className="kv-v">{formatSpecValue(k, v, locale)}</span>
                </div>
              ))}
          </div>
        </section>
      </div>
    </>
  );
}
