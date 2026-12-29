package main

import (
	"errors"
	"math"
	"net/http"
	"strings"
	"testing"
	"time"
)

const quotaTestAt int64 = 1_700_000_000

func quotaTestWindow(remaining float64, reset, seconds, at int64) *Window {
	return &Window{Remaining: remaining, Reset: reset, Seconds: seconds, At: at}
}

func requireQuotaWindow(t *testing.T, label string, got *Window, remaining float64, reset, seconds, at int64) {
	t.Helper()
	if got == nil {
		t.Fatalf("%s window = nil, want %+v", label, Window{remaining, reset, seconds, at})
	}
	want := Window{Remaining: remaining, Reset: reset, Seconds: seconds, At: at}
	if *got != want {
		t.Fatalf("%s window = %+v, want %+v", label, *got, want)
	}
}

func quotaHeaderSet(values map[string]string) http.Header {
	headers := make(http.Header, len(values))
	for key, value := range values {
		headers.Set(key, value)
	}
	return headers
}

// --- parseUsage ------------------------------------------------------------

func TestParseUsageWeeklyAndFiveHourWindows(t *testing.T) {
	body := `{
		"plan_type":" PRO ",
		"rate_limit":{
			"allowed":true,
			"limit_reached":false,
			"primary_window":{"used_percent":20,"limit_window_seconds":18000,"reset_after_seconds":3600,"reset_at":1700003600},
			"secondary_window":{"used_percent":55,"limit_window_seconds":604800,"reset_after_seconds":86400,"reset_at":1700086400}
		},
		"rate_limit_reset_credits":{"available_count":2}
	}`
	quota, err := parseUsage([]byte(body), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage() error = %v", err)
	}
	requireQuotaWindow(t, "short", quota.Short, 80, quotaTestAt+3600, 18000, quotaTestAt)
	requireQuotaWindow(t, "long", quota.Long, 45, quotaTestAt+86400, 604800, quotaTestAt)
	if quota.Plan != "pro" || quota.Source != "usage" || quota.Updated != quotaTestAt {
		t.Fatalf("metadata = %+v", quota)
	}
	if quota.BlockedUntil != 0 || quota.Exhausted {
		t.Fatalf("unexpected exhaustion = %+v", quota)
	}
}

func TestParseUsageClassifiesWindowsByDurationNotSlot(t *testing.T) {
	body := `{"rate_limit":{
		"primary_window":{"used_percent":10,"limit_window_seconds":2592000,"reset_after_seconds":172800},
		"secondary_window":{"used_percent":30,"limit_window_seconds":18000,"reset_after_seconds":7200}
	}}`
	quota, err := parseUsage([]byte(body), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage() error = %v", err)
	}
	requireQuotaWindow(t, "short from secondary", quota.Short, 70, quotaTestAt+7200, 18000, quotaTestAt)
	requireQuotaWindow(t, "long from primary", quota.Long, 90, quotaTestAt+172800, 2592000, quotaTestAt)
}

func TestParseUsagePrefersWeeklyLongWhenBothLong(t *testing.T) {
	body := `{"rate_limit":{
		"primary_window":{"used_percent":10,"limit_window_seconds":2592000,"reset_after_seconds":172800},
		"secondary_window":{"used_percent":30,"limit_window_seconds":604800,"reset_after_seconds":86400}
	}}`
	quota, err := parseUsage([]byte(body), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage() error = %v", err)
	}
	if quota.Short != nil {
		t.Fatalf("short = %+v, want nil", quota.Short)
	}
	requireQuotaWindow(t, "long", quota.Long, 70, quotaTestAt+86400, 604800, quotaTestAt)
}

func TestParseUsageCamelCaseAndUnknownDurationFallback(t *testing.T) {
	body := `{"planType":"plus","rateLimit":{"primaryWindow":{"usedPercent":"20","resetAfterSeconds":3600},"secondaryWindow":{"usedPercent":40,"resetAfterSeconds":86400}}}`
	quota, err := parseUsage([]byte(body), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage() error = %v", err)
	}
	requireQuotaWindow(t, "short fallback", quota.Short, 80, quotaTestAt+3600, 0, quotaTestAt)
	requireQuotaWindow(t, "long fallback", quota.Long, 60, quotaTestAt+86400, 0, quotaTestAt)
	if quota.Plan != "plus" {
		t.Fatalf("plan = %q", quota.Plan)
	}
}

func TestParseUsageKnownDurationBeatsMissingSlotFallback(t *testing.T) {
	body := `{"rate_limit":{
		"primary_window":{"used_percent":10,"limit_window_seconds":2592000,"reset_after_seconds":172800},
		"secondary_window":{"used_percent":30,"reset_after_seconds":7200}
	}}`
	quota, err := parseUsage([]byte(body), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage() error = %v", err)
	}
	if quota.Short != nil {
		t.Fatalf("short = %+v, want nil because unknown secondary collided with known long", quota.Short)
	}
	requireQuotaWindow(t, "long", quota.Long, 90, quotaTestAt+172800, 2592000, quotaTestAt)
}

func TestParseUsageMissingWindowsIsUnknownNotExhausted(t *testing.T) {
	quota, err := parseUsage([]byte(`{"rate_limit":{"secondary_window":{"used_percent":30,"limit_window_seconds":604800,"reset_after_seconds":86400}}}`), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage() error = %v", err)
	}
	if quota.Short != nil {
		t.Fatalf("short = %+v, want nil", quota.Short)
	}
	requireQuotaWindow(t, "long", quota.Long, 70, quotaTestAt+86400, 604800, quotaTestAt)

	quota, err = parseUsage([]byte(`{"rate_limit":{"primary_window":{"used_percent":100,"limit_window_seconds":18000,"reset_after_seconds":3600}}}`), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage() error = %v", err)
	}
	requireQuotaWindow(t, "exhausted short", quota.Short, 0, quotaTestAt+3600, 18000, quotaTestAt)
	if quota.Long != nil {
		t.Fatalf("long = %+v, want nil", quota.Long)
	}
}

