export const WATCHLIST_STORAGE_KEY = "cloudtape-watchlist";
export const WATCHLIST_EVENT = "cloudtape-watchlist-change";
export const MAX_WATCHLIST_ITEMS = 30;

export function readWatchlistIds(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is number => typeof x === "number" && Number.isInteger(x) && x > 0).slice(0, MAX_WATCHLIST_ITEMS);
  } catch {
    return [];
  }
}

export function toggleWatchlistId(id: number): number[] {
  if (typeof window === "undefined" || !Number.isInteger(id) || id <= 0) return [];
  const cur = readWatchlistIds();
  const next = cur.includes(id)
    ? cur.filter((x) => x !== id)
    : [id, ...cur].slice(0, MAX_WATCHLIST_ITEMS);
  try {
    window.localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(next));
  } catch {}
  window.dispatchEvent(new CustomEvent(WATCHLIST_EVENT, { detail: next }));
  return next;
}
