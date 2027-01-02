export const OUTBOUND_SKIP_STORAGE_KEY = "cloudtape-jump-skip-day";
export const OUTBOUND_JUMP_EVENT = "cloudtape:outbound-jump";

export interface OutboundJumpTarget {
  url: string;
  title: string;
  provider?: string;
  price?: string;
  meta?: string;
  isAffiliate?: boolean;
}

export function localCalendarDay(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isOutboundDisclaimerSkipped(
  storage: Pick<Storage, "getItem"> | null | undefined = typeof window !== "undefined"
    ? window.localStorage
    : null,
  now: Date = new Date(),
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(OUTBOUND_SKIP_STORAGE_KEY) === localCalendarDay(now);
  } catch {
    return false;
  }
}

export function skipOutboundDisclaimerToday(
  storage: Pick<Storage, "setItem"> | null | undefined = typeof window !== "undefined"
    ? window.localStorage
    : null,
  now: Date = new Date(),
): void {
  if (!storage) return;
  try {
    storage.setItem(OUTBOUND_SKIP_STORAGE_KEY, localCalendarDay(now));
  } catch {
    // Ignore private-browsing quota/security errors.
  }
}

export function parseOutboundUrl(rawUrl: string): { href: string; host: string } {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return { href: "", host: "" };
    return { href: u.href, host: u.host };
  } catch {
    return { href: "", host: "" };
  }
}

export function requestOutboundJump(target: OutboundJumpTarget): void {
  const parsed = parseOutboundUrl(target.url);
  if (!parsed.href) return;
  if (typeof window === "undefined") return;
  if (isOutboundDisclaimerSkipped()) {
    window.open(parsed.href, "_blank", "noopener,noreferrer");
    return;
  }
  window.dispatchEvent(new CustomEvent<OutboundJumpTarget>(OUTBOUND_JUMP_EVENT, { detail: target }));
}