func TestParseUsageResetFormatsAndValidation(t *testing.T) {
	rfctime := time.Unix(quotaTestAt+3600, 0).UTC().Format(time.RFC3339)
	tests := []struct {
		name string
		body string
		want int64
		ok   bool
	}{
		{
			name: "absolute seconds",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_at":1700003600}}}`,
			want: quotaTestAt + 3600, ok: true,
		},
		{
			name: "absolute milliseconds",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_at":1700003600000}}}`,
			want: quotaTestAt + 3600, ok: true,
		},
		{
			name: "rfc3339",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_at":"` + rfctime + `"}}}`,
			want: quotaTestAt + 3600, ok: true,
		},
		{
			name: "consistent absolute and relative",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_at":1700003600,"reset_after_seconds":3540}}}`,
			want: quotaTestAt + 3600, ok: true,
		},
		{
			name: "conflicting absolute and relative",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_at":1700007200,"reset_after_seconds":3600}}}`,
			ok:   false,
		},
		{
			name: "negative relative",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_after_seconds":-1}}}`,
			ok:   false,
		},
		{
			name: "malformed absolute",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_at":"tomorrow"}}}`,
			ok:   false,
		},
		{
			name: "far future absolute",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_at":17000036000}}}`,
			ok:   false,
		},
		{
			name: "past reset is preserved as stale",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_at":1699999000}}}`,
			want: quotaTestAt - 1000, ok: true,
		},
		{
			name: "reset_after zero means now",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_after_seconds":0}}}`,
			want: quotaTestAt, ok: true,
		},
		{
			name: "zero absolute string falls back to relative",
			body: `{"rate_limit":{"primary_window":{"used_percent":1,"limit_window_seconds":18000,"reset_at":"0","reset_after_seconds":3600}}}`,
			want: quotaTestAt + 3600, ok: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			quota, err := parseUsage([]byte(tt.body), quotaTestAt)
			if tt.ok {
				if err != nil {
					t.Fatalf("parseUsage() error = %v", err)
				}
				requireQuotaWindow(t, "primary", quota.Short, 99, tt.want, 18000, quotaTestAt)
				return
			}
			if !errors.Is(err, ErrNoQuotaData) {
				t.Fatalf("parseUsage() error = %v, want ErrNoQuotaData", err)
			}
		})
	}
}

func TestParseUsageRejectsInvalidPercentagesAndDuration(t *testing.T) {
	bodies := []string{
		`{"rate_limit":{"primary_window":{"used_percent":101,"limit_window_seconds":18000,"reset_after_seconds":3600}}}`,
		`{"rate_limit":{"primary_window":{"used_percent":-1,"limit_window_seconds":18000,"reset_after_seconds":3600}}}`,
		`{"rate_limit":{"primary_window":{"used_percent":"NaN","limit_window_seconds":18000,"reset_after_seconds":3600}}}`,
		`{"rate_limit":{"primary_window":{"used_percent":20,"remaining_percent":70,"limit_window_seconds":18000,"reset_after_seconds":3600}}}`,
		`{"rate_limit":{"primary_window":{"used_percent":20,"limit_window_seconds":0,"reset_after_seconds":3600}}}`,
		`{"rate_limit":{"primary_window":{"used_percent":20,"limit_window_seconds":18000,"window_minutes":600,"reset_after_seconds":3600}}}`,
	}
	for index, body := range bodies {
		if _, err := parseUsage([]byte(body), quotaTestAt); !errors.Is(err, ErrNoQuotaData) {
			t.Errorf("body %d error = %v, want ErrNoQuotaData", index, err)
		}
	}
}

func TestParseUsageKeepsValidWindowWhenSiblingIsInvalid(t *testing.T) {
	body := `{"rate_limit":{
		"primary_window":{"used_percent":120,"limit_window_seconds":18000,"reset_after_seconds":3600},
		"secondary_window":{"used_percent":20,"limit_window_seconds":604800,"reset_after_seconds":86400}
	}}`
	quota, err := parseUsage([]byte(body), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage() error = %v", err)
	}
	if quota.Short != nil {
		t.Fatalf("short = %+v, want nil", quota.Short)
	}
	requireQuotaWindow(t, "long", quota.Long, 80, quotaTestAt+86400, 604800, quotaTestAt)
}

func TestParseUsageAllowedFalseAndEnvelopeLimit(t *testing.T) {
	body := `{"rate_limit":{
		"limit_reached":true,
		"primary_window":{"allowed":false,"limit_window_seconds":18000,"reset_after_seconds":3600},
		"secondary_window":{"used_percent":20,"limit_window_seconds":604800,"reset_after_seconds":86400}
	}}`
	quota, err := parseUsage([]byte(body), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage() error = %v", err)
	}
	requireQuotaWindow(t, "short allowed false", quota.Short, 0, quotaTestAt+3600, 18000, quotaTestAt)
	requireQuotaWindow(t, "long envelope must not zero it", quota.Long, 80, quotaTestAt+86400, 604800, quotaTestAt)

	// An envelope limit_reached alone must not rewrite an explicit window.
	body = `{"rate_limit":{"limit_reached":true,"primary_window":{"used_percent":20,"limit_window_seconds":18000,"reset_after_seconds":3600}}}`
	quota, err = parseUsage([]byte(body), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage() error = %v", err)
	}
	requireQuotaWindow(t, "short untouched", quota.Short, 80, quotaTestAt+3600, 18000, quotaTestAt)
}

func TestParseUsagePlanSanitization(t *testing.T) {
	tests := []struct {
		plan string
		want string
	}{
		{`"pro"`, "pro"},
		{`" PLUS "`, "plus"},
		{`"Team-Enterprise"`, "team-enterprise"},
		{`"pro\nBearer secret"`, "unknown"},
		{`"pro:secret"`, "unknown"},
		{`"` + strings.Repeat("a", 40) + `"`, "unknown"},
	}
	for _, tt := range tests {
		quota, err := parseUsage([]byte(`{"plan_type":`+tt.plan+`}`), quotaTestAt)
		if err != nil {
			t.Fatalf("parseUsage(%s) error = %v", tt.plan, err)
		}
		if quota.Plan != tt.want {
			t.Errorf("plan %s = %q, want %q", tt.plan, quota.Plan, tt.want)
		}
		if quota.Short != nil || quota.Long != nil {
			t.Errorf("plan-only payload produced windows: %+v", quota)
		}
	}
}

