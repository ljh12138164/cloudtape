package scheduler

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/db"
	"cloudtape/internal/mailer"
	"cloudtape/internal/model"
)

type Connector interface {
	Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error)
}

type FXFetcher func(ctx context.Context) (map[string]float64, string, error)

const (
	restockRecheckDelay    = 75 * time.Second
	restockRecheckCooldown = 5 * time.Minute
)

// Scheduler enforces strictly serial execution (MaxConcurrency=1 by default)
// with inter-connector cooldown and staggered boot offsets so 2C2G load stays flat.
type Scheduler struct {
	cfg        *config.Config
	store      *db.Store
	mailer     *mailer.Mailer
	connectors map[string]Connector
	fxFetcher  FXFetcher
	logger     *slog.Logger

	mu              sync.Mutex
	dueAt           map[string]time.Time
	running         map[string]bool
	fastRecheck     map[string]bool
	lastFastRecheck map[string]time.Time
	failStreak      map[string]int
	lastFX          time.Time
}

func New(cfg *config.Config, store *db.Store, m *mailer.Mailer, conns map[string]Connector, fx FXFetcher, logger *slog.Logger) *Scheduler {
	due := make(map[string]time.Time, len(cfg.Sources))
	now := time.Now().UTC()
	for _, src := range cfg.Sources {
		if !src.Enabled {
			continue
		}
		due[src.Slug] = now.Add(cfg.BootDelay + time.Duration(src.StaggerSeconds)*time.Second)
	}
	return &Scheduler{
		cfg:             cfg,
		store:           store,
		mailer:          m,
		connectors:      conns,
		fxFetcher:       fx,
		logger:          logger,
		dueAt:           due,
		running:         make(map[string]bool),
		fastRecheck:     make(map[string]bool),
		lastFastRecheck: make(map[string]time.Time),
		failStreak:      make(map[string]int),
	}
}

// Start runs the single serial worker loop until ctx is canceled.
func (s *Scheduler) Start(ctx context.Context) {
	s.logger.Info("serial staggered scheduler started",
		"max_concurrency", s.cfg.MaxConcurrency,
		"gap_seconds", int(s.cfg.GapBetweenJobs.Seconds()),
		"sources", len(s.cfg.Sources),
	)

	ticker := time.NewTicker(1 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			s.logger.Info("scheduler stopping")
			return
		case now := <-ticker.C:
			if s.fxFetcher != nil && time.Since(s.lastFX) > 12*time.Hour {
				s.refreshFX(ctx)
			}

			src, ok := s.popNextDue(now.UTC())
			if !ok {
				continue
			}

			// Strictly serial: execute one connector completely, then sleep GapBetweenJobs
			s.runSingle(ctx, src)

			select {
			case <-ctx.Done():
				return
			case <-time.After(s.cfg.GapBetweenJobs):
			}
		}
	}
}

// RunOnce executes either one named provider or all enabled providers strictly serially with gap pauses.
func (s *Scheduler) RunOnce(ctx context.Context, filterProvider string) error {
	if s.fxFetcher != nil {
		s.refreshFX(ctx)
	}
	ran := 0
	for _, src := range s.cfg.Sources {
		if !src.Enabled {
			continue
		}
		if filterProvider != "" && src.Slug != filterProvider {
			continue
		}
		if ran > 0 {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(s.cfg.GapBetweenJobs):
			}
		}
		s.runSingle(ctx, src)
		ran++
	}
	if filterProvider != "" && ran == 0 {
		return fmt.Errorf("provider %q not found or disabled in providers.yaml", filterProvider)
	}
	return nil
}

func (s *Scheduler) refreshFX(ctx context.Context) {
	rates, source, err := s.fxFetcher(ctx)
	if err != nil {
		s.logger.Warn("fx refresh failed; keeping cached rates", "error", err)
		return
	}
	if err := s.store.UpsertFXRates(ctx, rates, source); err != nil {
		s.logger.Warn("fx persist failed", "error", err)
		return
	}
	s.lastFX = time.Now().UTC()
	s.logger.Info("fx rates updated", "source", source, "count", len(rates))
}

