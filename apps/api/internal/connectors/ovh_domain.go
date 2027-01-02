package connectors

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"regexp"
	"strings"

	"cloudtape/internal/config"
	"cloudtape/internal/httpfetch"
	"cloudtape/internal/model"
)

// OVHDomainConnector streams OVHcloud's public domain catalog (via CF Worker gzip relay)
// using json.NewDecoder so 30 MB pretty-printed JSON never buffers in 1.6 GiB ECS memory.
type OVHDomainConnector struct{ Client *httpfetch.Client }

var validOVHTLDRe = regexp.MustCompile(`^[a-z0-9][a-z0-9.-]{0,30}$`)

type ovhDomainPlan struct {
	PlanCode    string `json:"planCode"`
	InvoiceName string `json:"invoiceName"`
	Pricings    []struct {
		Mode         string `json:"mode"`
		Phase        int    `json:"phase"`
		Interval     int    `json:"interval"`
		IntervalUnit string `json:"intervalUnit"`
		Price        int64  `json:"price"`
	} `json:"pricings"`
}

func (c *OVHDomainConnector) Fetch(ctx context.Context, src config.SourceConfig) (*model.FetchResult, error) {
	endpoint := strings.TrimSpace(src.SourceURL)
	if endpoint == "" {
		endpoint = "https://eu.api.ovh.com/1.0/order/catalog/public/domain?ovhSubsidiary=IE"
	}

	var offers []model.RawOffer
	var parseErr error
	meta, err := c.Client.GetStream(ctx, endpoint, src.Relay, nil, 48<<20, func(r io.Reader, resp *httpfetch.Response) error {
		if resp.StatusCode != 200 {
			return fmt.Errorf("ovh domain HTTP %d", resp.StatusCode)
		}
		offers, parseErr = parseOVHDomainStream(src.Slug, r)
		return parseErr
	})
	res := &model.FetchResult{}
	if meta != nil {
		res.HTTPStatus = meta.StatusCode
		res.SourceVersion = meta.LastModified
	}
	if err != nil {
		return res, err
	}
	res.Offers = offers
	return res, nil
}

func parseOVHDomainStream(providerSlug string, r io.Reader) ([]model.RawOffer, error) {
	dec := json.NewDecoder(r)

	tok, err := dec.Token()
	if err != nil {
		return nil, fmt.Errorf("ovh domain root token: %w", err)
	}
	if d, ok := tok.(json.Delim); !ok || d != '{' {
		return nil, fmt.Errorf("ovh domain expected JSON object")
	}

	offers := make([]model.RawOffer, 0, 512)
	seen := make(map[string]bool)

	for dec.More() {
		keyTok, err := dec.Token()
		if err != nil {
			return nil, fmt.Errorf("ovh domain key token: %w", err)
		}
		key, _ := keyTok.(string)
		if key != "plans" {
			var discard json.RawMessage
			if err := dec.Decode(&discard); err != nil {
				return nil, fmt.Errorf("ovh domain skip %s: %w", key, err)
			}
			continue
		}

		arrTok, err := dec.Token()
		if err != nil {
			return nil, fmt.Errorf("ovh domain plans start: %w", err)
		}
		if d, ok := arrTok.(json.Delim); !ok || d != '[' {
			return nil, fmt.Errorf("ovh domain plans not array")
		}

		for dec.More() {
			var p ovhDomainPlan
			if err := dec.Decode(&p); err != nil {
				return nil, fmt.Errorf("ovh domain plan decode: %w", err)
			}
			tld := strings.ToLower(strings.TrimPrefix(strings.TrimSpace(p.PlanCode), "."))
			if tld == "" || seen[tld] || !validOVHTLDRe.MatchString(tld) {
				continue
			}

			var regEUR, renEUR, trnEUR float64
			for _, pr := range p.Pricings {
				if pr.Interval != 12 || !strings.EqualFold(pr.IntervalUnit, "month") || pr.Price <= 0 {
					continue
				}
				eur := math.Round(float64(pr.Price)/1e6) / 100.0 // price is in 1e-8 EUR
				if eur <= 0 || eur > 10000 {
					continue
				}
				switch {
				case pr.Mode == "create-default" && pr.Phase == 0 && regEUR == 0:
					regEUR = eur
				case pr.Mode == "create-default" && pr.Phase == 1 && renEUR == 0:
					renEUR = eur
				case pr.Mode == "transfer-default" && pr.Phase == 0 && trnEUR == 0:
					trnEUR = eur
				}
			}
			if regEUR <= 0 || renEUR <= 0 {
				continue
			}
			if trnEUR <= 0 {
				trnEUR = regEUR
			}
			seen[tld] = true

			offers = append(offers, model.RawOffer{
				ProviderSlug:         providerSlug,
				Category:             model.CategoryCloud,
				SubCategory:          "domain",
				OfferKey:             "ovh-tld:" + tld,
				Slug:                 "ovh-tld-" + slugify(tld),
				Title:                fmt.Sprintf(".%s Domain (OVHcloud)", tld),
				Region:               "eu",
				Datacenter:           "ICANN (OVH IE · ex-VAT)",
				Currency:             "EUR",
				PriceAmount:          regEUR,
				PriceBasis:           "year",
				BillingCycle:         "annual",
				NormalizedMonthlyUSD: nil, // FX-normalized to annual USD in store.ReconcileSnapshot
				UnitMetricUSD:        nil, // FX-normalized to annual renew USD in store.ReconcileSnapshot
				UnitMetricLabel:      "Renew $/yr",
				StockStatus:          model.StockInStock,
				IsEphemeral:          false,
				SourceURL:            "https://www.ovhcloud.com/en-ie/domains/",
				Specs: map[string]any{
					"tld":                 "." + tld,
					"registration_native": regEUR,
					"renewal_native":      renEUR,
					"transfer_native":     trnEUR,
					"currency_native":     "EUR",
					"vat_excluded":        true,
				},
				Tags: []string{"domain", "icann", "ovh"},
			})
		}
		// Consume closing ']' of plans array
		if _, err := dec.Token(); err != nil {
			return nil, fmt.Errorf("ovh domain plans end: %w", err)
		}
	}

	if len(offers) == 0 {
		return nil, fmt.Errorf("ovh domain returned 0 priced TLD offers")
	}
	return offers, nil
}