func TestParseUsageEventAndDataWrapper(t *testing.T) {
	event := `{"type":"codex.rate_limits","rate_limits":{
		"primary":{"used_percent":50,"window_minutes":300,"reset_after_seconds":1200},
		"secondary":{"used_percent":60,"window_minutes":10080,"reset_after_seconds":86400}
	}}`
	quota, err := parseUsage([]byte(event), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage(event) error = %v", err)
	}
	requireQuotaWindow(t, "event short", quota.Short, 50, quotaTestAt+1200, 18000, quotaTestAt)
	requireQuotaWindow(t, "event long", quota.Long, 40, quotaTestAt+86400, 604800, quotaTestAt)
	if quota.Source != "event" || quota.Updated != quotaTestAt {
		t.Fatalf("event metadata = %+v", quota)
	}

	wrapped := `{"plan_type":"pro","data":{"rate_limit":{"primary_window":{"used_percent":25,"limit_window_seconds":18000,"reset_after_seconds":3600}}}}`
	quota, err = parseUsage([]byte(wrapped), quotaTestAt)
	if err != nil {
		t.Fatalf("parseUsage(wrapped) error = %v", err)
	}
	requireQuotaWindow(t, "wrapped short", quota.Short, 75, quotaTestAt+3600, 18000, quotaTestAt)
	if quota.Plan != "pro" {
		t.Fatalf("wrapped plan = %q", quota.Plan)
	}
}

func TestParseUsageRejectsMalformedPayloads(t *testing.T) {
	inputs := []string{
		"",
		"not json",
		`[]`,
		`"string"`,
		`{"rate_limit":`,
		`{"rate_limit":{}}`,
		`{"foo":"bar"}`,
		`{"rate_limit":[]}`,
		`{"rate_limit":{"primary_window":{"used_percent":20,"limit_window_seconds":18000,"reset_after_seconds":3600}}} trailing`,
	}
	for _, input := range inputs {
		if _, err := parseUsage([]byte(input), quotaTestAt); err == nil {
			t.Errorf("parseUsage(%q) error = nil, want error", input)
		}
	}
	if _, err := parseUsage(make([]byte, maxQuotaJSONBytes+1), quotaTestAt); !errors.Is(err, ErrInvalidQuotaJSON) {
		t.Errorf("oversized error = %v", err)
	}
}

// --- Headers and signals ---------------------------------------------------

func TestParseHeadersFullSnapshot(t *testing.T) {
	headers := quotaHeaderSet(map[string]string{
		"X-Codex-Plan-Type":                     "plus",
		"X-Codex-Primary-Used-Percent":          "25",
		"X-Codex-Primary-Window-Minutes":        "300",
		"X-Codex-Primary-Reset-At":              "1700003600",
		"X-Codex-Secondary-Used-Percent":        "60",
		"X-Codex-Secondary-Window-Minutes":      "10080",
		"X-Codex-Secondary-Reset-After-Seconds": "86400",
	})
	quota := parseHeaders(headers, quotaTestAt)
	requireQuotaWindow(t, "short", quota.Short, 75, quotaTestAt+3600, 18000, quotaTestAt)
	requireQuotaWindow(t, "long", quota.Long, 40, quotaTestAt+86400, 604800, quotaTestAt)
	if quota.Plan != "plus" || quota.Source != "headers" || quota.Updated != quotaTestAt {
		t.Fatalf("metadata = %+v", quota)
	}
}

func TestParseSignalsLowercaseKeys(t *testing.T) {
	signals := map[string]string{
		"x-codex-plan-type":                     "pro",
		"x-codex-primary-used-percent":          "80",
		"x-codex-primary-window-minutes":        "300",
		"x-codex-primary-reset-after-seconds":   "1800",
		"x-codex-secondary-used-percent":        "20",
		"x-codex-secondary-window-minutes":      "10080",
		"x-codex-secondary-reset-after-seconds": "86400",
		"retry-after":                           "30",
	}
	quota := parseSignals(signals, quotaTestAt)
	requireQuotaWindow(t, "short", quota.Short, 20, quotaTestAt+1800, 18000, quotaTestAt)
	requireQuotaWindow(t, "long", quota.Long, 80, quotaTestAt+86400, 604800, quotaTestAt)
	if quota.Source != "signals" || quota.Plan != "pro" || quota.Updated != quotaTestAt {
		t.Fatalf("metadata = %+v", quota)
	}
	if got := parseSignals(map[string]string{"x-ratelimit-remaining": "99"}, quotaTestAt); got != (Quota{}) {
		t.Fatalf("irrelevant signals = %+v, want zero", got)
	}
	if got := parseHeaders(quotaHeaderSet(map[string]string{"X-Request-Id": "abc"}), quotaTestAt); got != (Quota{}) {
		t.Fatalf("irrelevant headers = %+v, want zero", got)
	}
}

func TestParseHeadersDurationClassificationAndFallback(t *testing.T) {
	swapped := quotaHeaderSet(map[string]string{
		"X-Codex-Primary-Used-Percent":          "10",
		"X-Codex-Primary-Window-Minutes":        "10080",
		"X-Codex-Primary-Reset-After-Seconds":   "172800",
		"X-Codex-Secondary-Used-Percent":        "30",
		"X-Codex-Secondary-Window-Minutes":      "300",
		"X-Codex-Secondary-Reset-After-Seconds": "7200",
	})
	quota := parseHeaders(swapped, quotaTestAt)
	requireQuotaWindow(t, "short from secondary", quota.Short, 70, quotaTestAt+7200, 18000, quotaTestAt)
	requireQuotaWindow(t, "long from primary", quota.Long, 90, quotaTestAt+172800, 604800, quotaTestAt)

	fallback := quotaHeaderSet(map[string]string{
		"X-Codex-Primary-Used-Percent":        "20",
		"X-Codex-Primary-Reset-After-Seconds": "3600",
	})
	quota = parseHeaders(fallback, quotaTestAt)
	requireQuotaWindow(t, "unknown duration", quota.Short, 80, quotaTestAt+3600, 0, quotaTestAt)
	if quota.Long != nil {
		t.Fatalf("long = %+v, want nil", quota.Long)
	}
}

