import { useRef, useState } from "react";
import { CheckCircle2, PlusCircle, RefreshCw, X } from "lucide-react";
import type { SupportedLocale } from "@/i18n/locales";

interface ProbeResponse {
  ok: boolean;
  http_status?: number;
  offer_count?: number;
  sample_titles?: string[];
  warnings?: string[];
  error?: string;
}

export function SubmitProviderDialog({ locale }: { locale: SupportedLocale }) {
  const isZh = locale === "zh";
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [providerName, setProviderName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [category, setCategory] = useState<"vps" | "ai" | "esim" | "cloud">("vps");
  const [feedType, setFeedType] = useState<"merchant_json" | "public_api" | "pricing_page">("merchant_json");
  const [feedUrl, setFeedUrl] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [affiliateUrl, setAffiliateUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [probing, setProbing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [probeRes, setProbeRes] = useState<ProbeResponse | null>(null);
  const [submitMsg, setSubmitMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const openModal = () => {
    setProbeRes(null);
    setSubmitMsg(null);
    dialogRef.current?.showModal();
  };
  const closeModal = () => {
    dialogRef.current?.close();
    triggerRef.current?.focus();
  };

  const runProbe = async () => {
    if (probing || submitting || !feedUrl.trim()) return;
    setProbing(true);
    setProbeRes(null);
    try {
      const resp = await fetch("/api/v1/submissions/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feed_url: feedUrl.trim(), feed_type: feedType }),
      });
      const data = (await resp.json()) as ProbeResponse;
      setProbeRes(data);
    } catch {
      setProbeRes({ ok: false, error: isZh ? "网络请求失败，请检查链接后重试" : "Network error. Check the URL and retry." });
    } finally {
      setProbing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || probing) return;
    setSubmitting(true);
    setSubmitMsg(null);
    try {
      const resp = await fetch("/api/v1/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider_name: providerName.trim(),
          website_url: websiteUrl.trim(),
          category,
          feed_type: feedType,
          feed_url: feedUrl.trim(),
          contact_email: contactEmail.trim(),
          affiliate_program_url: affiliateUrl.trim(),
          notes: notes.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setSubmitMsg({ ok: false, text: data?.error || (isZh ? "提交失败，请检查输入项" : "Submission failed. Check your fields and retry.") });
      } else {
        setProbeRes(data.probe ?? null);
        setSubmitMsg({
          ok: true,
          text: isZh
            ? `已收到提交 (#${data.id})，当前状态：待人工审核（审核通过后自动接入定时抓取）。`
            : `Submission #${data.id} received (status: pending_review). It will be reviewed before indexing.`,
        });
        setProviderName("");
        setWebsiteUrl("");
        setFeedUrl("");
        setContactEmail("");
        setAffiliateUrl("");
        setNotes("");
      }
    } catch {
      setSubmitMsg({ ok: false, text: isZh ? "网络请求失败，请稍后重试" : "Network error. Please retry." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button ref={triggerRef} type="button" className="btn-primary btn-compact" onClick={openModal}>
        <PlusCircle size={13.5} strokeWidth={2} aria-hidden="true" />
        <span>{isZh ? "商家自助提交" : "Submit Provider"}</span>
      </button>

      <dialog
        ref={dialogRef}
        className="ct-dialog"
        aria-labelledby="ct-submit-provider-title"
        onClose={() => triggerRef.current?.focus()}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeModal();
        }}
      >
        <div className="ct-dialog-inner" style={{ maxWidth: "560px" }}>
          <div className="ct-dialog-head">
            <div>
              <h2 id="ct-submit-provider-title" className="ct-dialog-title">
                {isZh ? "商家 / 数据源自助提交" : "Submit a Provider / Pricing Feed"}
              </h2>
              <p className="ct-dialog-sub">
                {isZh
                  ? "支持开放 merchant-json 标准或免鉴权公开价格接口；所有提交均需人工审核后上线。"
                  : "Submit an open merchant-json feed or zero-auth public pricing API. All entries enter pending_review."}
              </p>
            </div>
            <button type="button" className="ct-dialog-close" onClick={closeModal} aria-label={isZh ? "关闭弹窗" : "Close dialog"}>
              <X size={15} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSubmit} style={{ display: "grid", gap: "10px", marginTop: "8px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                <span>{isZh ? "厂商名称 *" : "Provider Name *"}</span>
                <input required name="provider_name" autoComplete="organization" className="ct-input" value={providerName} onChange={(e) => setProviderName(e.target.value)} placeholder="Example Cloud…" />
              </label>
              <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                <span>{isZh ? "分类 *" : "Category *"}</span>
                <select name="category" className="ct-input" value={category} onChange={(e) => setCategory(e.target.value as "vps" | "ai" | "esim" | "cloud")}>
                  <option value="vps">VPS / Dedicated</option>
                  <option value="ai">AI GPU & Inference API</option>
                  <option value="esim">Global eSIM</option>
                  <option value="cloud">Domains & Cloud Infra</option>
                </select>
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                <span>{isZh ? "官网 HTTPS 链接 *" : "Website HTTPS URL *"}</span>
                <input required name="website_url" type="url" autoComplete="url" spellCheck={false} className="ct-input" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} placeholder="https://example.com" />
              </label>
              <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                <span>{isZh ? "联系邮箱 *" : "Contact Email *"}</span>
                <input required name="contact_email" type="email" autoComplete="email" spellCheck={false} className="ct-input" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="ops@example.com" />
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: "8px" }}>
              <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                <span>{isZh ? "数据格式 *" : "Feed Type *"}</span>
                <select
                  name="feed_type"
                  className="ct-input"
                  value={feedType}
                  onChange={(e) => {
                    setFeedType(e.target.value as "merchant_json" | "public_api" | "pricing_page");
                    setProbeRes(null);
                  }}
                >
                  <option value="merchant_json">merchant-json v1</option>
                  <option value="public_api">Public JSON API</option>
                  <option value="pricing_page">Pricing Page / MD</option>
                </select>
              </label>
              <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
                <span>
                  {isZh ? "公开价格 Feed URL (HTTPS) *" : "Public Feed HTTPS URL *"}{" "}
                  <a href="/api/v1/merchant-feed-schema.json" target="_blank" rel="noreferrer" style={{ textDecoration: "underline", fontSize: "11px" }}>
                    {isZh ? "查看 JSON Schema" : "JSON Schema"}
                  </a>
                </span>
                <div style={{ display: "flex", gap: "6px" }}>
                  <input
                    required
                    name="feed_url"
                    type="url"
                    autoComplete="off"
                    spellCheck={false}
                    className="ct-input"
                    style={{ flex: 1 }}
                    value={feedUrl}
                    onChange={(e) => {
                      setFeedUrl(e.target.value);
                      setProbeRes(null);
                    }}
                    placeholder="https://example.com/cloudtape-feed.json"
                  />
                  <button type="button" className="btn-ghost btn-compact" disabled={probing || submitting || !feedUrl.trim()} onClick={runProbe}>
                    <RefreshCw size={12} className={probing ? "animate-spin" : ""} aria-hidden="true" />
                    <span>{probing ? (isZh ? "探测中…" : "Probing…") : isZh ? "测试抓取" : "Test Probe"}</span>
                  </button>
                </div>
              </label>
            </div>

            <div aria-live="polite">
              {probeRes && (
                <div
                  role={probeRes.ok ? "status" : "alert"}
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--radius)",
                    fontSize: "12px",
                    border: `1px solid ${probeRes.ok ? "var(--stock-in-dot)" : "var(--stock-drop)"}`,
                    background: "var(--bg-canvas)",
                  }}
                >
                  {probeRes.ok ? (
                    <div>
                      <CheckCircle2 size={13} aria-hidden="true" style={{ display: "inline", marginRight: "5px", verticalAlign: "-2px" }} />
                      {isZh
                        ? `探测成功 (HTTP ${probeRes.http_status})，解析有效商品数：${probeRes.offer_count ?? 0}`
                        : `Probe OK (HTTP ${probeRes.http_status}), valid offers: ${probeRes.offer_count ?? 0}`}
                      {probeRes.sample_titles?.length ? (
                        <div className="mono" style={{ marginTop: "4px", fontSize: "11px", color: "var(--ink-muted)" }}>
                          {probeRes.sample_titles.join(" · ")}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <span style={{ color: "var(--stock-drop)" }}>{probeRes.error || "Probe failed"}</span>
                  )}
                </div>
              )}
            </div>

            <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
              <span>{isZh ? "官方返佣计划链接（可选）" : "Affiliate Program URL (Optional)"}</span>
              <input name="affiliate_program_url" type="url" autoComplete="off" spellCheck={false} className="ct-input" value={affiliateUrl} onChange={(e) => setAffiliateUrl(e.target.value)} placeholder="https://example.com/affiliates" />
            </label>

            <label style={{ display: "grid", gap: "4px", fontSize: "12px" }}>
              <span>{isZh ? "备注（机房/计费说明）" : "Notes"}</span>
              <textarea name="notes" rows={2} className="ct-input" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>

            <div aria-live="polite">
              {submitMsg && (
                <div role={submitMsg.ok ? "status" : "alert"} style={{ fontSize: "12px", color: submitMsg.ok ? "var(--stock-in-dot)" : "var(--stock-drop)" }}>
                  {submitMsg.text}
                </div>
              )}
            </div>

            <div className="ct-dialog-actions" style={{ justifyContent: "flex-end", marginTop: "4px" }}>
              <button type="button" className="btn-ghost btn-compact" onClick={closeModal}>
                {isZh ? "关闭" : "Close"}
              </button>
              <button type="submit" className="btn-primary btn-compact" disabled={submitting || probing}>
                {submitting ? (isZh ? "提交中…" : "Submitting…") : isZh ? "提交审核" : "Submit for Review"}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