func (s *Scheduler) popNextDue(now time.Time) (config.SourceConfig, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	var chosen config.SourceConfig
	var earliest time.Time
	chosenFast := false
	found := false

	for _, src := range s.cfg.Sources {
		if !src.Enabled || s.running[src.Slug] {
			continue
		}
		due, ok := s.dueAt[src.Slug]
		if !ok || due.After(now) {
			continue
		}
		isFast := s.fastRecheck[src.Slug]
		better := !found ||
			(isFast && !chosenFast) ||
			(isFast == chosenFast && src.IntervalMinutes < chosen.IntervalMinutes) ||
			(isFast == chosenFast && src.IntervalMinutes == chosen.IntervalMinutes && due.Before(earliest))
		if better {
			chosen = src
			earliest = due
			chosenFast = isFast
			found = true
		}
	}
	if !found {
		return config.SourceConfig{}, false
	}
	s.running[chosen.Slug] = true
	return chosen, true
}

func (s *Scheduler) computeNextDelay(src config.SourceConfig, pendingRestocks int, now time.Time) (time.Duration, bool) {
	normal := time.Duration(src.IntervalMinutes) * time.Minute
	if pendingRestocks <= 0 || src.Ephemeral || normal <= restockRecheckDelay {
		return normal, false
	}
	s.mu.Lock()
	last := s.lastFastRecheck[src.Slug]
	if !last.IsZero() && now.Sub(last) < restockRecheckCooldown {
		s.mu.Unlock()
		return normal, false
	}
	s.lastFastRecheck[src.Slug] = now
	s.mu.Unlock()
	return restockRecheckDelay, true
}

func fetchCatalog(ctx context.Context, conn Connector, src config.SourceConfig) (*model.FetchResult, error) {
	timeout := 45 * time.Second
	switch src.Connector {
	case "ovh_eco":
		// OVH's full Eco catalog requires several serial pages. Keep each HTTP request capped at 45s.
		timeout = 90 * time.Second
	case "airalo":
		// Expanded serial country + regional eSIM catalog via relay.
		timeout = 75 * time.Second
	case "porkbun":
		// Porkbun pricing endpoint has ~10-15s TTFB; allow one fast-fail + retry cycle.
		timeout = 60 * time.Second
	}
	runCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	return conn.Fetch(runCtx, src)
}

// computeFailureDelay schedules bounded retries for transient errors so long-interval
// providers (e.g. 12h Porkbun) recover within minutes instead of staying stale all day.
// Rate-limited or forbidden responses always keep the full normal interval.
func computeFailureDelay(src config.SourceConfig, consecutiveFailures int, httpCode int) time.Duration {
	normal := time.Duration(src.IntervalMinutes) * time.Minute
	if httpCode == http.StatusForbidden || httpCode == http.StatusTooManyRequests {
		return normal
	}
	if consecutiveFailures < 1 {
		consecutiveFailures = 1
	}
	shift := min(consecutiveFailures-1, 4)
	retry := (5 * time.Minute) << shift
	if retry > time.Hour {
		retry = time.Hour
	}
	if normal > 0 && normal < retry {
		return normal
	}
	return retry
}

func (s *Scheduler) nextFailureAttempt(slug string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.failStreak[slug] + 1
}

func (s *Scheduler) setFailStreak(slug string, n int) {
	s.mu.Lock()
	s.failStreak[slug] = n
	s.mu.Unlock()
}