func TestParseHeadersValidationAndPlanOnly(t *testing.T) {
	planOnly := quotaHeaderSet(map[string]string{"X-Codex-Plan-Type": "pro"})
	quota := parseHeaders(planOnly, quotaTestAt)
	if quota.Plan != "pro" || quota.Updated != quotaTestAt || quota.Source != "headers" || quota.Short != nil || quota.Long != nil {
		t.Fatalf("plan-only quota = %+v", quota)
	}

	invalidPlan := parseHeaders(quotaHeaderSet(map[string]string{"X-Codex-Plan-Type": "pro\nsecret"}), quotaTestAt)
	if invalidPlan.Plan != "unknown" {
		t.Fatalf("invalid plan = %q", invalidPlan.Plan)
	}

	// Missing window duration falls back to the slot hint, but missing reset,
	// malformed percent or conflicting reset must drop the window.
	noReset := quotaHeaderSet(map[string]string{"X-Codex-Primary-Used-Percent": "20", "X-Codex-Primary-Window-Minutes": "300"})
	if got := parseHeaders(noReset, quotaTestAt); got != (Quota{}) {
		t.Fatalf("no reset = %+v, want zero", got)
	}
	badPercent := quotaHeaderSet(map[string]string{
		"X-Codex-Primary-Used-Percent":        "120",
		"X-Codex-Primary-Window-Minutes":      "300",
		"X-Codex-Primary-Reset-After-Seconds": "3600",
	})
	if got := parseHeaders(badPercent, quotaTestAt); got != (Quota{}) {
		t.Fatalf("bad percent = %+v, want zero", got)
	}
	conflict := quotaHeaderSet(map[string]string{
		"X-Codex-Primary-Used-Percent":        "20",
		"X-Codex-Primary-Window-Minutes":      "300",
		"X-Codex-Primary-Reset-At":            "1700007200",
		"X-Codex-Primary-Reset-After-Seconds": "3600",
	})
	if got := parseHeaders(conflict, quotaTestAt); got != (Quota{}) {
		t.Fatalf("conflicting reset = %+v, want zero", got)
	}

	// The final value of a multi-valued header wins. Exhaustion is taken from
	// the percentage, not from an unrelated limit-reached flag.
	multiple := http.Header{
		"X-Codex-Primary-Used-Percent":        []string{"80", "20"},
		"X-Codex-Primary-Window-Minutes":      []string{"300"},
		"X-Codex-Primary-Reset-After-Seconds": []string{"3600"},
	}
	quota = parseHeaders(multiple, quotaTestAt)
	requireQuotaWindow(t, "last value wins", quota.Short, 80, quotaTestAt+3600, 18000, quotaTestAt)

	limitFlag := quotaHeaderSet(map[string]string{
		"X-Codex-Limit-Reached":               "true",
		"X-Codex-Primary-Used-Percent":        "20",
		"X-Codex-Primary-Window-Minutes":      "300",
		"X-Codex-Primary-Reset-After-Seconds": "3600",
	})
	quota = parseHeaders(limitFlag, quotaTestAt)
	requireQuotaWindow(t, "limit flag does not override percent", quota.Short, 80, quotaTestAt+3600, 18000, quotaTestAt)

	zeroAbsolute := quotaHeaderSet(map[string]string{
		"X-Codex-Primary-Used-Percent":        "20",
		"X-Codex-Primary-Window-Minutes":      "300",
		"X-Codex-Primary-Reset-At":            "0",
		"X-Codex-Primary-Reset-After-Seconds": "3600",
	})
	quota = parseHeaders(zeroAbsolute, quotaTestAt)
	requireQuotaWindow(t, "zero reset-at falls back to relative", quota.Short, 80, quotaTestAt+3600, 18000, quotaTestAt)
}

// --- classifyFailure -------------------------------------------------------

func TestClassifyFailureDoesNotTreatGeneric429AsQuota(t *testing.T) {
	code, quota := classifyFailure(http.StatusTooManyRequests, `{"error":{"type":"rate_limit_error","message":"slow down"}}`, quotaTestAt)
	if code != FailureRateLimited || quota != (Quota{}) {
		t.Fatalf("generic 429 = (%q, %+v)", code, quota)
	}
	code, quota = classifyFailure(http.StatusTooManyRequests, "usage limit reached, resets in 5 hours", quotaTestAt)
	if code != FailureRateLimited || quota != (Quota{}) {
		t.Fatalf("unstructured 429 = (%q, %+v)", code, quota)
	}
	code, quota = classifyFailure(http.StatusTooManyRequests, `{"error":`, quotaTestAt)
	if code != FailureRateLimited || quota != (Quota{}) {
		t.Fatalf("malformed 429 = (%q, %+v)", code, quota)
	}
}

func TestClassifyFailureConfirmedUsageLimitDeadlines(t *testing.T) {
	tests := []struct {
		name      string
		body      string
		code      string
		blocked   int64
		exhausted bool
		wantPlan  string
	}{
		{
			name:      "absolute reset",
			body:      `{"error":{"type":"usage_limit_reached","resets_at":1700003600,"plan_type":"plus"}}`,
			code:      FailureUsageLimit,
			blocked:   quotaTestAt + 3600,
			exhausted: true,
			wantPlan:  "plus",
		},
		{
			name:      "relative reset",
			body:      `{"error":{"type":"usage_limit_reached","resets_in_seconds":1800}}`,
			code:      FailureUsageLimit,
			blocked:   quotaTestAt + 1800,
			exhausted: true,
		},
		{
			name:      "missing reset is not fabricated",
			body:      `{"error":{"type":"usage_limit_reached"}}`,
			code:      FailureUsageLimit,
			blocked:   0,
			exhausted: true,
		},
		{
			name:      "conflicting reset is not guessed",
			body:      `{"error":{"type":"usage_limit_reached","resets_at":1700007200,"resets_in_seconds":3600}}`,
			code:      FailureUsageLimit,
			blocked:   0,
			exhausted: true,
		},
		{
			name:      "past reset is expired evidence",
			body:      `{"error":{"type":"usage_limit_reached","resets_at":1699999990}}`,
			code:      FailureUsageLimit,
			blocked:   0,
			exhausted: false,
		},
		{
			name:      "nested body error",
			body:      `{"body":{"error":{"type":"usage_limit_reached","resets_at":1700003600}}}`,
			code:      FailureUsageLimit,
			blocked:   quotaTestAt + 3600,
			exhausted: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			code, quota := classifyFailure(http.StatusTooManyRequests, tt.body, quotaTestAt)
			if code != tt.code {
				t.Fatalf("code = %q, want %q", code, tt.code)
			}
			if quota.BlockedUntil != tt.blocked || quota.Exhausted != tt.exhausted {
				t.Fatalf("exhaustion = %+v, want blocked=%d exhausted=%v", quota, tt.blocked, tt.exhausted)
			}
			if quota.Plan != tt.wantPlan {
				t.Fatalf("plan = %q, want %q", quota.Plan, tt.wantPlan)
			}
			if quota.Short != nil || quota.Long != nil {
				t.Fatalf("failure fabricated windows: %+v", quota)
			}
			if quota.Source != "failure" || quota.Updated != quotaTestAt {
				t.Fatalf("metadata = %+v", quota)
			}
		})
	}
}

