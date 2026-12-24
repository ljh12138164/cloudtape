package mailer

import (
	"context"
	"fmt"
	"html"
	"strings"
	"time"

	"cloudtape/internal/config"
	mail "github.com/wneessen/go-mail"
)

type Mailer struct {
	cfg config.SMTPConfig
}

type AlertPayload struct {
	ProviderSlug string
	ProviderName string
	Category     string
	SourceURL    string
	AlertType    string // FETCH_ERROR | PARSE_ZERO | COUNT_DROP | RECOVERED | TEST
	HTTPStatus   int
	PrevCount    int
	CurrCount    int
	Failures     int
	ErrorMessage string
	RawSnippet   string
	ObservedAt   time.Time
}

func New(cfg config.SMTPConfig) *Mailer {
	return &Mailer{cfg: cfg}
}

func (m *Mailer) Enabled() bool {
	return m.cfg.Enabled && m.cfg.Host != "" && m.cfg.From != "" && len(m.cfg.ToEmails) > 0
}

func (m *Mailer) SendAlert(ctx context.Context, p AlertPayload) (string, string, error) {
	subject, plain, htmlBody := formatAlert(p)
	if !m.Enabled() {
		return subject, plain, fmt.Errorf("smtp alerting disabled or incomplete configuration")
	}

	msg := mail.NewMsg()
	if err := msg.From(m.cfg.From); err != nil {
		return subject, plain, fmt.Errorf("invalid from address: %w", err)
	}
	if err := msg.To(m.cfg.ToEmails...); err != nil {
		return subject, plain, fmt.Errorf("invalid recipient addresses: %w", err)
	}
	msg.Subject(subject)
	msg.SetBodyString(mail.TypeTextPlain, plain)
	msg.AddAlternativeString(mail.TypeTextHTML, htmlBody)

	opts := []mail.Option{
		mail.WithPort(m.cfg.Port),
		mail.WithTimeout(15 * time.Second),
	}
	if m.cfg.Username != "" {
		opts = append(opts,
			mail.WithSMTPAuth(mail.SMTPAuthPlain),
			mail.WithUsername(m.cfg.Username),
			mail.WithPassword(m.cfg.Password),
		)
	}

	switch strings.ToLower(m.cfg.TLSMode) {
	case "ssl", "smtps":
		// QQ Mail / 163 / enterprise mail implicit SSL on port 465
		opts = append(opts, mail.WithSSLPort(false), mail.WithSSL())
	case "starttls":
		// Gmail / generic SMTP on port 587
		opts = append(opts, mail.WithTLSPolicy(mail.TLSMandatory))
	case "none":
		opts = append(opts, mail.WithTLSPolicy(mail.NoTLS))
	default:
		opts = append(opts, mail.WithTLSPolicy(mail.TLSOpportunistic))
	}

	client, err := mail.NewClient(m.cfg.Host, opts...)
	if err != nil {
		return subject, plain, fmt.Errorf("create smtp client: %w", err)
	}
	if err := client.DialAndSendWithContext(ctx, msg); err != nil {
		return subject, plain, fmt.Errorf("smtp send via %s:%d (%s): %w", m.cfg.Host, m.cfg.Port, m.cfg.TLSMode, err)
	}
	return subject, plain, nil
}

func formatAlert(p AlertPayload) (subject, plain, htmlBody string) {
	if p.ObservedAt.IsZero() {
		p.ObservedAt = time.Now().UTC()
	}
	ts := p.ObservedAt.Format("2006-01-02 15:04:05 UTC")

	tag := "ALERT"
	accent := "#E63900"
	switch p.AlertType {
	case "RECOVERED":
		tag = "RECOVERED"
		accent = "#00A859"
	case "TEST":
		tag = "TEST"
		accent = "#0047FF"
	}

	subject = fmt.Sprintf("[CloudTape %s] %s (%s) — %s", tag, p.ProviderName, p.Category, p.AlertType)

	plain = fmt.Sprintf(
		"CloudTape Collector Monitor\n"+
			"====================================\n"+
			"Status:        %s\n"+
			"Provider:      %s (%s / %s)\n"+
			"Source URL:    %s\n"+
			"HTTP Status:   %d\n"+
			"Offers Count:  prev=%d -> curr=%d\n"+
			"Failures:      %d consecutive\n"+
			"Observed At:   %s\n"+
			"Error Detail:  %s\n"+
			"------------------------------------\n"+
			"Response Snippet:\n%s\n",
		p.AlertType, p.ProviderName, p.ProviderSlug, p.Category,
		p.SourceURL, p.HTTPStatus, p.PrevCount, p.CurrCount,
		p.Failures, ts, p.ErrorMessage, p.RawSnippet,
	)

	htmlBody = fmt.Sprintf(`<!doctype html>
<html><body style="font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;background:#F4F5F7;color:#111318;padding:24px;">
<div style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #111318;">
  <div style="background:#111318;color:#FFFFFF;padding:14px 20px;font-weight:700;letter-spacing:0.06em;">
    CLOUDTAPE // MONITOR <span style="background:%s;color:#FFFFFF;padding:2px 8px;margin-left:8px;font-size:12px;">%s</span>
  </div>
  <div style="padding:20px;">
    <table style="width:100%%;border-collapse:collapse;font-size:14px;">
      <tr><td style="padding:6px 0;color:#555;width:130px;">Provider</td><td style="padding:6px 0;font-weight:600;">%s (%s / %s)</td></tr>
      <tr><td style="padding:6px 0;color:#555;">Source URL</td><td style="padding:6px 0;word-break:break-all;">%s</td></tr>
      <tr><td style="padding:6px 0;color:#555;">HTTP Status</td><td style="padding:6px 0;font-family:monospace;">%d</td></tr>
      <tr><td style="padding:6px 0;color:#555;">Offer Count</td><td style="padding:6px 0;font-family:monospace;">prev %d &rarr; curr %d</td></tr>
      <tr><td style="padding:6px 0;color:#555;">Consecutive</td><td style="padding:6px 0;font-family:monospace;">%d</td></tr>
      <tr><td style="padding:6px 0;color:#555;">Observed</td><td style="padding:6px 0;font-family:monospace;">%s</td></tr>
      <tr><td style="padding:6px 0;color:#555;">Detail</td><td style="padding:6px 0;color:#E63900;font-weight:600;">%s</td></tr>
    </table>
    <div style="margin-top:16px;padding:12px;background:#F4F5F7;border:1px solid #D0D4DC;font-family:monospace;font-size:12px;white-space:pre-wrap;word-break:break-all;">%s</div>
  </div>
</div>
</body></html>`,
		accent, html.EscapeString(p.AlertType),
		html.EscapeString(p.ProviderName), html.EscapeString(p.ProviderSlug), html.EscapeString(p.Category),
		html.EscapeString(p.SourceURL), p.HTTPStatus, p.PrevCount, p.CurrCount,
		p.Failures, html.EscapeString(ts), html.EscapeString(p.ErrorMessage), html.EscapeString(p.RawSnippet),
	)
	return subject, plain, htmlBody
}
