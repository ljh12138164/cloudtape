package config

import (
	"bufio"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

type SourceConfig struct {
	Slug            string `yaml:"slug" json:"slug"`
	Name            string `yaml:"name" json:"name"`
	Category        string `yaml:"category" json:"category"`
	Connector       string `yaml:"connector" json:"connector"`
	WebsiteURL      string `yaml:"website_url" json:"website_url"`
	SourceURL       string `yaml:"source_url" json:"source_url"`
	Relay           string `yaml:"relay" json:"relay"`
	IntervalMinutes int    `yaml:"interval_minutes" json:"interval_minutes"`
	StaggerSeconds  int    `yaml:"stagger_seconds" json:"stagger_seconds"`
	Ephemeral       bool   `yaml:"ephemeral" json:"ephemeral"`
	Enabled         bool   `yaml:"enabled" json:"enabled"`
	Notes           string `yaml:"notes" json:"notes"`
}

type ProvidersFile struct {
	Sources []SourceConfig `yaml:"sources"`
}

type SMTPConfig struct {
	Enabled          bool
	Host             string
	Port             int
	TLSMode          string // ssl | starttls | none
	Username         string
	Password         string
	From             string
	ToEmails         []string
	CooldownHours    int
	FailureThreshold int
}

type Config struct {
	DatabaseURL        string
	DBMaxConns         int32
	AppAddr            string
	PublicSiteURL      string
	CORSAllowOrigin    string
	IndexNowKey        string
	ProvidersFilePath  string
	MigrationsDir      string
	FailedSnapshotDir  string
	SchedulerEnabled   bool
	MaxConcurrency     int
	GapBetweenJobs     time.Duration
	BootDelay          time.Duration
	CFRelayURL          string
	CFRelaySecret       string
	VercelRelayURL      string
	VercelRelaySecret   string
	AffiliateConfigJSON string
	SMTP                SMTPConfig
	Sources            []SourceConfig
}

func Load() (*Config, error) {
	// Load optional .env from current dir or monorepo parent dirs
	for _, p := range []string{".env", "../.env", "../../.env"} {
		loadDotEnv(p)
	}

	providersPath := envStr("PROVIDERS_CONFIG", findExisting("config/providers.yaml", "apps/api/config/providers.yaml"))
	migrationsDir := envStr("MIGRATIONS_DIR", findExisting("migrations", "apps/api/migrations"))

	cfg := &Config{
		DatabaseURL:       envStr("DATABASE_URL", "postgres://cloudtape:cloudtape_dev_change_me@127.0.0.1:55433/cloudtape?sslmode=disable"),
		DBMaxConns:        int32(envInt("DB_MAX_CONNS", 4)),
		AppAddr:           envStr("APP_ADDR", ":8090"),
		PublicSiteURL:     strings.TrimRight(envStr("PUBLIC_SITE_URL", "https://cloud.ljhboard.cn"), "/"),
		CORSAllowOrigin:   envStr("CORS_ALLOW_ORIGIN", "*"),
		IndexNowKey:       strings.TrimSpace(os.Getenv("INDEXNOW_KEY")),
		ProvidersFilePath: providersPath,
		MigrationsDir:     migrationsDir,
		FailedSnapshotDir: envStr("FAILED_SNAPSHOT_DIR", defaultFailedDir()),
		SchedulerEnabled:  envBool("SCHEDULER_ENABLED", true),
		MaxConcurrency:    maxInt(1, envInt("SCHEDULER_MAX_CONCURRENCY", 1)),
		GapBetweenJobs:    time.Duration(maxInt(1, envInt("SCHEDULER_GAP_SECONDS", 3))) * time.Second,
		BootDelay:         time.Duration(maxInt(0, envInt("SCHEDULER_BOOT_DELAY_SECONDS", 5))) * time.Second,
		CFRelayURL:          strings.TrimSpace(os.Getenv("CF_RELAY_URL")),
		CFRelaySecret:       strings.TrimSpace(os.Getenv("CF_RELAY_SECRET")),
		VercelRelayURL:      strings.TrimSpace(os.Getenv("VERCEL_RELAY_URL")),
		VercelRelaySecret:   strings.TrimSpace(os.Getenv("VERCEL_RELAY_SECRET")),
		AffiliateConfigJSON: strings.TrimSpace(os.Getenv("AFFILIATE_CONFIG_JSON")),
		SMTP: SMTPConfig{
			Enabled:          envBool("SMTP_ENABLED", false),
			Host:             envStr("SMTP_HOST", "smtp.qq.com"),
			Port:             envInt("SMTP_PORT", 465),
			TLSMode:          strings.ToLower(envStr("SMTP_TLS_MODE", "ssl")),
			Username:         strings.TrimSpace(os.Getenv("SMTP_USERNAME")),
			Password:         strings.TrimSpace(os.Getenv("SMTP_PASSWORD")),
			From:             strings.TrimSpace(os.Getenv("SMTP_FROM")),
			ToEmails:         splitCSV(os.Getenv("ALERT_TO_EMAILS")),
			CooldownHours:    maxInt(1, envInt("ALERT_COOLDOWN_HOURS", 6)),
			FailureThreshold: maxInt(1, envInt("ALERT_FAILURE_THRESHOLD", 2)),
		},
	}

	if cfg.SMTP.From == "" {
		cfg.SMTP.From = cfg.SMTP.Username
	}
	if cfg.DBMaxConns < 1 || cfg.DBMaxConns > 10 {
		cfg.DBMaxConns = 4
	}

	raw, err := os.ReadFile(cfg.ProvidersFilePath)
	if err != nil {
		return nil, fmt.Errorf("read providers config %q: %w", cfg.ProvidersFilePath, err)
	}
	var pf ProvidersFile
	if err := yaml.Unmarshal(raw, &pf); err != nil {
		return nil, fmt.Errorf("parse providers config: %w", err)
	}
	for i := range pf.Sources {
		if pf.Sources[i].Relay == "" {
			pf.Sources[i].Relay = "none"
		}
		if pf.Sources[i].IntervalMinutes <= 0 {
			pf.Sources[i].IntervalMinutes = 60
		}
	}
	cfg.Sources = pf.Sources
	return cfg, nil
}

func loadDotEnv(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		k = strings.TrimSpace(k)
		v = strings.TrimSpace(v)
		v = strings.Trim(v, `"'`)
		if k != "" && os.Getenv(k) == "" {
			_ = os.Setenv(k, v)
		}
	}
}

func defaultFailedDir() string {
	if _, err := os.Stat("../../docker-compose.yml"); err == nil {
		return "../../data/failed-snapshots"
	}
	return "data/failed-snapshots"
}

func findExisting(candidates ...string) string {
	for _, c := range candidates {
		if _, err := os.Stat(c); err == nil {
			return c
		}
	}
	return filepath.Clean(candidates[0])
}

func envStr(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func envInt(key string, def int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return def
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return def
	}
	return n
}

func envBool(key string, def bool) bool {
	v := strings.ToLower(strings.TrimSpace(os.Getenv(key)))
	if v == "" {
		return def
	}
	return v == "1" || v == "true" || v == "yes" || v == "on"
}

func splitCSV(raw string) []string {
	var out []string
	for _, p := range strings.Split(raw, ",") {
		if s := strings.TrimSpace(p); s != "" {
			out = append(out, s)
		}
	}
	return out
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