func TestClassifyFailureSpecificQuotaMarkers(t *testing.T) {
	tests := []struct {
		name string
		body string
		code string
	}{
		{
			name: "subscription sharing wins over usage type",
			body: `{"error":{"type":"usage_limit_reached","code":"subscription_sharing_usage_limit_exceeded","resets_in_seconds":3600}}`,
			code: FailureSubscriptionLimit,
		},
		{
			name: "nested insufficient quota",
			body: `{"body":{"error":{"code":"insufficient_quota"}}}`,
			code: FailureBillingQuota,
		},
		{
			name: "credit balance exhausted",
			body: `{"error":{"code":"credit_balance_exhausted"}}`,
			code: FailureBillingQuota,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			code, quota := classifyFailure(http.StatusTooManyRequests, tt.body, quotaTestAt)
			if code != tt.code {
				t.Fatalf("code = %q, want %q", code, tt.code)
			}
			if !quota.Exhausted || quota.Short != nil || quota.Long != nil {
				t.Fatalf("quota = %+v", quota)
			}
		})
	}
}

func TestClassifyFailureOtherStatuses(t *testing.T) {
	tests := []struct {
		name   string
		status int
		body   string
		code   string
	}{
		{name: "unauthorized", status: 401, body: `{"error":"bad token"}`, code: FailureAuth},
		{name: "forbidden", status: 403, body: `{"error":"forbidden"}`, code: FailureAuth},
		{name: "network", status: 0, body: "connection refused", code: FailureNetwork},
		{name: "timeout", status: 0, body: "context deadline exceeded", code: FailureTimeout},
		{name: "request timeout", status: 408, code: FailureTimeout},
		{name: "upstream", status: 503, body: `{"error":{"type":"usage_limit_reached","resets_in_seconds":3600}}`, code: FailureUpstream},
		{name: "rejected", status: 400, body: `{"error":"bad request"}`, code: FailureRejected},
		{name: "success is not a failure", status: 200, body: `{}`, code: FailureUnknown},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			code, quota := classifyFailure(tt.status, tt.body, quotaTestAt)
			if code != tt.code {
				t.Fatalf("code = %q, want %q", code, tt.code)
			}
			if quota != (Quota{}) {
				t.Fatalf("quota = %+v, want zero", quota)
			}
		})
	}
}

func TestClassifyFailureNeverLeaksBodyOrPlan(t *testing.T) {
	body := `{"error":{"type":"usage_limit_reached","message":"Bearer SUPER_SECRET_TOKEN","plan_type":"pro\nAuthorization: SUPER_SECRET_TOKEN","resets_in_seconds":3600}}`
	code, quota := classifyFailure(http.StatusTooManyRequests, body, quotaTestAt)
	if code != FailureUsageLimit || !quota.Exhausted || quota.BlockedUntil != quotaTestAt+3600 {
		t.Fatalf("classification = (%q, %+v)", code, quota)
	}
	if quota.Plan != "unknown" || strings.Contains(quota.Plan, "SECRET") || strings.Contains(quota.Source, "SECRET") {
		t.Fatalf("sensitive plan/source leaked: %+v", quota)
	}
}

// --- mergeQuota ------------------------------------------------------------

func TestMergeQuotaIntoEmptyAndImmutability(t *testing.T) {
	incoming := Quota{
		Short:   quotaTestWindow(80, quotaTestAt+3600, 18000, quotaTestAt),
		Long:    quotaTestWindow(30, quotaTestAt+86400, 604800, quotaTestAt),
		Plan:    "pro",
		Source:  "usage",
		Updated: quotaTestAt,
	}
	merged, changed := mergeQuota(Quota{}, incoming, quotaTestAt)
	if !changed {
		t.Fatal("changed = false, want true")
	}
	requireQuotaWindow(t, "short", merged.Short, 80, quotaTestAt+3600, 18000, quotaTestAt)
	requireQuotaWindow(t, "long", merged.Long, 30, quotaTestAt+86400, 604800, quotaTestAt)
	if merged.Plan != "pro" || merged.Source != "usage" || merged.Updated != quotaTestAt {
		t.Fatalf("metadata = %+v", merged)
	}
	if merged.Short == incoming.Short || merged.Long == incoming.Long {
		t.Fatal("merged windows alias incoming pointers")
	}
	incoming.Short.Remaining = 1
	incoming.Long.Reset = 1
	if merged.Short.Remaining != 80 || merged.Long.Reset != quotaTestAt+86400 {
		t.Fatalf("mutating incoming changed merged: %+v", merged)
	}
	merged.Short.Remaining = 2
	if incoming.Short.Remaining != 1 {
		t.Fatalf("mutating merged changed incoming: %+v", incoming)
	}
	if _, changed := mergeQuota(Quota{}, Quota{}, quotaTestAt); changed {
		t.Fatal("zero into zero reported changed")
	}
}

func TestMergeQuotaNewerReplacesAndOlderIgnored(t *testing.T) {
	reset := quotaTestAt + 3600
	old := Quota{Short: quotaTestWindow(80, reset, 18000, quotaTestAt), Source: "usage", Updated: quotaTestAt}
	newer := Quota{Short: quotaTestWindow(40, reset, 18000, quotaTestAt+50), Plan: "pro", Source: "headers", Updated: quotaTestAt + 50}
	merged, changed := mergeQuota(old, newer, quotaTestAt+100)
	if !changed {
		t.Fatal("newer changed = false")
	}
	requireQuotaWindow(t, "short", merged.Short, 40, reset, 18000, quotaTestAt+50)
	if merged.Plan != "pro" || merged.Source != "headers" || merged.Updated != quotaTestAt+50 {
		t.Fatalf("metadata = %+v", merged)
	}
	requireQuotaWindow(t, "old unchanged", old.Short, 80, reset, 18000, quotaTestAt)

	older := Quota{Short: quotaTestWindow(90, reset, 18000, quotaTestAt+20), Plan: "plus", Source: "signals", Updated: quotaTestAt + 20}
	mergedAgain, changedAgain := mergeQuota(merged, older, quotaTestAt+100)
	if changedAgain {
		t.Fatal("older snapshot changed result")
	}
	if mergedAgain.Plan != "pro" || mergedAgain.Source != "headers" || mergedAgain.Updated != quotaTestAt+50 {
		t.Fatalf("older metadata overwrote newer: %+v", mergedAgain)
	}
	requireQuotaWindow(t, "short after older", mergedAgain.Short, 40, reset, 18000, quotaTestAt+50)
	if mergedAgain.Short == merged.Short {
		t.Fatal("merge returned aliased window pointer")
	}
}