func (s *Scheduler) runSingle(ctx context.Context, src config.SourceConfig) {
	nextRun := time.Now().UTC().Add(time.Duration(src.IntervalMinutes) * time.Minute)
	nextIsFast := false
	defer func() {
		s.mu.Lock()
		delete(s.running, src.Slug)
		s.dueAt[src.Slug] = nextRun
		if nextIsFast {
			s.fastRecheck[src.Slug] = true
		} else {
			delete(s.fastRecheck, src.Slug)
		}
		s.mu.Unlock()
	}()

	conn, ok := s.connectors[src.Connector]
	if !ok {
		s.logger.Error("connector not registered", "provider", src.Slug, "connector", src.Connector)
		return
	}

	started := time.Now().UTC()
	nextRun = started.Add(time.Duration(src.IntervalMinutes) * time.Minute)

	s.logger.Info("collecting source (serial)", "provider", src.Slug, "category", src.Category, "relay", src.Relay)
	res, err := fetchCatalog(ctx, conn, src)
	finished := time.Now().UTC()
	durMS := int(finished.Sub(started).Milliseconds())

	if err != nil {
		httpCode := 0
		snippet := ""
		if res != nil {
			httpCode = res.HTTPStatus
			snippet = res.RawSnippet
		}
		attempt := s.nextFailureAttempt(src.Slug)
		nextRun = finished.Add(computeFailureDelay(src, attempt, httpCode))
		run := model.ScanRun{
			ProviderSlug: src.Slug,
			StartedAt:    started,
			FinishedAt:   &finished,
			DurationMS:   durMS,
			Status:       "error",
			HTTPStatus:   httpCode,
			ErrorCode:    "FETCH_ERROR",
			ErrorMessage: err.Error(),
		}
		_, failures, _ := s.store.RecordScanRun(ctx, run, nextRun)
		if failures > 0 {
			s.setFailStreak(src.Slug, failures)
			nextRun = finished.Add(computeFailureDelay(src, failures, httpCode))
		} else {
			s.setFailStreak(src.Slug, attempt)
		}
		s.logger.Warn("source fetch failed", "provider", src.Slug, "http", httpCode, "failures", failures, "next_retry", nextRun.Sub(finished), "error", err)
		s.maybeNotifyFailure(ctx, src, "FETCH_ERROR", httpCode, 0, 0, failures, err.Error(), snippet)
		return
	}

	fx, _ := s.store.GetFXRates(ctx)
	rec, err := s.store.ReconcileSnapshot(ctx, src, res.Offers, res.SourceVersion, fx)
	if err != nil {
		run := model.ScanRun{
			ProviderSlug: src.Slug,
			StartedAt:    started,
			FinishedAt:   &finished,
			DurationMS:   durMS,
			Status:       "error",
			HTTPStatus:   res.HTTPStatus,
			ErrorCode:    "DB_ERROR",
			ErrorMessage: err.Error(),
		}
		_, failures, _ := s.store.RecordScanRun(ctx, run, nextRun)
		s.logger.Error("snapshot reconcile failed", "provider", src.Slug, "error", err)
		s.maybeNotifyFailure(ctx, src, "DB_ERROR", res.HTTPStatus, 0, len(res.Offers), failures, err.Error(), res.RawSnippet)
		return
	}

	if rec.Guarded {
		s.saveFailedSnippet(src.Slug, res.RawSnippet)
		alertType := "COUNT_DROP"
		if rec.FetchedCount == 0 {
			alertType = "PARSE_ZERO"
		}
		run := model.ScanRun{
			ProviderSlug:  src.Slug,
			StartedAt:     started,
			FinishedAt:    &finished,
			DurationMS:    durMS,
			Status:        "guarded",
			HTTPStatus:    res.HTTPStatus,
			FetchedCount:  rec.FetchedCount,
			SourceVersion: res.SourceVersion,
			ErrorCode:     alertType,
			ErrorMessage:  rec.GuardReason,
		}
		_, failures, _ := s.store.RecordScanRun(ctx, run, nextRun)
		s.logger.Warn("contract guard blocked snapshot overwrite", "provider", src.Slug, "reason", rec.GuardReason)
		s.maybeNotifyFailure(ctx, src, alertType, res.HTTPStatus, rec.PreviousCount, rec.FetchedCount, failures, rec.GuardReason, res.RawSnippet)
		return
	}

	delay, fast := s.computeNextDelay(src, rec.PendingRestockCount, finished)
	nextRun = finished.Add(delay)
	nextIsFast = fast

	run := model.ScanRun{
		ProviderSlug:  src.Slug,
		StartedAt:     started,
		FinishedAt:    &finished,
		DurationMS:    durMS,
		Status:        "ok",
		HTTPStatus:    res.HTTPStatus,
		FetchedCount:  rec.FetchedCount,
		InStockCount:  rec.InStockCount,
		ChangesCount:  rec.ChangesCount,
		SourceVersion: res.SourceVersion,
	}
	prevFailures, _, _ := s.store.RecordScanRun(ctx, run, nextRun)
	s.setFailStreak(src.Slug, 0)
	s.logger.Info("source collected",
		"provider", src.Slug,
		"category", src.Category,
		"fetched", rec.FetchedCount,
		"in_stock", rec.InStockCount,
		"changes", rec.ChangesCount,
		"pending_restocks", rec.PendingRestockCount,
		"fast_recheck", fast,
		"ms", durMS,
	)

	// Send recovery email if previously alerted
	if prevFailures >= s.cfg.SMTP.FailureThreshold && s.mailer != nil && s.mailer.Enabled() {
		subject, body, sendErr := s.mailer.SendAlert(ctx, mailer.AlertPayload{
			ProviderSlug: src.Slug,
			ProviderName: src.Name,
			Category:     src.Category,
			SourceURL:    src.SourceURL,
			AlertType:    "RECOVERED",
			HTTPStatus:   res.HTTPStatus,
			PrevCount:    rec.PreviousCount,
			CurrCount:    rec.FetchedCount,
			Failures:     0,
			ErrorMessage: "Source collection recovered and snapshot refreshed.",
			ObservedAt:   finished,
		})
		errStr := ""
		if sendErr != nil {
			errStr = sendErr.Error()
		}
		s.store.RecordAlertEvent(ctx, src.Slug, "RECOVERED", "info", subject, body, sendErr == nil, errStr)
	}
}

