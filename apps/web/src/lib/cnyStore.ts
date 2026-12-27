import { useEffect, useState } from "react";

export const CNY_STORAGE_KEY = "cloudtape-cny";
export const CNY_EVENT = "cloudtape-cny-change";

let cachedFxPromise: Promise<Record<string, number>> | null = null;
let cachedFx: Record<string, number> = { USD: 1, EUR: 1.08, CNY: 0.138, GBP: 1.27, HKD: 0.128 };

export function fetchSharedFxRates(): Promise<Record<string, number>> {
  if (typeof window === "undefined") return Promise.resolve(cachedFx);
  if (!cachedFxPromise) {
    const w = window as Window & { __ctMetaPromise?: Promise<{ fx_rates?: Record<string, number> } | null> };
    const metaP =
      w.__ctMetaPromise ||
      (w.__ctMetaPromise = fetch("/api/v1/meta")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null));
    cachedFxPromise = metaP
      .then((m) => {
        if (m?.fx_rates && typeof m.fx_rates === "object") {
          cachedFx = { ...cachedFx, ...m.fx_rates };
        }
        return cachedFx;
      })
      .catch(() => cachedFx);
  }
  return cachedFxPromise;
}

export function useCnyPreference(defaultOn: boolean, initialFx?: Record<string, number>) {
  const [showCny, setShowCny] = useState<boolean>(defaultOn);
  const [fxRates, setFxRates] = useState<Record<string, number>>(initialFx || cachedFx);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(CNY_STORAGE_KEY);
      if (saved === "1") setShowCny(true);
      else if (saved === "0") setShowCny(false);
    } catch {}
    const onCustom = (e: Event) => {
      const v = (e as CustomEvent<boolean>).detail;
      if (typeof v === "boolean") setShowCny(v);
    };
    window.addEventListener(CNY_EVENT, onCustom);
    return () => window.removeEventListener(CNY_EVENT, onCustom);
  }, []);

  useEffect(() => {
    if (!showCny) return;
    let alive = true;
    void fetchSharedFxRates().then((rates) => {
      if (alive) setFxRates(rates);
    });
    return () => {
      alive = false;
    };
  }, [showCny]);

  const toggleCny = () => {
    setShowCny((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(CNY_STORAGE_KEY, next ? "1" : "0");
      } catch {}
      window.dispatchEvent(new CustomEvent(CNY_EVENT, { detail: next }));
      return next;
    });
  };

  return { showCny, toggleCny, fxRates, setFxRates };
}