func TestMergeQuotaPartialUpdatePreservesOtherWindow(t *testing.T) {
	shortReset, longReset := quotaTestAt+3600, quotaTestAt+86400
	old := Quota{
		Short:   quotaTestWindow(50, shortReset, 18000, quotaTestAt),
		Long:    quotaTestWindow(80, longReset, 604800, quotaTestAt),
		Source:  "usage",
		Updated: quotaTestAt,
	}
	incoming := Quota{Long: quotaTestWindow(70, longReset, 604800, quotaTestAt+10), Source: "signals", Updated: quotaTestAt + 10}
	merged, changed := mergeQuota(old, incoming, quotaTestAt+20)
	if !changed {
		t.Fatal("changed = false")
	}
	requireQuotaWindow(t, "short preserved", merged.Short, 50, shortReset, 18000, quotaTestAt)
	requireQuotaWindow(t, "long updated", merged.Long, 70, longReset, 604800, quotaTestAt+10)
	if merged.Updated != quotaTestAt+10 || merged.Source != "signals" {
		t.Fatalf("metadata = %+v", merged)
	}
	if old.Short == merged.Short || old.Long == merged.Long {
		t.Fatal("partial merge aliased old window pointers")
	}
}

func TestMergeQuotaSameWindowExhaustionCannotBeRevived(t *testing.T) {
	reset := quotaTestAt + 1000
	old := Quota{
		Short:        quotaTestWindow(0, reset, 18000, quotaTestAt),
		Exhausted:    true,
		BlockedUntil: reset,
		Source:       "usage",
		Updated:      quotaTestAt,
	}
	for _, tc := range []struct {
		name string
		at   int64
	}{
		{name: "newer same reset", at: quotaTestAt + 20},
		{name: "older snapshot", at: quotaTestAt - 20},
	} {
		t.Run(tc.name, func(t *testing.T) {
			incoming := Quota{Short: quotaTestWindow(50, reset, 18000, tc.at), Source: "usage", Updated: tc.at}
			merged, changed := mergeQuota(old, incoming, quotaTestAt+10)
			if changed {
				t.Fatal("exhausted window was changed")
			}
			requireQuotaWindow(t, "short", merged.Short, 0, reset, 18000, quotaTestAt)
			if !merged.Exhausted || merged.BlockedUntil != reset {
				t.Fatalf("exhaustion = %+v", merged)
			}
		})
	}

	// Expired window also cannot be revived with the same reset, and the
	// expired block is no longer active.
	expired := Quota{Short: quotaTestWindow(0, quotaTestAt+50, 18000, quotaTestAt), Source: "usage", Updated: quotaTestAt}
	merged, changed := mergeQuota(expired, Quota{Short: quotaTestWindow(50, quotaTestAt+50, 18000, quotaTestAt+80), Updated: quotaTestAt + 80}, quotaTestAt+100)
	if changed {
		t.Fatal("expired window revival changed result")
	}
	requireQuotaWindow(t, "expired short", merged.Short, 0, quotaTestAt+50, 18000, quotaTestAt)
	if merged.Exhausted || merged.BlockedUntil != 0 {
		t.Fatalf("expired exhaustion still active: %+v", merged)
	}
}

func TestMergeQuotaNewResetWindowClearsExhaustion(t *testing.T) {
	oldReset, newReset := quotaTestAt+1000, quotaTestAt+6000
	old := Quota{
		Short:        quotaTestWindow(0, oldReset, 18000, quotaTestAt),
		Exhausted:    true,
		BlockedUntil: oldReset,
		Source:       "usage",
		Updated:      quotaTestAt,
	}
	incoming := Quota{Short: quotaTestWindow(80, newReset, 18000, quotaTestAt+20), Source: "usage", Updated: quotaTestAt + 20}
	merged, changed := mergeQuota(old, incoming, quotaTestAt+30)
	if !changed {
		t.Fatal("changed = false")
	}
	requireQuotaWindow(t, "short", merged.Short, 80, newReset, 18000, quotaTestAt+20)
	if merged.Exhausted || merged.BlockedUntil != 0 {
		t.Fatalf("new window still blocked: %+v", merged)
	}
}

func TestMergeQuotaAllowsNewerCorrectionWithinNonExhaustedWindow(t *testing.T) {
	reset := quotaTestAt + 3600
	old := Quota{Short: quotaTestWindow(30, reset, 18000, quotaTestAt+50), Source: "usage", Updated: quotaTestAt + 50}
	incoming := Quota{Short: quotaTestWindow(70, reset, 18000, quotaTestAt+60), Source: "signals", Updated: quotaTestAt + 60}
	merged, changed := mergeQuota(old, incoming, quotaTestAt+100)
	if !changed {
		t.Fatal("changed = false")
	}
	requireQuotaWindow(t, "short", merged.Short, 70, reset, 18000, quotaTestAt+60)
	if merged.Short.Remaining == 0 || merged.Exhausted {
		t.Fatalf("unexpected exhaustion: %+v", merged)
	}
}

func TestMergeQuotaResetRegressionIsRejected(t *testing.T) {
	old := Quota{Short: quotaTestWindow(40, quotaTestAt+5000, 18000, quotaTestAt+50), Source: "usage", Updated: quotaTestAt + 50}
	incoming := Quota{Short: quotaTestWindow(90, quotaTestAt+4000, 18000, quotaTestAt+60), Plan: "plus", Source: "signals", Updated: quotaTestAt + 60}
	merged, changed := mergeQuota(old, incoming, quotaTestAt+100)
	if changed {
		t.Fatal("reset regression changed result")
	}
	requireQuotaWindow(t, "short", merged.Short, 40, quotaTestAt+5000, 18000, quotaTestAt+50)
	if merged.Plan != "" || merged.Source != "usage" || merged.Updated != quotaTestAt+50 {
		t.Fatalf("metadata changed on rejected window: %+v", merged)
	}
}

func TestMergeQuotaDerivesActiveBlockedUntilFromWindows(t *testing.T) {
	old := Quota{
		Short:   quotaTestWindow(0, quotaTestAt+1000, 18000, quotaTestAt),
		Long:    quotaTestWindow(0, quotaTestAt+5000, 604800, quotaTestAt),
		Source:  "usage",
		Updated: quotaTestAt,
	}
	merged, changed := mergeQuota(old, Quota{}, quotaTestAt+10)
	if !changed {
		t.Fatal("derivation changed = false")
	}
	if !merged.Exhausted || merged.BlockedUntil != quotaTestAt+5000 {
		t.Fatalf("derived exhaustion = %+v", merged)
	}
	if _, changed := mergeQuota(merged, Quota{}, quotaTestAt+10); changed {
		t.Fatal("already derived snapshot reported changed")
	}

	expired := Quota{
		Short:   quotaTestWindow(0, quotaTestAt-10, 18000, quotaTestAt-100),
		Long:    quotaTestWindow(50, quotaTestAt+5000, 604800, quotaTestAt-100),
		Source:  "usage",
		Updated: quotaTestAt - 100,
	}
	merged, _ = mergeQuota(expired, Quota{}, quotaTestAt)
	if merged.Exhausted || merged.BlockedUntil != 0 {
		t.Fatalf("expired window active: %+v", merged)
	}
	requireQuotaWindow(t, "expired short preserved", merged.Short, 0, quotaTestAt-10, 18000, quotaTestAt-100)
}

