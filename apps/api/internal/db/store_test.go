package db

import "testing"

func TestCalcMonthlyEquivalent(t *testing.T) {
	// BandwagonHost $52.99 semiannual -> $8.831667/mo
	semi := calcMonthlyEquivalent(52.99, "term", "semiannual")
	if semi == nil || *semi < 8.83 || *semi > 8.84 {
		t.Fatalf("expected ~8.8317, got %v", semi)
	}
	// Annual $99.99 -> $8.3325/mo
	ann := calcMonthlyEquivalent(99.99, "term", "annual")
	if ann == nil || *ann < 8.33 || *ann > 8.34 {
		t.Fatalf("expected ~8.3325, got %v", ann)
	}
	// Direct monthly EUR->USD converted
	mo := calcMonthlyEquivalent(19.43, "month", "monthly")
	if mo == nil || *mo != 19.43 {
		t.Fatalf("expected 19.43, got %v", mo)
	}
}
