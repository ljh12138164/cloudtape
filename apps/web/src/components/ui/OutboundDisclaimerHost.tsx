import { useEffect, useRef, useState } from "react";
import { ExternalLink, ShieldAlert, X } from "lucide-react";
import {
  OUTBOUND_JUMP_EVENT,
  isOutboundDisclaimerSkipped,
  parseOutboundUrl,
  skipOutboundDisclaimerToday,
  type OutboundJumpTarget,
} from "@/lib/outboundDisclaimer";

interface OutboundDisclaimerLabels {
  title: string;
  subtitle: string;
  bullet1: string;
  bullet2: string;
  bullet3: string;
  skipToday: string;
  cancel: string;
  proceed: string;
  invalidLink: string;
  closeAria: string;
}

interface OutboundDisclaimerHostProps {
  labels: OutboundDisclaimerLabels;
}

function trackUmami(event: string, data?: Record<string, string | undefined>) {
  try {
    const u = (window as unknown as { umami?: { track?: (e: string, d?: Record<string, string>) => void } }).umami;
    if (!u?.track) return;
    const clean: Record<string, string> = {};
    if (data) {
      for (const [k, v] of Object.entries(data)) {
        if (v) clean[k] = v;
      }
    }
    u.track(event, Object.keys(clean).length ? clean : undefined);
  } catch {}
}

export function OutboundDisclaimerHost({ labels }: OutboundDisclaimerHostProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [target, setTarget] = useState<OutboundJumpTarget | null>(null);
  const [skipToday, setSkipToday] = useState(false);

  useEffect(() => {
    const onCustomJump = (e: Event) => {
      const detail = (e as CustomEvent<OutboundJumpTarget>).detail;
      if (detail?.url) setTarget(detail);
    };

    const trackDirectAnchor = (el: HTMLAnchorElement, href: string) => {
      const parsedDirect = parseOutboundUrl(href);
      trackUmami("outbound_buy", {
        provider: el.getAttribute("data-outbound-provider") || parsedDirect.host || undefined,
        host: parsedDirect.host || undefined,
        price: el.getAttribute("data-outbound-price") || undefined,
        placement: el.getAttribute("data-outbound-placement") || undefined,
        is_affiliate: el.getAttribute("data-outbound-affiliate") === "1" ? "1" : "0",
      });
    };

    const onDocumentClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      const el = (e.target as HTMLElement | null)?.closest?.("a[data-outbound-buy='1']") as HTMLAnchorElement | null;
      if (!el) return;
      const href = el.getAttribute("href") || "";
      if (!href) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || isOutboundDisclaimerSkipped()) {
        trackDirectAnchor(el, href);
        return;
      }
      e.preventDefault();
      setTarget({
        url: href,
        title: el.getAttribute("data-outbound-title") || el.textContent?.trim() || href,
        provider: el.getAttribute("data-outbound-provider") || undefined,
        price: el.getAttribute("data-outbound-price") || undefined,
        meta: el.getAttribute("data-outbound-meta") || undefined,
        isAffiliate: el.getAttribute("data-outbound-affiliate") === "1",
      });
    };

    const onDocumentAuxClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 1) return;
      const el = (e.target as HTMLElement | null)?.closest?.("a[data-outbound-buy='1']") as HTMLAnchorElement | null;
      if (!el) return;
      const href = el.getAttribute("href") || "";
      if (!href) return;
      trackDirectAnchor(el, href);
    };

    window.addEventListener(OUTBOUND_JUMP_EVENT, onCustomJump);
    document.addEventListener("click", onDocumentClick);
    document.addEventListener("auxclick", onDocumentAuxClick);
    return () => {
      window.removeEventListener(OUTBOUND_JUMP_EVENT, onCustomJump);
      document.removeEventListener("click", onDocumentClick);
      document.removeEventListener("auxclick", onDocumentAuxClick);
    };
  }, []);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (target) {
      setSkipToday(false);
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [target]);

  const parsed = target ? parseOutboundUrl(target.url) : { href: "", host: "" };

  const handleClose = () => setTarget(null);
  const handleConfirm = () => {
    trackUmami("outbound_buy", {
      provider: target?.provider || parsed.host || undefined,
      host: parsed.host || undefined,
      price: target?.price || undefined,
      is_affiliate: target?.isAffiliate ? "1" : "0",
    });
    if (skipToday) skipOutboundDisclaimerToday();
    setTarget(null);
  };

  return (
    <dialog
      ref={dialogRef}
      className="ct-dialog"
      aria-labelledby="ct-jump-risk-title"
      aria-describedby="ct-jump-risk-desc"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      {target && (
        <div className="ct-dialog-inner">
          <div className="ct-dialog-head">
            <div className="ct-dialog-title-group">
              <span className="ct-dialog-icon" aria-hidden="true">
                <ShieldAlert size={18} strokeWidth={2} />
              </span>
              <div>
                <h2 id="ct-jump-risk-title" className="ct-dialog-title">
                  {labels.title}
                </h2>
                <p id="ct-jump-risk-desc" className="ct-dialog-sub">
                  {labels.subtitle}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="ct-dialog-close"
              onClick={handleClose}
              aria-label={labels.closeAria}
            >
              <X size={15} strokeWidth={1.8} />
            </button>
          </div>

          <div className="ct-dialog-card">
            <div className="ct-dialog-card-top">
              <span className="ct-dialog-provider">{target.provider || parsed.host || "External"}</span>
              {parsed.host && <span className="ct-dialog-host mono">{parsed.host}</span>}
            </div>
            <div className="ct-dialog-item-title">{target.title}</div>
            {(target.price || target.meta) && (
              <div className="ct-dialog-meta">
                {target.price && <span className="ct-dialog-price mono">{target.price}</span>}
                {target.meta && <span className="ct-dialog-tag">{target.meta}</span>}
              </div>
            )}
          </div>

          <ul className="ct-dialog-list">
            <li>{labels.bullet1}</li>
            <li>{labels.bullet2}</li>
            <li>{labels.bullet3}</li>
            {target.isAffiliate && (
              <li>
                <strong>Affiliate Disclosure / 返佣披露：</strong> This link may contain a referral parameter that supports CloudTape at no extra cost to you. / 该链接可能包含推广返佣参数，不影响您的实际支付价格。
              </li>
            )}
          </ul>

          <div className="ct-dialog-foot">
            <label className="ct-dialog-skip">
              <input
                type="checkbox"
                checked={skipToday}
                onChange={(e) => setSkipToday(e.target.checked)}
              />
              <span>{labels.skipToday}</span>
            </label>

            <div className="ct-dialog-actions">
              <button type="button" className="btn-ghost btn-compact" onClick={handleClose}>
                {labels.cancel}
              </button>
              {parsed.href ? (
                <a
                  className="btn-primary btn-compact"
                  href={parsed.href}
                  target="_blank"
                  rel={target.isAffiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
                  onClick={handleConfirm}
                >
                  <span>{labels.proceed}</span>
                  <ExternalLink size={12.5} strokeWidth={2} />
                </a>
              ) : (
                <button type="button" className="btn-primary btn-compact" disabled>
                  {labels.invalidLink}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