func TestMergeQuotaWindowBlockSurvivesPartialSiblingUpdate(t *testing.T) {
	shortReset, longReset := quotaTestAt+1000, quotaTestAt+5000
	old := Quota{
		Short:        quotaTestWindow(0, shortReset, 18000, quotaTestAt),
		Long:         quotaTestWindow(80, longReset, 604800, quotaTestAt),
		Exhausted:    true,
		BlockedUntil: shortReset,
		Source:       "usage",
		Updated:      quotaTestAt,
	}
	incoming := Quota{Long: quotaTestWindow(60, longReset, 604800, quotaTestAt+20), Source: "usage", Updated: quotaTestAt + 20}
	merged, changed := mergeQuota(old, incoming, quotaTestAt+30)
	if !changed {
		t.Fatal("changed = false")
	}
	requireQuotaWindow(t, "short still exhausted", merged.Short, 0, shortReset, 18000, quotaTestAt)
	requireQuotaWindow(t, "long updated", merged.Long, 60, longReset, 604800, quotaTestAt+20)
	if !merged.Exhausted || merged.BlockedUntil != shortReset {
		t.Fatalf("block lost: %+v", merged)
	}
}

func TestMergeQuotaAccountMarkerPersistenceAndNewCycle(t *testing.T) {
	deadline := quotaTestAt + 7200
	old := Quota{Exhausted: true, BlockedUntil: deadline, Source: "failure", Updated: quotaTestAt}
	now := quotaTestAt + 10

	// Same cycle: one reset equals the deadline, so the marker remains even
	// though the usage snapshot itself reports availability.
	sameCycle := Quota{
		Short:   quotaTestWindow(80, quotaTestAt+1800, 18000, quotaTestAt+20),
		Long:    quotaTestWindow(50, deadline, 604800, quotaTestAt+20),
		Source:  "usage",
		Updated: quotaTestAt + 20,
	}
	merged, _ := mergeQuota(old, sameCycle, now)
	if !merged.Exhausted || merged.BlockedUntil != deadline {
		t.Fatalf("same-cycle snapshot cleared marker: %+v", merged)
	}
	requireQuotaWindow(t, "short updated", merged.Short, 80, quotaTestAt+1800, 18000, quotaTestAt+20)
	if merged.Updated != quotaTestAt+20 || merged.Source != "usage" {
		t.Fatalf("metadata = %+v", merged)
	}

	// Partial update before the deadline must not clear a marker whose window
	// may be the omitted one.
	partial := Quota{Short: quotaTestWindow(90, deadline+5000, 18000, quotaTestAt+20), Source: "headers", Updated: quotaTestAt + 20}
	merged, _ = mergeQuota(old, partial, now)
	if !merged.Exhausted || merged.BlockedUntil != deadline {
		t.Fatalf("partial snapshot cleared marker: %+v", merged)
	}

	// Both windows moved beyond the old deadline: a new cycle.
	newCycle := Quota{
		Short:   quotaTestWindow(80, deadline+100, 18000, quotaTestAt+30),
		Long:    quotaTestWindow(50, deadline+86400, 604800, quotaTestAt+30),
		Source:  "usage",
		Updated: quotaTestAt + 30,
	}
	merged, _ = mergeQuota(old, newCycle, now)
	if merged.Exhausted || merged.BlockedUntil != 0 {
		t.Fatalf("new cycle kept marker: %+v", merged)
	}
	requireQuotaWindow(t, "short new cycle", merged.Short, 80, deadline+100, 18000, quotaTestAt+30)

	// A plan-only newer observation is not enough to clear exhaustion.
	planOnly := Quota{Plan: "pro", Source: "usage", Updated: quotaTestAt + 30}
	merged, _ = mergeQuota(old, planOnly, now)
	if !merged.Exhausted || merged.BlockedUntil != deadline {
		t.Fatalf("plan-only cleared marker: %+v", merged)
	}

	// At the deadline the marker expires without any new quota data.
	merged, changed := mergeQuota(old, Quota{}, deadline)
	if !changed || merged.Exhausted || merged.BlockedUntil != 0 {
		t.Fatalf("expired marker = %+v changed=%v", merged, changed)
	}
}

func TestMergeQuotaUnknownDeadlineMarker(t *testing.T) {
	old := Quota{Exhausted: true, Source: "failure", Updated: quotaTestAt}
	now := quotaTestAt + 10

	planOnly := Quota{Plan: "pro", Source: "usage", Updated: quotaTestAt + 20}
	merged, _ := mergeQuota(old, planOnly, now)
	if !merged.Exhausted || merged.BlockedUntil != 0 {
		t.Fatalf("plan-only cleared unknown marker: %+v", merged)
	}
	olderSnapshot := Quota{Short: quotaTestWindow(50, quotaTestAt+3600, 18000, quotaTestAt-5), Source: "usage", Updated: quotaTestAt - 5}
	merged, _ = mergeQuota(old, olderSnapshot, now)
	if !merged.Exhausted || merged.BlockedUntil != 0 {
		t.Fatalf("older snapshot cleared unknown marker: %+v", merged)
	}
	if merged.Short != nil {
		t.Fatalf("older snapshot filled missing window: %+v", merged.Short)
	}
	newerSnapshot := Quota{Short: quotaTestWindow(50, quotaTestAt+3600, 18000, quotaTestAt+20), Source: "usage", Updated: quotaTestAt + 20}
	merged, _ = mergeQuota(old, newerSnapshot, now)
	if merged.Exhausted || merged.BlockedUntil != 0 {
		t.Fatalf("newer window snapshot kept unknown marker: %+v", merged)
	}
	requireQuotaWindow(t, "short", merged.Short, 50, quotaTestAt+3600, 18000, quotaTestAt+20)
}

