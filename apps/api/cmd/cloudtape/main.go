package main

import (
	"context"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"cloudtape/internal/api"
	"cloudtape/internal/config"
	"cloudtape/internal/connectors"
	"cloudtape/internal/db"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/mailer"
	"cloudtape/internal/scheduler"
)

func main() {
	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))

	if len(os.Args) < 2 {
		printUsage()
		os.Exit(1)
	}
	sub := os.Args[1]

	cfg, err := config.Load()
	if err != nil {
		logger.Error("load config failed", "error", err)
		os.Exit(1)
	}

	if sub == "test-mail" {
		m := mailer.New(cfg.SMTP)
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		subj, _, err := m.SendAlert(ctx, mailer.AlertPayload{
			ProviderSlug: "system_check",
			ProviderName: "CloudTape SMTP Check",
			Category:     "system",
			SourceURL:    cfg.PublicSiteURL,
			AlertType:    "TEST",
			HTTPStatus:   200,
			PrevCount:    100,
			CurrCount:    100,
			Failures:     0,
			ErrorMessage: fmt.Sprintf("SMTP alert test succeeded via %s:%d (%s).", cfg.SMTP.Host, cfg.SMTP.Port, cfg.SMTP.TLSMode),
			RawSnippet:   "No errors — QQ / generic SMTP channel verified.",
			ObservedAt:   time.Now().UTC(),
		})
		if err != nil {
			logger.Error("test-mail failed", "error", err)
			os.Exit(1)
		}
		logger.Info("test-mail sent", "subject", subj, "to", cfg.SMTP.ToEmails)
		return
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	store, err := db.Connect(ctx, cfg.DatabaseURL, cfg.DBMaxConns)
	if err != nil {
		logger.Error("database connect failed", "error", err)
		os.Exit(1)
	}
	defer store.Close()

	if err := store.Migrate(ctx, cfg.MigrationsDir); err != nil {
		logger.Error("database migrate failed", "error", err)
		os.Exit(1)
	}
	if err := store.SyncProviders(ctx, cfg.Sources); err != nil {
		logger.Error("sync providers failed", "error", err)
		os.Exit(1)
	}

	fetcher := httpfetch.New(httpfetch.RelayConfig{
		CFRelayURL:        cfg.CFRelayURL,
		CFRelaySecret:     cfg.CFRelaySecret,
		VercelRelayURL:    cfg.VercelRelayURL,
		VercelRelaySecret: cfg.VercelRelaySecret,
	})
	mailClient := mailer.New(cfg.SMTP)
	sched := scheduler.New(cfg, store, mailClient, connectors.Registry(fetcher), connectors.FetchFXRates(fetcher), logger)

	switch sub {
	case "collect":
		fs := flag.NewFlagSet("collect", flag.ExitOnError)
		provider := fs.String("provider", "", "collect a single provider slug (empty = all enabled serially)")
		_ = fs.Parse(os.Args[2:])
		if err := sched.RunOnce(ctx, *provider); err != nil {
			logger.Error("collect failed", "error", err)
			os.Exit(1)
		}
		logger.Info("serial collection pass completed")

	case "serve":
		if cfg.SchedulerEnabled {
			go sched.Start(ctx)
		}
		srv := api.New(cfg, store, logger)
		srv.SetMailer(mailClient)
		httpSrv := &http.Server{
			Addr:              cfg.AppAddr,
			Handler:           srv.Handler(),
			ReadHeaderTimeout: 5 * time.Second,
			ReadTimeout:       15 * time.Second,
			WriteTimeout:      30 * time.Second,
		}
		go func() {
			<-ctx.Done()
			shCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_ = httpSrv.Shutdown(shCtx)
		}()
		logger.Info("cloudtape api listening", "addr", cfg.AppAddr, "scheduler", cfg.SchedulerEnabled)
		if err := httpSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("server error", "error", err)
			os.Exit(1)
		}

	default:
		printUsage()
		os.Exit(1)
	}
}

func printUsage() {
	fmt.Println("Usage: cloudtape <serve | collect [--provider slug] | test-mail>")
}
