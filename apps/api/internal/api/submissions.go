package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"strings"
	"time"

	"cloudtape/internal/db"
	"cloudtape/internal/mailer"
	"cloudtape/internal/submit"
)

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return v
		}
	}
	return ""
}

func clientIPFromRequest(r *http.Request) string {
	if cf := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); cf != "" {
		return cf
	}
	if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
		first, _, _ := strings.Cut(xff, ",")
		if s := strings.TrimSpace(first); s != "" {
			return s
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil && host != "" {
		return host
	}
	return r.RemoteAddr
}

func (s *Server) handleMerchantFeedSchema(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "public, max-age=3600")
	writeJSON(w, http.StatusOK, submit.SchemaJSON())
}

func (s *Server) handleSubmissionProbe(w http.ResponseWriter, r *http.Request) {
	var body struct {
		FeedURL  string `json:"feed_url"`
		FeedType string `json:"feed_type"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	feedType := strings.ToLower(strings.TrimSpace(body.FeedType))
	if feedType == "" {
		feedType = "merchant_json"
	}
	if feedType != "merchant_json" && feedType != "public_api" && feedType != "pricing_page" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid feed_type"})
		return
	}
	if _, _, err := s.prober.ValidatePublicHTTPSURL(r.Context(), body.FeedURL); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	res := s.prober.Probe(r.Context(), body.FeedURL, feedType)
	status := http.StatusOK
	if !res.OK {
		status = http.StatusUnprocessableEntity
	}
	writeJSON(w, status, res)
}

func (s *Server) handleSubmissionCreate(w http.ResponseWriter, r *http.Request) {
	ipHash := submit.HashIP(clientIPFromRequest(r))
	if !s.prober.AllowIP(ipHash, time.Now()) {
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": submit.ErrRateLimited.Error()})
		return
	}

	var in submit.SubmissionInput
	r.Body = http.MaxBytesReader(w, r.Body, 32<<10)
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	if err := submit.ValidateInput(&in); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if _, _, err := s.prober.ValidatePublicHTTPSURL(r.Context(), in.WebsiteURL); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "website_url: " + err.Error()})
		return
	}
	if _, _, err := s.prober.ValidatePublicHTTPSURL(r.Context(), in.FeedURL); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "feed_url: " + err.Error()})
		return
	}
	if in.AffiliateProgramURL != "" {
		if _, _, err := s.prober.ValidatePublicHTTPSURL(r.Context(), in.AffiliateProgramURL); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "affiliate_program_url: " + err.Error()})
			return
		}
	}

	probe := s.prober.Probe(r.Context(), in.FeedURL, in.FeedType)
	summaryBytes, _ := json.Marshal(probe)

	subStore, ok := s.store.(SubmissionStore)
	if !ok {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "submissions store unavailable"})
		return
	}
	id, err := subStore.CreateMerchantSubmission(r.Context(), db.MerchantSubmissionRecord{
		ProviderName:        in.ProviderName,
		WebsiteURL:          in.WebsiteURL,
		Category:            in.Category,
		FeedType:            in.FeedType,
		FeedURL:             in.FeedURL,
		ContactEmail:        in.ContactEmail,
		AffiliateProgramURL: in.AffiliateProgramURL,
		Notes:               in.Notes,
		ProbeOK:             probe.OK,
		ProbeOfferCount:     probe.OfferCount,
		ProbeSummaryJSON:    summaryBytes,
		SubmitterIPHash:     ipHash,
	})
	if err != nil {
		s.writeErr(w, http.StatusInternalServerError, err)
		return
	}

	if s.mailClient != nil && s.mailClient.Enabled() {
		payload := mailer.AlertPayload{
			ProviderSlug: fmt.Sprintf("submission-%d", id),
			ProviderName: in.ProviderName,
			Category:     in.Category,
			SourceURL:    in.FeedURL,
			AlertType:    "MERCHANT_SUBMISSION",
			HTTPStatus:   probe.HTTPStatus,
			CurrCount:    probe.OfferCount,
			ErrorMessage: fmt.Sprintf("New merchant submission #%d (%s) from %s; website=%s; probe_ok=%v", id, in.FeedType, in.ContactEmail, in.WebsiteURL, probe.OK),
			RawSnippet:   string(summaryBytes),
			ObservedAt:   time.Now().UTC(),
		}
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
			defer cancel()
			if _, _, mErr := s.mailClient.SendAlert(ctx, payload); mErr != nil && s.logger != nil {
				s.logger.Warn("merchant submission mail notification failed", "submission_id", id, "err", mErr)
			}
		}()
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"id":     id,
		"status": "pending_review",
		"probe":  probe,
	})
}