func TestMergeQuotaMarkerTimestampAndDeadlineMonotonicity(t *testing.T) {
	old := Quota{Source: "usage", Short: quotaTestWindow(80, quotaTestAt+3600, 18000, quotaTestAt+20), Updated: quotaTestAt + 20}
	olderMarker := Quota{Exhausted: true, BlockedUntil: quotaTestAt + 7200, Source: "failure", Updated: quotaTestAt + 10}
	merged, changed := mergeQuota(old, olderMarker, quotaTestAt+30)
	if changed {
		t.Fatal("older failure marker changed state")
	}
	if merged.Exhausted || merged.BlockedUntil != 0 {
		t.Fatalf("older marker applied: %+v", merged)
	}

	active := Quota{Exhausted: true, BlockedUntil: quotaTestAt + 7200, Source: "failure", Updated: quotaTestAt}
	weaker := Quota{Exhausted: true, BlockedUntil: quotaTestAt + 3600, Source: "failure", Updated: quotaTestAt + 10}
	merged, _ = mergeQuota(active, weaker, quotaTestAt+20)
	if !merged.Exhausted || merged.BlockedUntil != quotaTestAt+7200 {
		t.Fatalf("newer marker shortened confirmed deadline: %+v", merged)
	}
	stronger := Quota{Exhausted: true, BlockedUntil: quotaTestAt + 9000, Source: "failure", Updated: quotaTestAt + 20}
	merged, _ = mergeQuota(merged, stronger, quotaTestAt+30)
	if !merged.Exhausted || merged.BlockedUntil != quotaTestAt+9000 {
		t.Fatalf("newer marker did not extend deadline: %+v", merged)
	}
}

func TestMergeQuotaPlanAndSourceRules(t *testing.T) {
	old := Quota{
		Short:   quotaTestWindow(80, quotaTestAt+3600, 18000, quotaTestAt+20),
		Plan:    "pro",
		Source:  "usage",
		Updated: quotaTestAt + 20,
	}
	// A newer unknown plan must not erase a known plan, while its window is
	// still accepted.
	incoming := Quota{
		Short:   quotaTestWindow(70, quotaTestAt+3600, 18000, quotaTestAt+30),
		Plan:    "unknown",
		Source:  "Bearer token leak",
		Updated: quotaTestAt + 30,
	}
	merged, changed := mergeQuota(old, incoming, quotaTestAt+40)
	if !changed {
		t.Fatal("changed = false")
	}
	if merged.Plan != "pro" {
		t.Fatalf("plan = %q, want pro", merged.Plan)
	}
	if merged.Source != "usage" {
		t.Fatalf("invalid source accepted: %q", merged.Source)
	}
	requireQuotaWindow(t, "short", merged.Short, 70, quotaTestAt+3600, 18000, quotaTestAt+30)

	newerPlan := Quota{Plan: "team", Source: "signals", Updated: quotaTestAt + 50}
	merged, changed = mergeQuota(merged, newerPlan, quotaTestAt+60)
	if !changed || merged.Plan != "team" || merged.Source != "signals" || merged.Updated != quotaTestAt+50 {
		t.Fatalf("newer plan not applied: %+v changed=%v", merged, changed)
	}
	requireQuotaWindow(t, "short preserved", merged.Short, 70, quotaTestAt+3600, 18000, quotaTestAt+30)
}

func TestMergeQuotaIgnoresInvalidIncomingWindows(t *testing.T) {
	old := Quota{
		Short:   quotaTestWindow(80, quotaTestAt+3600, 18000, quotaTestAt),
		Long:    quotaTestWindow(40, quotaTestAt+86400, 604800, quotaTestAt),
		Source:  "usage",
		Updated: quotaTestAt,
	}
	incoming := Quota{
		Short:   quotaTestWindow(math.NaN(), quotaTestAt+5000, 18000, quotaTestAt+10),
		Long:    quotaTestWindow(150, quotaTestAt+90000, 604800, quotaTestAt+10),
		Source:  "signals",
		Updated: quotaTestAt + 10,
	}
	merged, changed := mergeQuota(old, incoming, quotaTestAt+20)
	if changed {
		t.Fatal("invalid windows changed result")
	}
	requireQuotaWindow(t, "short", merged.Short, 80, quotaTestAt+3600, 18000, quotaTestAt)
	requireQuotaWindow(t, "long", merged.Long, 40, quotaTestAt+86400, 604800, quotaTestAt)
	if merged.Updated != quotaTestAt || merged.Source != "usage" {
		t.Fatalf("metadata = %+v", merged)
	}

	badShape := Quota{
		Short:   quotaTestWindow(50, quotaTestAt+5000, -1, quotaTestAt+10),
		Long:    quotaTestWindow(50, quotaTestAt+90000, maxWindowSeconds+1, quotaTestAt+10),
		Source:  "signals",
		Updated: quotaTestAt + 10,
	}
	if _, changed := mergeQuota(old, badShape, quotaTestAt+20); changed {
		t.Fatal("invalid shape changed result")
	}
}

func TestMergeQuotaOlderSnapshotDoesNotFillMissingWindow(t *testing.T) {
	old := Quota{
		Long:    quotaTestWindow(40, quotaTestAt+86400, 604800, quotaTestAt+50),
		Source:  "usage",
		Updated: quotaTestAt + 50,
	}
	older := Quota{
		Short:   quotaTestWindow(50, quotaTestAt+3600, 18000, quotaTestAt+40),
		Source:  "signals",
		Updated: quotaTestAt + 40,
	}
	merged, changed := mergeQuota(old, older, quotaTestAt+100)
	if changed {
		t.Fatal("older snapshot changed result")
	}
	if merged.Short != nil {
		t.Fatalf("older snapshot filled missing short: %+v", merged.Short)
	}
	requireQuotaWindow(t, "long", merged.Long, 40, quotaTestAt+86400, 604800, quotaTestAt+50)
	if merged.Updated != quotaTestAt+50 || merged.Source != "usage" {
		t.Fatalf("metadata = %+v", merged)
	}
}

func TestMergeQuotaUnknownRemainingIsAbsentWindowNotZero(t *testing.T) {
	old := Quota{Long: quotaTestWindow(40, quotaTestAt+86400, 604800, quotaTestAt), Source: "usage", Updated: quotaTestAt}
	incoming := Quota{Short: nil, Long: nil, Source: "signals", Updated: quotaTestAt + 30}
	merged, changed := mergeQuota(old, incoming, quotaTestAt+40)
	if changed {
		t.Fatal("empty observation changed state")
	}
	if merged.Short != nil {
		t.Fatalf("missing short became %+v", merged.Short)
	}
	requireQuotaWindow(t, "long", merged.Long, 40, quotaTestAt+86400, 604800, quotaTestAt)
	if merged.BlockedUntil != 0 || merged.Exhausted {
		t.Fatalf("missing data treated as exhaustion: %+v", merged)
	}
}
