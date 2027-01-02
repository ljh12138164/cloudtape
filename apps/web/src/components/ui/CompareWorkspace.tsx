import { Fragment, useEffect, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Link2, Plus, Scale, Search, X } from "lucide-react";
import type { Dictionary } from "@/i18n/dict";
import { MARKET_STRINGS } from "@/i18n/marketStrings";
import { localizePath, type SupportedLocale } from "@/i18n/locales";
import { formatCurrency, formatCycle, type OfferDTO } from "@/lib/api";
import {
  MAX_COMPARE_ITEMS,
  clearCompareList,
  formatCompareMatrixMarkdown,
  readCompareList,
  removeCompareId,
  toggleCompareOffer,
  writeCompareList,
} from "@/lib/compareStore";
import { getPolicyFieldLabel, getProviderPolicyValue, hasProviderPolicyField } from "@/lib/providerPolicies";
import { formatBandwidth, formatDatacenter, formatSpecKey, formatSpecValue, formatUpdatedAt, latestIso } from "@/lib/specLabels";
import { ProviderMark } from "./ProviderMark";
import { TableSkeletonRows } from "./SkeletonRows";

interface HistoryStat {
  min_price: number;
  max_price: number;
  events: number;
}

interface CompareRow {
  key: string;
  section: "cost" | "specs" | "network" | "policy";
  label: string;
  values: string[];
  numeric?: Array<number | null>;
  bestMode?: "min" | "max";
}

interface CompareWorkspaceProps {
  locale: SupportedLocale;
  t: Dictionary;
}

const SKIP_SPEC_KEYS = new Set([
  "plan_id",
  "plan_code",
  "product_id",
  "auction_id",
  "package_code",
  "transfer_raw",
  "price_usd",
  "hourly_usd",
  "hourly_eur",
  "setup_fee_unknown",
  "legacy_slug",
  "sku_count",
  "sku_dcs",
  "sku_cycles",
  "updated_at",
  "country_code",
  "city",
  "datacenter_name",
  "location",
  "input_modalities",
]);

const SPEC_ORDER = [
  "vcpu",
  "cpu",
  "cpu_cores",
  "cpu_threads",
  "class",
  "ram_gb",
  "ram_raw",
  "ecc",
  "disk_gb",
  "disk_count",
  "disk_summary",
  "has_nvme",
  "bandwidth_gb",
  "bandwidth_mbps",
  "port_speed_mbps",
  "traffic",
  "specials",
  "gpu_type",
  "num_gpus",
  "vram_gb",
  "interconnect",
  "cloud",
  "spot_price",
  "community_price",
  "secure_price",
  "ondemand_price",
  "context_length",
  "max_output_tokens",
  "input_per_1m",
  "output_per_1m",
  "blended_per_1m",
  "cache_read_1m",
  "cache_write_1m",
  "modality",
  "supports_reasoning",
  "supports_tools",
  "supports_json",
  "quantization",
  "is_open_weight",
  "data_gb",
  "data_label",
  "days",
  "cost_per_gb",
  "operators",
  "speed",
  "ip_route",
  "sms",
  "reloadable",
  "kyc_required",
  "activation_policy",
  "fup",
  "channel_type",
  "tld",
  "registration",
  "renewal",
  "transfer",
  "tco_3yr",
  "special_type",
  "engine",
  "nodes",
  "egress_fee",
  "free_tier",
  "per_tb_monthly",
];

const MAX_IS_BEST_SPECS = new Set(["vcpu", "cpu_cores", "ram_gb", "disk_gb", "bandwidth_gb", "bandwidth_mbps", "port_speed_mbps", "vram_gb", "context_length", "max_output_tokens", "data_gb", "days"]);
const MIN_IS_BEST_SPECS = new Set(["input_per_1m", "output_per_1m", "blended_per_1m", "cache_read_1m", "cost_per_gb", "registration", "renewal", "transfer", "tco_3yr", "spot_price", "community_price", "secure_price"]);

