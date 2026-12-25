import { useEffect, useState } from "react";
import { ArrowRight, Scale, Trash2, X } from "lucide-react";
import { localizePath, type SupportedLocale } from "@/i18n/locales";
import {
  COMPARE_EVENT,
  MAX_COMPARE_ITEMS,
  clearCompareList,
  readCompareList,
  removeCompareId,
  type CompareEntry,
} from "@/lib/compareStore";

interface CompareBarProps {
  locale: SupportedLocale;
  labels: {
    barCount: string;
    barCompare: string;
    barClear: string;
    removeLabel: string;
  };
}

export function CompareBar({ locale, labels }: CompareBarProps) {
  const [items, setItems] = useState<CompareEntry[]>([]);
  const [hiddenOnRoute, setHiddenOnRoute] = useState(false);

  useEffect(() => {
    setHiddenOnRoute(/\/compare\/?$/.test(window.location.pathname));
    setItems(readCompareList());
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<CompareEntry[]>).detail;
      setItems(Array.isArray(detail) ? detail : readCompareList());
    };
    const onStorage = () => setItems(readCompareList());
    window.addEventListener(COMPARE_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(COMPARE_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const visible = !hiddenOnRoute && items.length > 0;

  useEffect(() => {
    document.body.classList.toggle("has-compare-bar", visible);
    const badge = document.getElementById("nav-compare-cnt");
    if (badge) {
      if (items.length > 0) {
        badge.textContent = String(items.length);
        badge.style.display = "inline-flex";
      } else {
        badge.style.display = "none";
      }
    }
    return () => {
      document.body.classList.remove("has-compare-bar");
    };
  }, [visible, items.length]);

  if (!visible) return null;

  const idsParam = items.map((x) => x.id).join(",");
  const compareHref = `${localizePath("/compare", locale)}?ids=${encodeURIComponent(idsParam)}`;

  return (
    <div className="compare-bar" role="region" aria-label={labels.barCompare}>
      <div className="compare-bar-inner">
        <div className="compare-bar-meta">
          <Scale size={15} style={{ color: "var(--accent)", flexShrink: 0 }} aria-hidden="true" />
          <span className="mono" style={{ fontSize: "12px", fontWeight: 700, whiteSpace: "nowrap" }}>
            {labels.barCount} {items.length}/{MAX_COMPARE_ITEMS}
          </span>
        </div>

        <div className="compare-bar-chips">
          {items.map((it) => (
            <span key={it.id} className="compare-chip">
              <span className="compare-chip-title">{it.title}</span>
              <span className="mono" style={{ color: "var(--ink-muted)", fontSize: "11px", whiteSpace: "nowrap", flexShrink: 0 }}>{it.priceLabel}</span>
              <button
                type="button"
                className="compare-chip-x"
                aria-label={`${labels.removeLabel}: ${it.title}`}
                onClick={() => setItems(removeCompareId(it.id))}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>

        <div className="compare-bar-actions">
          <button
            type="button"
            className="btn-ghost btn-compact"
            onClick={() => {
              clearCompareList();
              setItems([]);
            }}
          >
            <Trash2 size={12.5} aria-hidden="true" />
            <span>{labels.barClear}</span>
          </button>
          <a className="btn-primary btn-compact" href={compareHref}>
            <span>{labels.barCompare} ({items.length})</span>
            <ArrowRight size={13} aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
}
