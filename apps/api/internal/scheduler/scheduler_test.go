package scheduler

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"
	"testing/synctest"
	"time"

	"cloudtape/internal/config"
	"cloudtape/internal/model"
)

func TestPopNextDuePrioritizesFastRecheckAndShorterIntervals(t *testing.T) {
	cfg := &config.Config{
		Sources: []config.SourceConfig{
			{Slug: "porkbun", IntervalMinutes: 720, Enabled: true},
			{Slug: "bandwagonhost", IntervalMinutes: 10, Enabled: true},
			{Slug: "ovh_eco", IntervalMinutes: 20, Enabled: true},
			{Slug: "hetzner_auction", IntervalMinutes: 5, Enabled: true},
		},
	}
	s := New(cfg, nil, nil, nil, nil, slog.New(slog.NewTextHandler(io.Discard, nil)))
	now := time.Now().UTC()
	// All 4 are overdue, with porkbun overdue the longest
	s.dueAt["porkbun"] = now.Add(-10 * time.Minute)
	s.dueAt["ovh_eco"] = now.Add(-2 * time.Minute)
	s.dueAt["bandwagonhost"] = now.Add(-1 * time.Minute)
	s.dueAt["hetzner_auction"] = now.Add(-30 * time.Second)
	s.fastRecheck["ovh_eco"] = true

	// 1st pick: fast restock recheck wins over everything else
	got, ok := s.popNextDue(now)
	if !ok || got.Slug != "ovh_eco" {
		t.Fatalf("expected fast-recheck ovh_eco first, got %q (ok=%v)", got.Slug, ok)
	}
	delete(s.running, got.Slug)
	delete(s.fastRecheck, got.Slug)
	s.dueAt[got.Slug] = now.Add(20 * time.Minute)

	// 2nd pick: shortest interval (hetzner_auction, 5m) beats porkbun (720m) even though porkbun was earlier
	got, ok = s.popNextDue(now)
	if !ok || got.Slug != "hetzner_auction" {
		t.Fatalf("expected hetzner_auction (5m) next, got %q (ok=%v)", got.Slug, ok)
	}
	delete(s.running, got.Slug)
	s.dueAt[got.Slug] = now.Add(5 * time.Minute)

	// 3rd pick: bandwagonhost (10m)
	got, ok = s.popNextDue(now)
	if !ok || got.Slug != "bandwagonhost" {
		t.Fatalf("expected bandwagonhost (10m) next, got %q (ok=%v)", got.Slug, ok)
	}
	delete(s.running, got.Slug)
	s.dueAt[got.Slug] = now.Add(10 * time.Minute)

	// 4th pick: porkbun (720m) is never starved once shorter intervals reschedule into the future
	got, ok = s.popNextDue(now)
	if !ok || got.Slug != "porkbun" {
		t.Fatalf("expected porkbun (720m) last, got %q (ok=%v)", got.Slug, ok)
	}
}

func TestComputeNextDelayRestockFastRecheckAndCooldown(t *testing.T) {
	src := config.SourceConfig{Slug: "bandwagonhost", IntervalMinutes: 10, Enabled: true}
	ephemeral := config.SourceConfig{Slug: "hetzner_auction", IntervalMinutes: 5, Ephemeral: true, Enabled: true}
	s := New(&config.Config{Sources: []config.SourceConfig{src, ephemeral}}, nil, nil, nil, nil, slog.New(slog.NewTextHandler(io.Discard, nil)))
	t0 := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC)

	// Normal run without pending restocks -> regular interval
	if d, fast := s.computeNextDelay(src, 0, t0); fast || d != 10*time.Minute {
		t.Fatalf("expected 10m normal delay, got %v (fast=%v)", d, fast)
	}
	// Ephemeral sources never trigger fast recheck
	if d, fast := s.computeNextDelay(ephemeral, 2, t0); fast || d != 5*time.Minute {
		t.Fatalf("expected 5m delay for ephemeral source, got %v (fast=%v)", d, fast)
	}
	// First pending restock -> 75s fast recheck
	if d, fast := s.computeNextDelay(src, 1, t0); !fast || d != restockRecheckDelay {
		t.Fatalf("expected %v fast recheck, got %v (fast=%v)", restockRecheckDelay, d, fast)
	}
	// Another pending restock 75s later -> cooldown suppresses repeat fast loop
	if d, fast := s.computeNextDelay(src, 1, t0.Add(restockRecheckDelay)); fast || d != 10*time.Minute {
		t.Fatalf("expected cooldown to revert to 10m, got %v (fast=%v)", d, fast)
	}
	// After 5m cooldown expires -> fast recheck allowed again
	if d, fast := s.computeNextDelay(src, 1, t0.Add(restockRecheckCooldown)); !fast || d != restockRecheckDelay {
		t.Fatalf("expected fast recheck after cooldown, got %v (fast=%v)", d, fast)
	}
}

type delayedCatalog struct{ duration time.Duration }

func (c delayedCatalog) Fetch(ctx context.Context, _ config.SourceConfig) (*model.FetchResult, error) {
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-time.After(c.duration):
		return &model.FetchResult{}, nil
	}
}

func TestCatalogDeadline(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ovh := config.SourceConfig{Connector: "ovh_eco"}
		slow := delayedCatalog{84 * time.Second}
		if _, err := fetchCatalog(t.Context(), slow, ovh); err != nil {
			t.Fatalf("full OVH catalog interrupted: %v", err)
		}
		for _, tc := range []struct {
			src  config.SourceConfig
			want time.Duration
		}{
			{ovh, 90 * time.Second},
			{config.SourceConfig{Connector: "airalo"}, 75 * time.Second},
			{config.SourceConfig{Connector: "porkbun"}, 60 * time.Second},
			{config.SourceConfig{Connector: "scaleway"}, 45 * time.Second},
		} {
			start := time.Now()
			_, err := fetchCatalog(t.Context(), delayedCatalog{2 * time.Minute}, tc.src)
			if !errors.Is(err, context.DeadlineExceeded) || time.Since(start) != tc.want {
				t.Errorf("%s fetched for %s, err=%v", tc.src.Connector, time.Since(start), err)
			}
		}
		ctx, cancel := context.WithCancel(t.Context())
		cancel()
		if _, err := fetchCatalog(ctx, slow, ovh); !errors.Is(err, context.Canceled) {
			t.Fatalf("shutdown ignored: %v", err)
		}
	})
}

func TestComputeFailureDelayBoundedBackoff(t *testing.T) {
	porkbun := config.SourceConfig{Slug: "porkbun", IntervalMinutes: 720}
	auction := config.SourceConfig{Slug: "hetzner_auction", IntervalMinutes: 5}

	cases := []struct {
		src      config.SourceConfig
		failures int
		httpCode int
		want     time.Duration
	}{
		{porkbun, 1, 0, 5 * time.Minute},
		{porkbun, 2, 0, 10 * time.Minute},
		{porkbun, 3, 0, 20 * time.Minute},
		{porkbun, 4, 0, 40 * time.Minute},
		{porkbun, 5, 0, 60 * time.Minute},
		{porkbun, 10, 0, 60 * time.Minute},
		{porkbun, 1, 429, 720 * time.Minute},
		{porkbun, 1, 403, 720 * time.Minute},
		{auction, 3, 0, 5 * time.Minute},
	}
	for _, tc := range cases {
		if got := computeFailureDelay(tc.src, tc.failures, tc.httpCode); got != tc.want {
			t.Errorf("%s fails=%d http=%d: got %v, want %v", tc.src.Slug, tc.failures, tc.httpCode, got, tc.want)
		}
	}
}