export function CompareWorkspace({ locale, t }: CompareWorkspaceProps) {
  const [offers, setOffers] = useState<OfferDTO[]>([]);
  const [historyStats, setHistoryStats] = useState<Record<string, HistoryStat>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [diffOnly, setDiffOnly] = useState<boolean>(false);
  const [searchQ, setSearchQ] = useState<string>("");
  const [suggestions, setSuggestions] = useState<OfferDTO[]>([]);
  const [presetLoading, setPresetLoading] = useState<string>("");
  const [mdCopied, setMdCopied] = useState<boolean>(false);
  const [linkCopied, setLinkCopied] = useState<boolean>(false);
  const [updatedLabel, setUpdatedLabel] = useState<string>("");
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
      setHistoryStats({});
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const r = await fetch(`/api/v1/compare?ids=${unique.join(",")}`);
      if (!r.ok) return;
      const d = (await r.json()) as { items?: OfferDTO[]; history_stats?: Record<string, HistoryStat> };
      const list = Array.isArray(d.items) ? d.items : [];
      setOffers(list);
      setHistoryStats(d.history_stats || {});
      writeCompareList(
        list.map((o) => ({
          id: o.id,
          title: o.title,
          provider_name: o.provider_name,
          category: o.category,
          priceLabel: `${formatCurrency(o.price_amount, o.currency, o.price_basis === "hour")}${formatCycle(o.price_basis, o.billing_cycle, locale)}`,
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
    setUpdatedLabel(formatUpdatedAt(latestIso(offers.map((o) => o.last_seen_at)), locale));
  }, [offers, locale]);

  useEffect(() => {
    const q = searchQ.trim();
    if (!q) {
      setSuggestions([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const r = await fetch(`/api/v1/offers?q=${encodeURIComponent(q)}&stock=in_stock&group_sku=1&sort=relevance&limit=8`, {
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

  const matrixRows = useMemo<CompareRow[]>(() => {
    if (!offers.length) return [];
    const rows: CompareRow[] = [];
    const hasSetup = offers.some((o) => o.setup_fee > 0);
    const hasHourly = offers.some((o) => o.specs?.hourly_usd > 0 || o.specs?.hourly_eur > 0);
    const hasDomain = offers.some((o) => o.sub_category === "domain");
    const hasVps = offers.some((o) => o.category === "vps");
    const hasLlm = offers.some((o) => o.sub_category === "llm-api");
    const hasEsim = offers.some((o) => o.category === "esim");

    // 1. Pricing & Real Cost
    rows.push(
      {
        key: "_price",
        section: "cost",
        label: t.table.price,
        values: offers.map((o) => `${formatCurrency(o.price_amount, o.currency, o.price_basis === "hour")}${formatCycle(o.price_basis, o.billing_cycle, locale)}`),
        numeric: offers.map((o) => o.category === "vps" ? o.normalized_monthly_usd : (o.normalized_monthly_usd ?? o.price_amount)),
        bestMode: "min",
      },
      {
        key: "_monthly",
        section: "cost",
        label: t.compare.monthlyEq,
        values: offers.map((o) => (o.normalized_monthly_usd != null ? `$${o.normalized_monthly_usd.toFixed(2)}` : "—")),
        numeric: offers.map((o) => o.normalized_monthly_usd),
        bestMode: "min",
      },
    );

    if (hasSetup) {
      rows.push({
        key: "_first_yr",
        section: "cost",
        label: mStr.setupFirstYr,
        values: offers.map((o) => {
          if (o.specs?.setup_fee_unknown) return t.table.unknown;
          if (o.setup_fee > 0 && o.billing_cycle === "monthly") {
            return `${formatCurrency(o.price_amount + o.setup_fee / 12, o.currency)}${mStr.perMo}`;
          }
          return o.billing_cycle === "monthly" ? `${formatCurrency(o.price_amount, o.currency)}${mStr.perMo}` : "—";
        }),
      });
    }

    if (hasHourly) {
      rows.push({
        key: "_hourly",
        section: "cost",
        label: mStr.compareMeta.hourlyRate,
        values: offers.map((o) => {
          const h = o.specs?.hourly_usd ?? o.specs?.hourly_eur;
          return h > 0 ? `${formatCurrency(h, o.specs?.hourly_usd ? "USD" : "EUR", true)}${mStr.perHr}` : "—";
        }),
        numeric: offers.map((o) => (typeof o.specs?.hourly_usd === "number" && o.specs.hourly_usd > 0 ? o.specs.hourly_usd : null)),
        bestMode: "min",
      });
    }

    rows.push(
      {
        key: "_unit",
        section: "cost",
        label: t.table.unitMetric,
        values: offers.map((o) =>
          o.unit_metric_usd != null
            ? `$${o.unit_metric_usd < 0.1 ? o.unit_metric_usd.toFixed(3) : o.unit_metric_usd.toFixed(2)} ${o.unit_metric_label || ""}`.trim()
            : "—",
        ),
        numeric: offers.map((o) => o.unit_metric_usd),
        bestMode: "min",
      },
      {
        key: "_hist_min",
        section: "cost",
        label: mStr.compareMeta.histRange,
        values: offers.map((o) => {
          const st = historyStats[String(o.id)];
          if (!st || st.events <= 0) return mStr.compareMeta.noChanges;
          const lowStr = formatCurrency(st.min_price, o.currency);
          const highStr = formatCurrency(st.max_price, o.currency);
          const rangeStr = Math.abs(st.max_price - st.min_price) > 1e-6 ? `${lowStr} ~ ${highStr}` : lowStr;
          const atLow = o.price_amount <= st.min_price + 1e-6;
          return atLow
            ? `${rangeStr} (${mStr.compareMeta.atLow} · ${st.events} ${mStr.compareMeta.changesUnit})`
            : `${rangeStr} (${st.events} ${mStr.compareMeta.changesUnit})`;
        }),
      },
      {
        key: "_cycle",
        section: "cost",
        label: t.compare.billingCycle,
        values: offers.map((o) => mStr.cycles[o.billing_cycle as keyof typeof mStr.cycles] || o.billing_cycle || "—"),
      },
      {
        key: "_setup",
        section: "cost",
        label: t.compare.setupFee,
        values: offers.map((o) => o.specs?.setup_fee_unknown ? t.table.unknown : formatCurrency(o.setup_fee, o.currency)),
        numeric: offers.map((o) => o.specs?.setup_fee_unknown ? null : o.setup_fee),
        bestMode: "min",
      },
    );

    if (hasDomain) {
      rows.push({
        key: "_renew_ratio",
        section: "cost",
        label: mStr.cols.renewRatio,
        values: offers.map((o) => {
          const reg = typeof o.specs?.registration === "number" ? o.specs.registration : null;
          const ren = typeof o.specs?.renewal === "number" ? o.specs.renewal : null;
          if (reg != null && ren != null && reg > 0) return `${(ren / reg).toFixed(1)}×`;
          return "—";
        }),
        numeric: offers.map((o) => {
          const reg = typeof o.specs?.registration === "number" ? o.specs.registration : null;
          const ren = typeof o.specs?.renewal === "number" ? o.specs.renewal : null;
          return reg != null && ren != null && reg > 0 ? ren / reg : null;
        }),
        bestMode: "min",
      });
    }

    // 2. Core Specs (structured, ordered, "—" when absent)
    const specKeys = new Set<string>();
    for (const o of offers) {
      for (const [k, v] of Object.entries(o.specs || {})) {
        if (SKIP_SPEC_KEYS.has(k)) continue;
        if (v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)) {
          specKeys.add(k);
        }
      }
    }
    const sortedKeys = Array.from(specKeys).sort((a, b) => {
      const ia = SPEC_ORDER.indexOf(a);
      const ib = SPEC_ORDER.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b);
    });

    for (const k of sortedKeys) {
      const isNetworkKey = ["has_ipv4", "ipv6_only", "route", "bandwidth_gb", "bandwidth_mbps", "port_speed_mbps", "traffic", "operators", "speed", "ip_route", "sms", "reloadable", "modality", "supports_reasoning", "supports_tools", "supports_json", "interconnect", "avail_regions"].includes(k);
      rows.push({
        key: `spec_${k}`,
        section: isNetworkKey ? "network" : "specs",
        label: formatSpecKey(k, locale),
        values: offers.map((o) => formatSpecValue(k, o.specs?.[k], locale)),
        numeric:
          MAX_IS_BEST_SPECS.has(k) || MIN_IS_BEST_SPECS.has(k)
            ? offers.map((o) => (typeof o.specs?.[k] === "number" ? o.specs[k] : null))
            : undefined,
        bestMode: MAX_IS_BEST_SPECS.has(k) ? "max" : MIN_IS_BEST_SPECS.has(k) ? "min" : undefined,
      });
    }

    // 3. Network, Region & Status baseline rows
    rows.unshift(
      {
        key: "_provider",
        section: "specs",
        label: t.drawer.provider,
        values: offers.map((o) => o.provider_name),
      },
      {
        key: "_channel",
        section: "specs",
        label: t.table.channel,
        values: offers.map((o) => t.cats[o.category] || o.category.toUpperCase()),
      },
    );

    rows.push(
      {
        key: "_region",
        section: "network",
        label: t.drawer.region,
        values: offers.map((o) => formatDatacenter(o.datacenter, t.regions[o.region] || o.region.toUpperCase(), locale)),
      },
      {
        key: "_stock",
        section: "network",
        label: t.table.stock,
        values: offers.map((o) => stockLabel(o.stock_status)),
      },
      {
        key: "_bw_summary",
        section: "network",
        label: mStr.cols.traffic,
        values: offers.map((o) => {
          const s = o.specs || {};
          return (
            formatBandwidth(
              typeof s.bandwidth_gb === "number" ? s.bandwidth_gb : undefined,
              typeof s.bandwidth_mbps === "number" ? s.bandwidth_mbps : typeof s.port_speed_mbps === "number" ? s.port_speed_mbps : undefined,
              locale,
            ) || (s.traffic ? String(s.traffic) : "—")
          );
        }),
      },
      {
        key: "_last_seen",
        section: "network",
        label: mStr.compareMeta.lastSynced,
        values: offers.map((o) => formatUpdatedAt(o.last_seen_at, locale) || "—"),
      },
    );

    // Drop redundant _bw_summary if all "—"
    if (rows[rows.length - 2]?.values.every((v) => v === "—")) {
      rows.splice(rows.length - 2, 1);
    }

    // 4. Provider Policy & Thresholds ("—" when N/A, showing every policy field present on any compared provider)
    const hasBilling = offers.some((o) => hasProviderPolicyField(o.provider_slug, "billing"));
    const hasRefund = hasVps || offers.some((o) => hasProviderPolicyField(o.provider_slug, "refund"));
    const hasOverage = hasVps || offers.some((o) => hasProviderPolicyField(o.provider_slug, "overage"));
    rows.push(
      {
        key: "pol_payments",
        section: "policy",
        label: getPolicyFieldLabel("payments", locale),
        values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "payments", locale)),
      },
      {
        key: "pol_kyc",
        section: "policy",
        label: getPolicyFieldLabel("kyc", locale),
        values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "kyc", locale)),
      },
    );
    if (hasBilling) {
      rows.push({
        key: "pol_billing",
        section: "policy",
        label: getPolicyFieldLabel("billing", locale),
        values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "billing", locale)),
      });
    }
    if (hasRefund) {
      rows.push({
        key: "pol_refund",
        section: "policy",
        label: getPolicyFieldLabel("refund", locale),
        values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "refund", locale)),
      });
    }
    if (hasOverage) {
      rows.push({
        key: "pol_overage",
        section: "policy",
        label: getPolicyFieldLabel("overage", locale),
        values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "overage", locale)),
      });
    }
    if (hasLlm) {
      rows.push({
        key: "pol_zdr",
        section: "policy",
        label: getPolicyFieldLabel("zdr", locale),
        values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "zdr", locale)),
      });
    }
    if (hasEsim) {
      rows.push({
        key: "pol_hotspot",
        section: "policy",
        label: getPolicyFieldLabel("hotspot", locale),
        values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "hotspot", locale)),
      });
    }
    if (hasDomain) {
      rows.push(
        {
          key: "pol_dns",
          section: "policy",
          label: getPolicyFieldLabel("dnsLock", locale),
          values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "dnsLock", locale)),
        },
        {
          key: "pol_whois",
          section: "policy",
          label: getPolicyFieldLabel("whois", locale),
          values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "whois", locale)),
        },
        {
          key: "pol_email",
          section: "policy",
          label: getPolicyFieldLabel("emailFwd", locale),
          values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "emailFwd", locale)),
        },
      );
    }
    rows.push({
      key: "pol_extras",
      section: "policy",
      label: getPolicyFieldLabel("extras", locale),
      values: offers.map((o) => getProviderPolicyValue(o.provider_slug, "extras", locale)),
    });

    return rows;
  }, [offers, historyStats, t, mStr, locale]);

  const visibleRows = useMemo(() => {
    if (!diffOnly || offers.length < 2) return matrixRows;
    return matrixRows.filter((row) => new Set(row.values).size > 1);
  }, [diffOnly, matrixRows, offers.length]);

  const groupedSections = useMemo(() => {
    const defs: Array<{ id: CompareRow["section"]; title: string }> = [
      { id: "cost", title: mStr.compareMeta.secCost },
      { id: "specs", title: mStr.compareMeta.secSpecs },
      { id: "network", title: mStr.compareMeta.secNetwork },
      { id: "policy", title: mStr.compareMeta.secPolicy },
    ];
    return defs
      .map((sec) => ({ ...sec, rows: visibleRows.filter((r) => r.section === sec.id) }))
      .filter((sec) => sec.rows.length > 0);
  }, [visibleRows, mStr]);

  const isBestCell = (row: CompareRow, idx: number): boolean => {
    if (offers.length < 2 || !row.bestMode || !row.numeric) return false;
    const val = row.numeric[idx];
    if (val == null || !Number.isFinite(val)) return false;
    const nums = row.numeric.filter((n): n is number => n != null && Number.isFinite(n));
    if (nums.length < 2 || new Set(nums).size <= 1) return false;
    const target = row.bestMode === "min" ? Math.min(...nums) : Math.max(...nums);
    return Math.abs(val - target) < 1e-9;
  };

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
    const md = formatCompareMatrixMarkdown(offers, visibleRows, window.location.href, {
      title: `${t.brand} · ${t.compare.title}`,
      fieldCol: t.compare.fieldCol,
      sourcePrefix: mStr.sourcePrefix,
    });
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
      <section className="panel-box" style={{ padding: "16px 18px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <div style={{ position: "relative", width: "100%", maxWidth: "460px" }}>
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
                        <span>{formatCurrency(s.price_amount, s.currency, s.price_basis === "hour")}{formatCycle(s.price_basis, s.billing_cycle, locale)}</span>
                        {already ? <Check size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ display: "flex", gap: "8px", flexWrap: "nowrap", overflowX: "auto", alignItems: "center", minHeight: "32px" }}>
            <span className="update-stamp" style={{ visibility: updatedLabel ? "visible" : "hidden" }}>
              <span className="update-dot" aria-hidden="true" />
              <span>{updatedLabel || "—"}</span>
            </span>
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
        <div className="panel-box" style={{ minHeight: "640px" }}>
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
                          aria-label={`${mStr.compareMeta.removeLabel}: ${o.title}`}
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
                {groupedSections.map((sec) => (
                  <Fragment key={sec.id}>
                    <tr className="compare-section-row">
                      <td colSpan={offers.length + 1}>{sec.title}</td>
                    </tr>
                    {sec.rows.map((row) => {
                      const hasDiff = offers.length >= 2 && new Set(row.values).size > 1;
                      return (
                        <tr key={row.key} className={hasDiff ? "compare-row-diff" : ""}>
                          <td className="mono" style={{ fontSize: "12px", fontWeight: 600, color: "var(--ink-muted)" }}>
                            {row.label}
                          </td>
                          {row.values.map((val, idx) => (
                            <td
                              key={idx}
                              className={`mono${isBestCell(row, idx) ? " compare-best" : ""}`}
                              style={{ fontSize: "12.5px", fontWeight: row.key === "_price" ? 800 : 500, whiteSpace: row.section === "policy" ? "normal" : undefined }}
                            >
                              {val}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
                <tr>
                  <td className="mono" style={{ fontSize: "12px", fontWeight: 600, color: "var(--ink-muted)" }}>
                    {t.compare.officialLink}
                  </td>
                  {offers.map((o) => (
                    <td key={o.id}>
                      <a
                        className="btn-primary btn-compact"
                        href={o.buy_url || o.source_url}
                        target="_blank"
                        rel={o.is_affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
                        data-outbound-buy="1"
                        data-outbound-affiliate={o.is_affiliate ? "1" : "0"}
                        data-outbound-title={o.title}
                        data-outbound-provider={o.provider_name}
                        data-outbound-price={formatCurrency(o.price_amount, o.currency)}
                      >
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
