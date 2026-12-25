import { useEffect, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Link2, Plus, Scale, Search, X } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import { localizePath, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, summarizeSpecs, type OfferDTO } from "@/lib/api";
import {
  MAX_COMPARE_ITEMS,
  clearCompareList,
  formatCompareMatrixMarkdown,
  readCompareList,
  removeCompareId,
  toggleCompareOffer,
  writeCompareList,
} from "@/lib/compareStore";
import { formatSpecKey, formatSpecValue } from "@/lib/specLabels";
import { ProviderMark } from "./ProviderMark";
import { TableSkeletonRows } from "./SkeletonRows";

interface CompareWorkspaceProps {
  locale: SupportedLocale;
  t: Dictionary;
}

export function CompareWorkspace({ locale, t }: CompareWorkspaceProps) {
  const [offers, setOffers] = useState<OfferDTO[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [diffOnly, setDiffOnly] = useState<boolean>(false);
  const [searchQ, setSearchQ] = useState<string>("");
  const [suggestions, setSuggestions] = useState<OfferDTO[]>([]);
  const [presetLoading, setPresetLoading] = useState<string>("");
  const [mdCopied, setMdCopied] = useState<boolean>(false);
  const [linkCopied, setLinkCopied] = useState<boolean>(false);
  const mStr = MARKET_STRINGS[locale];

  const presets = useMemo(
    () => [
      {
        key: "vps-5",
        title: mStr.comparePresets.vps5Title,
        desc: mStr.comparePresets.vps5Desc,
        queries: [
          "/api/v1/offers?category=vps&provider=vultr&exclude_ipv6=1&stock=in_stock&min_ram_gb=1&sort=price_asc&limit=1",
          "/api/v1/offers?category=vps&provider=linode&stock=in_stock&min_ram_gb=1&sort=price_asc&limit=1",
        ],
      },
      {
        key: "vps-jp",
        title: mStr.comparePresets.jpTitle,
        desc: mStr.comparePresets.jpDesc,
        queries: [
          "/api/v1/offers?category=vps&provider=bandwagonhost&region=jp&stock=in_stock&sort=price_asc&limit=1",
          "/api/v1/offers?category=vps&provider=vultr&region=jp&exclude_ipv6=1&stock=in_stock&sort=price_asc&limit=1",
          "/api/v1/offers?category=vps&provider=linode&region=jp&stock=in_stock&sort=price_asc&limit=1",
        ],
      },
      {
        key: "llm-deepseek",
        title: mStr.comparePresets.llmTitle,
        desc: mStr.comparePresets.llmDesc,
        queries: [
          "/api/v1/offers?category=ai&sub_category=llm-api&provider=openrouter&q=DeepSeek&hide_free=1&sort=output_asc&limit=1",
          "/api/v1/offers?category=ai&sub_category=llm-api&provider=deepinfra&q=DeepSeek&sort=output_asc&limit=1",
        ],
      },
      {
        key: "domain-com",
        title: mStr.comparePresets.comTitle,
        desc: mStr.comparePresets.comDesc,
        queries: [
          "/api/v1/offers?category=cloud&sub_category=domain&provider=cloudflare_registrar&q=.com&sort=renewal_asc&limit=1",
          "/api/v1/offers?category=cloud&sub_category=domain&provider=porkbun&q=.com&sort=renewal_asc&limit=1",
        ],
      },
    ],
    [mStr],
  );

  const loadPreset = async (key: string, queries: string[]) => {
    setPresetLoading(key);
    try {
      const results = await Promise.all(
        queries.map((q) =>
          fetch(q)
            .then((r) => (r.ok ? r.json() : null))
            .then((d: { items?: OfferDTO[] } | null) => d?.items?.[0]?.id ?? null)
            .catch(() => null),
        ),
      );
      const ids = results.filter((id): id is number => typeof id === "number" && id > 0);
      if (ids.length > 0) await loadByIds(ids, true);
    } finally {
      setPresetLoading("");
    }
  };

  const loadByIds = async (ids: number[], syncUrl: boolean) => {
    const unique = Array.from(new Set(ids.filter((n) => Number.isInteger(n) && n > 0))).slice(0, MAX_COMPARE_ITEMS);
    if (syncUrl && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (unique.length) url.searchParams.set("ids", unique.join(","));
      else url.searchParams.delete("ids");
      window.history.replaceState({}, "", url.toString());
    }
    if (!unique.length) {
      setOffers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const r = await fetch(`/api/v1/compare?ids=${unique.join(",")}`);
      if (!r.ok) return;
      const d = (await r.json()) as { items?: OfferDTO[] };
      const list = Array.isArray(d.items) ? d.items : [];
      setOffers(list);
      writeCompareList(
        list.map((o) => ({
          id: o.id,
          title: o.title,
          provider_name: o.provider_name,
          category: o.category,
          priceLabel: `${formatCurrency(o.price_amount, o.currency)}${formatCycle(o.price_basis, o.billing_cycle, locale)}`,
        })),
      );
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawIds = params.get("ids");
    if (rawIds) {
      const parsed = rawIds
        .split(",")
        .map((s) => Number.parseInt(s.trim(), 10))
        .filter((n) => Number.isFinite(n) && n > 0);
      void loadByIds(parsed, false);
    } else {
      const saved = readCompareList().map((x) => x.id);
      void loadByIds(saved, saved.length > 0);
    }
  }, []);

  useEffect(() => {
    const q = searchQ.trim();
    if (!q) {
      setSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const r = await fetch(`/api/v1/offers?q=${encodeURIComponent(q)}&stock=in_stock&sort=price_asc&limit=6`, {
          signal: ctrl.signal,
        });
        if (!r.ok) return;
        const d = (await r.json()) as { items?: OfferDTO[] };
        if (!ctrl.signal.aborted) setSuggestions(Array.isArray(d.items) ? d.items : []);
      } catch {}
    }, 180);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [searchQ]);

  const stockLabel = (st: string) =>
    st === "in_stock"
      ? t.table.inStock
      : st === "low_stock"
      ? t.table.lowStock
      : st === "out_of_stock"
      ? t.table.outOfStock
      : t.table.unknown;

  const matrixRows = useMemo(() => {
    if (!offers.length) return [];
    const base: Array<{ key: string; label: string; values: string[] }> = [
      { key: "_provider", label: t.drawer.provider, values: offers.map((o) => o.provider_name) },
      {
        key: "_channel",
        label: t.table.channel,
        values: offers.map((o) => t.cats[o.category] || o.category.toUpperCase()),
      },
      {
        key: "_region",
        label: t.drawer.region,
        values: offers.map((o) => `${t.regions[o.region] || o.region.toUpperCase()} / ${o.datacenter || "—"}`),
      },
      {
        key: "_stock",
        label: t.table.stock,
        values: offers.map((o) => stockLabel(o.stock_status)),
      },
      {
        key: "_price",
        label: t.table.price,
        values: offers.map((o) => `${formatCurrency(o.price_amount, o.currency)}${formatCycle(o.price_basis, o.billing_cycle, locale)}`),
      },
      {
        key: "_monthly",
        label: t.compare.monthlyEq,
        values: offers.map((o) => (o.normalized_monthly_usd != null ? `$${o.normalized_monthly_usd.toFixed(2)}` : "—")),
      },
      {
        key: "_unit",
        label: t.table.unitMetric,
        values: offers.map((o) =>
          o.unit_metric_usd != null
            ? `$${o.unit_metric_usd < 0.1 ? o.unit_metric_usd.toFixed(3) : o.unit_metric_usd.toFixed(2)} ${o.unit_metric_label || ""}`.trim()
            : "—",
        ),
      },
      {
        key: "_cycle",
        label: t.compare.billingCycle,
        values: offers.map((o) => o.billing_cycle || "—"),
      },
      {
        key: "_setup",
        label: t.compare.setupFee,
        values: offers.map((o) => (o.setup_fee > 0 ? formatCurrency(o.setup_fee, o.currency) : "0")),
      },
      {
        key: "_summary",
        label: t.table.specs,
        values: offers.map((o) => summarizeSpecs(o)),
      },
    ];

    const specKeys = new Set<string>();
    for (const o of offers) {
      for (const [k, v] of Object.entries(o.specs || {})) {
        if (v !== null && v !== "" && !(Array.isArray(v) && !v.length)) {
          specKeys.add(k);
        }
      }
    }
    for (const k of Array.from(specKeys).sort()) {
      base.push({
        key: `spec_${k}`,
        label: formatSpecKey(k, locale),
        values: offers.map((o) => formatSpecValue(k, o.specs?.[k], locale)),
      });
    }
    return base;
  }, [offers, t]);

  const visibleRows = useMemo(() => {
    if (!diffOnly || offers.length < 2) return matrixRows;
    return matrixRows.filter((row) => new Set(row.values).size > 1);
  }, [diffOnly, matrixRows, offers.length]);

  const handleAddOffer = (o: OfferDTO) => {
    if (offers.some((x) => x.id === o.id) || offers.length >= MAX_COMPARE_ITEMS) return;
    toggleCompareOffer(o, locale);
    setSearchQ("");
    setSuggestions([]);
    void loadByIds([...offers.map((x) => x.id), o.id], true);
  };

  const handleRemoveOffer = (id: number) => {
    removeCompareId(id);
    const nextIds = offers.filter((x) => x.id !== id).map((x) => x.id);
    void loadByIds(nextIds, true);
  };

  const handleCopyMarkdown = async () => {
    const md = formatCompareMatrixMarkdown(offers, visibleRows, window.location.href);
    try {
      await navigator.clipboard.writeText(md);
      setMdCopied(true);
      window.setTimeout(() => setMdCopied(false), 1600);
    } catch {}
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1600);
    } catch {}
  };

  return (
    <>
      {/* Toolbar: Search to Add + Diff toggle + Copy Markdown */}
      <section className="panel-box" style={{ padding: "16px 18px" }}>
        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
          <div style={{ position: "relative", flex: "1 1 280px", maxWidth: "440px" }}>
            <div className="ct-input-wrap">
              <Search size={14} className="ct-input-icon" aria-hidden="true" />
              <input
                className="text-input"
                type="search"
                value={searchQ}
                disabled={offers.length >= MAX_COMPARE_ITEMS}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder={offers.length >= MAX_COMPARE_ITEMS ? t.compare.maxTip : t.compare.searchPlaceholder}
              />
            </div>
            {suggestions.length > 0 && (
              <div className="compare-suggest-box">
                {suggestions.map((s) => {
                  const already = offers.some((x) => x.id === s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      disabled={already}
                      className="compare-suggest-item"
                      onClick={() => handleAddOffer(s)}
                    >
                      <span className="plan-cell" style={{ textAlign: "left" }}>
                        <ProviderMark slug={s.provider_slug} name={s.provider_name} size="sm" />
                        <span className="plan-cell-body">
                          <span className="plan-title" style={{ fontSize: "12.5px" }}>{s.title}</span>
                          <span className="plan-sub mono" style={{ fontSize: "11px" }}>
                            {s.provider_name} · {s.datacenter || s.region.toUpperCase()}
                          </span>
                        </span>
                      </span>
                      <span className="mono" style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexShrink: 0, fontWeight: 700, fontSize: "12px" }}>
                        <span>{formatCurrency(s.price_amount, s.currency)}{formatCycle(s.price_basis, s.billing_cycle, locale)}</span>
                        {already ? <Check size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            {offers.length >= 2 && (
              <button
                type="button"
                className={diffOnly ? "chip-btn active" : "chip-btn"}
                aria-pressed={diffOnly}
                onClick={() => setDiffOnly((v) => !v)}
              >
                <Scale size={12.5} aria-hidden="true" />
                <span>{diffOnly ? t.compare.showAll : t.compare.diffOnly}</span>
              </button>
            )}
            {offers.length > 0 && (
              <>
                <button type="button" className="btn-ghost btn-compact" onClick={handleCopyMarkdown}>
                  {mdCopied ? <Check size={12.5} aria-hidden="true" /> : <Copy size={12.5} aria-hidden="true" />}
                  <span>{mdCopied ? t.compare.copiedMd : t.compare.copyMd}</span>
                </button>
                <button type="button" className="btn-ghost btn-compact" onClick={handleCopyLink}>
                  {linkCopied ? <Check size={12.5} aria-hidden="true" /> : <Link2 size={12.5} aria-hidden="true" />}
                  <span>{linkCopied ? t.compare.copiedLink : t.compare.copyLink}</span>
                </button>
                <button
                  type="button"
                  className="btn-ghost btn-compact"
                  onClick={() => {
                    clearCompareList();
                    void loadByIds([], true);
                  }}
                >
                  {t.compare.barClear}
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {loading ? (
        <div className="panel-box">
          <div className="table-wrap">
            <table className="spec-table">
              <thead>
                <tr>
                  <th style={{ width: "180px" }}>{t.compare.fieldCol}</th>
                  <th><span className="sk sk-line" style={{ width: "130px" }} /></th>
                  <th><span className="sk sk-line" style={{ width: "130px" }} /></th>
                </tr>
              </thead>
              <tbody>
                <TableSkeletonRows rows={7} cols={3} />
              </tbody>
            </table>
          </div>
        </div>
      ) : offers.length === 0 ? (
        <div className="panel-box" style={{ padding: "36px 24px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
          <Scale size={28} style={{ color: "var(--accent)" }} aria-hidden="true" />
          <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 800 }}>{t.compare.emptyTitle}</h2>
          <p style={{ margin: 0, color: "var(--ink-muted)", maxWidth: "50ch", fontSize: "13.5px" }}>{t.compare.emptyDesc}</p>
          <div className="compare-presets-grid">
            {presets.map((p) => (
              <button
                key={p.key}
                type="button"
                className="compare-preset-card"
                disabled={presetLoading !== ""}
                onClick={() => void loadPreset(p.key, p.queries)}
              >
                <span style={{ fontSize: "13.5px", fontWeight: 800 }}>
                  {presetLoading === p.key ? t.table.loading : p.title}
                </span>
                <span style={{ fontSize: "12px", color: "var(--ink-muted)", lineHeight: 1.5 }}>{p.desc}</span>
              </button>
            ))}
          </div>
          <a className="btn-ghost" style={{ marginTop: "8px" }} href={localizePath("/radar", locale)}>
            {t.compare.openRadar} →
          </a>
        </div>
      ) : (
        <div className="panel-box">
          <div className="table-wrap">
            <table className="spec-table compare-matrix-table">
              <thead>
                <tr>
                  <th style={{ width: "180px" }}>{t.compare.fieldCol}</th>
                  {offers.map((o) => (
                    <th key={o.id} style={{ minWidth: "210px", verticalAlign: "top" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                        <div className="plan-cell">
                          <ProviderMark slug={o.provider_slug} name={o.provider_name} size="md" />
                          <div className="plan-cell-body">
                            <div style={{ fontSize: "13.5px", fontWeight: 800, color: "var(--ink)", whiteSpace: "normal" }}>
                              {o.title}
                            </div>
                            <div className="mono" style={{ fontSize: "11px", color: "var(--ink-muted)", marginTop: "2px" }}>
                              {o.provider_name}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="compare-chip-x"
                          aria-label={`Remove ${o.title}`}
                          onClick={() => handleRemoveOffer(o.id)}
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  const hasDiff = offers.length >= 2 && new Set(row.values).size > 1;
                  return (
                    <tr key={row.key} className={hasDiff ? "compare-row-diff" : ""}>
                      <td className="mono" style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink-muted)" }}>
                        {row.label}
                      </td>
                      {row.values.map((val, idx) => (
                        <td key={idx} className="mono" style={{ fontSize: "12.5px", fontWeight: row.key === "_price" ? 800 : 500 }}>
                          {val}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                <tr>
                  <td className="mono" style={{ fontSize: "12px", fontWeight: 700, color: "var(--ink-muted)" }}>
                    {t.compare.officialLink}
                  </td>
                  {offers.map((o) => (
                    <td key={o.id}>
                      <a className="btn-primary btn-compact" href={o.source_url} target="_blank" rel="noopener">
                        <span>{t.drawer.verifyCta}</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