func (s *Scheduler) maybeNotifyFailure(ctx context.Context, src config.SourceConfig, alertType string, httpCode, prevCount, currCount, failures int, errMsg, snippet string) {
	if failures < s.cfg.SMTP.FailureThreshold {
		return
	}
	if !s.store.ShouldSendAlert(ctx, src.Slug, alertType, s.cfg.SMTP.CooldownHours) {
		return
	}
	if s.mailer == nil || !s.mailer.Enabled() {
		return
	}
	subject, body, sendErr := s.mailer.SendAlert(ctx, mailer.AlertPayload{
		ProviderSlug: src.Slug,
		ProviderName: src.Name,
		Category:     src.Category,
		SourceURL:    src.SourceURL,
		AlertType:    alertType,
		HTTPStatus:   httpCode,
		PrevCount:    prevCount,
		CurrCount:    currCount,
		Failures:     failures,
		ErrorMessage: errMsg,
		RawSnippet:   snippet,
		ObservedAt:   time.Now().UTC(),
	})
	errStr := ""
	if sendErr != nil {
		errStr = sendErr.Error()
		s.logger.Warn("alert email failed", "provider", src.Slug, "error", sendErr)
	} else {
		s.logger.Info("alert email dispatched", "provider", src.Slug, "type", alertType)
	}
	s.store.RecordAlertEvent(ctx, src.Slug, alertType, "error", subject, body, sendErr == nil, errStr)
}

func (s *Scheduler) saveFailedSnippet(slug, snippet string) {
	if snippet == "" || s.cfg.FailedSnapshotDir == "" {
		return
	}
	if err := os.MkdirAll(s.cfg.FailedSnapshotDir, 0o755); err != nil {
		return
	}
	_ = os.WriteFile(filepath.Join(s.cfg.FailedSnapshotDir, slug+".latest.txt"), []byte(snippet), 0o644)
}
