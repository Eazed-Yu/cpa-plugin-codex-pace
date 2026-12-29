package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Quota failure codes are deliberately short, stable identifiers. They never
// contain upstream messages, request data or credential material.
const (
	FailureRateLimited       = "rate_limited"
	FailureUsageLimit        = "usage_limit"
	FailureSubscriptionLimit = "subscription_limit"
	FailureBillingQuota      = "billing_quota"
	FailureAuth              = "auth"
	FailureNetwork           = "network"
	FailureTimeout           = "timeout"
	FailureUpstream          = "upstream"
	FailureRejected          = "rejected"
	FailureUnknown           = "unknown"
)

// Parsing errors are sentinels so callers cannot accidentally log or display a
// body fragment attached to an error.
var (
	ErrInvalidQuotaJSON = errors.New("invalid quota JSON")
	ErrNoQuotaData      = errors.New("no usable quota data")
)

const (
	shortWindowBoundarySeconds = 7 * 24 * 60 * 60
	fiveHourWindowSeconds      = 5 * 60 * 60
	weeklyWindowSeconds        = 7 * 24 * 60 * 60
	minWindowSeconds           = 60
	maxWindowSeconds           = 400 * 24 * 60 * 60
	resetConflictTolerance     = 300
	maxQuotaJSONBytes          = 4 << 20
	maxFailureJSONBytes        = 256 << 10
	maxHeaderValueBytes        = 256
	maxPlanLabelBytes          = 32
	maxSourceLabelBytes        = 24
	millisecondsThreshold      = 100_000_000_000
)

// Window is one quota allowance snapshot. Remaining is a percentage in the
// range 0..100, Reset is an absolute Unix-second deadline, Seconds is the
// window length (0 when upstream omitted it) and At is the observation time.
// A missing Window pointer means unknown; Remaining == 0 means confirmed
// exhaustion of that window, never "missing data".
type Window struct {
	Remaining float64 `json:"remaining"`
	Reset     int64   `json:"reset"`
	Seconds   int64   `json:"seconds"`
	At        int64   `json:"at"`
}

// Quota is the merged, sanitized quota state for one credential. Short is a
// window shorter than seven days (normally five hours); Long is a weekly,
// monthly or longer budget window. BlockedUntil is the latest reset deadline
// of any active confirmed exhaustion. Exhausted without a positive
// BlockedUntil means a confirmed account-level limit with an unknown or not
// yet proven recovery deadline; callers should use CPA's own cooldown rather
// than inventing one. Source and Plan are short sanitized labels.
type Quota struct {
	Short        *Window `json:"short,omitempty"`
	Long         *Window `json:"long,omitempty"`
	Plan         string  `json:"plan"`
	Source       string  `json:"source"`
	Updated      int64   `json:"updated"`
	BlockedUntil int64   `json:"blockedUntil,omitempty"`
	Exhausted    bool    `json:"exhausted,omitempty"`
}

type windowRole uint8

const (
	roleShort windowRole = iota
	roleLong
)

type windowCandidate struct {
	window        Window
	role          windowRole
	durationKnown bool
}

func validUnix(at int64) int64 {
	if at > 0 {
		return at
	}
	return time.Now().Unix()
}

func quotaTime(q Quota) int64 {
	t := q.Updated
	if q.Short != nil && q.Short.At > t {
		t = q.Short.At
	}
	if q.Long != nil && q.Long.At > t {
		t = q.Long.At
	}
	return t
}

func windowAt(w *Window, base int64) int64 {
	if w != nil && w.At > 0 {
		return w.At
	}
	return base
}

func copyWindow(w *Window) *Window {
	if w == nil {
		return nil
	}
	copied := *w
	return &copied
}

func copyQuota(q Quota) Quota {
	q.Short = copyWindow(q.Short)
	q.Long = copyWindow(q.Long)
	return q
}

// --- JSON helpers ---------------------------------------------------------

func decodeJSONObject(data []byte) (map[string]any, error) {
	if len(data) == 0 || len(data) > maxQuotaJSONBytes {
		return nil, ErrInvalidQuotaJSON
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	var value any
	if errDecode := decoder.Decode(&value); errDecode != nil {
		return nil, ErrInvalidQuotaJSON
	}
	var trailing any
	if errTrailing := decoder.Decode(&trailing); errTrailing != io.EOF {
		return nil, ErrInvalidQuotaJSON
	}
	object, ok := value.(map[string]any)
	if !ok {
		return nil, ErrInvalidQuotaJSON
	}
	return object, nil
}

func parseFloatString(raw string) (float64, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return 0, false
	}
	value, errParse := strconv.ParseFloat(raw, 64)
	if errParse != nil || math.IsNaN(value) || math.IsInf(value, 0) {
		return 0, false
	}
	return value, true
}

func numberFromAny(value any) (float64, bool) {
	switch typed := value.(type) {
	case json.Number:
		return parseFloatString(string(typed))
	case string:
		return parseFloatString(typed)
	case float64:
		if math.IsNaN(typed) || math.IsInf(typed, 0) {
			return 0, false
		}
		return typed, true
	case float32:
		converted := float64(typed)
		if math.IsNaN(converted) || math.IsInf(converted, 0) {
			return 0, false
		}
		return converted, true
	case int:
		return float64(typed), true
	case int64:
		return float64(typed), true
	case int32:
		return float64(typed), true
	case uint:
		return float64(typed), true
	case uint64:
		return float64(typed), true
	case uint32:
		return float64(typed), true
	default:
		return 0, false
	}
}

// lookupNumber returns (value, present, valid). When multiple aliases are
// present with different values the lookup is treated as a conflict.
func lookupNumber(object map[string]any, keys ...string) (float64, bool, bool) {
	var (
		found bool
		value float64
	)
	for _, key := range keys {
		raw, exists := object[key]
		if !exists || raw == nil {
			continue
		}
		if text, okString := raw.(string); okString && strings.TrimSpace(text) == "" {
			continue
		}
		parsed, okParse := numberFromAny(raw)
		if !okParse {
			return 0, true, false
		}
		if found && parsed != value {
			return 0, true, false
		}
		found = true
		value = parsed
	}
	return value, found, found
}

func lookupString(object map[string]any, keys ...string) (string, bool, bool) {
	var (
		found bool
		value string
	)
	for _, key := range keys {
		raw, exists := object[key]
		if !exists || raw == nil {
			continue
		}
		text, okString := raw.(string)
		if !okString {
			return "", true, false
		}
		if found && text != value {
			return "", true, false
		}
		found = true
		value = text
	}
	return value, found, found
}

func lookupBool(object map[string]any, keys ...string) (bool, bool, bool) {
	var (
		found bool
		value bool
	)
	for _, key := range keys {
		raw, exists := object[key]
		if !exists || raw == nil {
			continue
		}
		parsed, okBool := raw.(bool)
		if !okBool {
			return false, true, false
		}
		if found && parsed != value {
			return false, true, false
		}
		found = true
		value = parsed
	}
	return value, found, found
}

// lookupObject returns (object, present, valid). A present non-object value is
// reported as invalid so malformed fields are not silently replaced by an
// alias or a default.
func lookupObject(object map[string]any, keys ...string) (map[string]any, bool, bool) {
	for _, key := range keys {
		raw, exists := object[key]
		if !exists || raw == nil {
			continue
		}
		child, okObject := raw.(map[string]any)
		if !okObject {
			return nil, true, false
		}
		return child, true, true
	}
	return nil, false, true
}

// --- Labels and percentages -----------------------------------------------

func isSimpleLabel(value string, allowDot bool) bool {
	if value == "" {
		return false
	}
	for _, char := range value {
		switch {
		case char >= 'a' && char <= 'z':
		case char >= '0' && char <= '9':
		case char == '_' || char == '-':
		case allowDot && char == '.':
		default:
			return false
		}
	}
	return true
}

func sanitizePlan(raw string) string {
	cleaned := strings.ToLower(strings.TrimSpace(raw))
	if cleaned == "" {
		return ""
	}
	if len(cleaned) > maxPlanLabelBytes || !isSimpleLabel(cleaned, true) {
		return "unknown"
	}
	return cleaned
}

func sanitizeSource(raw string) string {
	cleaned := strings.ToLower(strings.TrimSpace(raw))
	if cleaned == "" || len(cleaned) > maxSourceLabelBytes || !isSimpleLabel(cleaned, false) {
		return ""
	}
	return cleaned
}

func normalizePercent(value float64) (float64, bool) {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return 0, false
	}
	if value < -1e-9 || value > 100+1e-9 {
		return 0, false
	}
	if value < 0 {
		value = 0
	}
	if value > 100 {
		value = 100
	}
	return value, true
}

// --- Reset validation ------------------------------------------------------

func normalizeAbsoluteUnix(raw float64) (int64, bool) {
	if math.IsNaN(raw) || math.IsInf(raw, 0) {
		return 0, false
	}
	if raw > millisecondsThreshold {
		raw /= 1000
	}
	seconds := math.Round(raw)
	if seconds <= 0 || seconds > float64(math.MaxInt64) {
		return 0, false
	}
	return int64(seconds), true
}

func parseAbsoluteTimeString(raw string) (int64, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return 0, false
	}
	if value, okNumber := parseFloatString(trimmed); okNumber {
		return normalizeAbsoluteUnix(value)
	}
	parsed, errParse := time.Parse(time.RFC3339Nano, trimmed)
	if errParse != nil {
		return 0, false
	}
	return parsed.Unix(), true
}

// lookupAbsoluteReset returns (unix seconds, present, valid). Zero and blank
// values count as absent; malformed or conflicting aliases are invalid.
func lookupAbsoluteReset(object map[string]any, keys ...string) (int64, bool, bool) {
	var (
		found bool
		value int64
	)
	for _, key := range keys {
		raw, exists := object[key]
		if !exists || raw == nil {
			continue
		}
		var (
			parsed int64
			ok     bool
		)
		switch typed := raw.(type) {
		case string:
			trimmed := strings.TrimSpace(typed)
			if trimmed == "" {
				continue
			}
			if number, okNumber := parseFloatString(trimmed); okNumber {
				if number == 0 {
					continue
				}
				parsed, ok = normalizeAbsoluteUnix(number)
			} else {
				parsed, ok = parseAbsoluteTimeString(trimmed)
			}
		default:
			number, okNumber := numberFromAny(typed)
			if !okNumber {
				return 0, true, false
			}
			if number == 0 {
				continue
			}
			parsed, ok = normalizeAbsoluteUnix(number)
		}
		if !ok {
			return 0, true, false
		}
		if found && parsed != value {
			return 0, true, false
		}
		found = true
		value = parsed
	}
	return value, found, found
}

// parseResetFields resolves an absolute reset and a relative offset. It
// returns (reset, present, valid). An absolute value wins when both are
// present and agree within five minutes; larger disagreements are rejected.
func parseResetFields(object map[string]any, at int64, absKeys, relKeys []string) (int64, bool, bool) {
	absolute, absPresent, absValid := lookupAbsoluteReset(object, absKeys...)
	relative, relPresent, relValid := lookupNumber(object, relKeys...)
	if (absPresent && !absValid) || (relPresent && !relValid) {
		return 0, true, false
	}
	if !absPresent && !relPresent {
		return 0, false, true
	}
	var relReset int64
	if relPresent {
		if relative < 0 || relative > maxWindowSeconds {
			return 0, true, false
		}
		relReset = at + int64(math.Round(relative))
	}
	reset := absolute
	if !absPresent {
		reset = relReset
	} else if relPresent {
		diff := absolute - relReset
		if diff < 0 {
			diff = -diff
		}
		if diff > resetConflictTolerance {
			return 0, true, false
		}
	}
	if reset <= 0 || reset > at+maxWindowSeconds {
		return 0, true, false
	}
	if at-maxWindowSeconds > 0 && reset < at-maxWindowSeconds {
		return 0, true, false
	}
	return reset, true, true
}

// --- Window parsing --------------------------------------------------------

func parseWindowPercent(object map[string]any) (float64, bool) {
	usedValue, usedPresent, usedValid := lookupNumber(object, "used_percent", "usedPercent")
	remainingValue, remainingPresent, remainingValid := lookupNumber(object, "remaining_percent", "remainingPercent")
	if (usedPresent && !usedValid) || (remainingPresent && !remainingValid) {
		return 0, false
	}
	if usedPresent && remainingPresent {
		used, okUsed := normalizePercent(usedValue)
		remaining, okRemaining := normalizePercent(remainingValue)
		if !okUsed || !okRemaining || math.Abs((used+remaining)-100) > 1 {
			return 0, false
		}
		return remaining, true
	}
	if usedPresent {
		used, okUsed := normalizePercent(usedValue)
		if !okUsed {
			return 0, false
		}
		remaining, okRemaining := normalizePercent(100 - used)
		return remaining, okRemaining
	}
	if remainingPresent {
		return normalizePercent(remainingValue)
	}
	// An explicit per-window allowed=false with no percentage is still a
	// confirmed empty window. An envelope limit_reached flag is not applied to
	// every window, because it may describe only one of several allowances.
	allowed, allowedPresent, allowedValid := lookupBool(object, "allowed")
	if allowedPresent && allowedValid && !allowed {
		return 0, true
	}
	return 0, false
}

// parseWindowDuration returns (seconds, known, valid). Missing duration is
// valid but unknown (known=false); malformed or out-of-range duration is not.
func parseWindowDuration(object map[string]any) (int64, bool, bool) {
	secondsValue, secondsPresent, secondsValid := lookupNumber(object,
		"limit_window_seconds", "limitWindowSeconds", "window_seconds", "windowSeconds")
	minutesValue, minutesPresent, minutesValid := lookupNumber(object, "window_minutes", "windowMinutes")
	if (secondsPresent && !secondsValid) || (minutesPresent && !minutesValid) {
		return 0, false, false
	}
	if !secondsPresent && !minutesPresent {
		return 0, false, true
	}
	var (
		seconds int64
		known   bool
	)
	if secondsPresent {
		seconds = int64(math.Round(secondsValue))
		known = true
	}
	if minutesPresent {
		fromMinutes := int64(math.Round(minutesValue * 60))
		if known {
			diff := seconds - fromMinutes
			if diff < 0 {
				diff = -diff
			}
			if diff > 1 {
				return 0, false, false
			}
		} else {
			seconds = fromMinutes
			known = true
		}
	}
	if !known || seconds < minWindowSeconds || seconds > maxWindowSeconds {
		return 0, false, false
	}
	return seconds, true, true
}

func roleForHint(hint windowRole, seconds int64, durationKnown bool) windowRole {
	if !durationKnown {
		return hint
	}
	if seconds < shortWindowBoundarySeconds {
		return roleShort
	}
	return roleLong
}

func parseWindowObject(object map[string]any, at int64, hint windowRole, absKeys, relKeys []string) (windowCandidate, bool) {
	remaining, okPercent := parseWindowPercent(object)
	if !okPercent {
		return windowCandidate{}, false
	}
	seconds, durationKnown, okDuration := parseWindowDuration(object)
	if !okDuration {
		return windowCandidate{}, false
	}
	reset, resetPresent, okReset := parseResetFields(object, at, absKeys, relKeys)
	if !resetPresent || !okReset {
		return windowCandidate{}, false
	}
	return windowCandidate{
		window: Window{
			Remaining: remaining,
			Reset:     reset,
			Seconds:   seconds,
			At:        at,
		},
		role:          roleForHint(hint, seconds, durationKnown),
		durationKnown: durationKnown,
	}, true
}

func betterCandidate(candidate, current windowCandidate, long bool) bool {
	if candidate.durationKnown != current.durationKnown {
		return candidate.durationKnown
	}
	if !candidate.durationKnown {
		return false
	}
	if long {
		candidateWeekly := candidate.window.Seconds == weeklyWindowSeconds
		currentWeekly := current.window.Seconds == weeklyWindowSeconds
		if candidateWeekly != currentWeekly {
			return candidateWeekly
		}
		return candidate.window.Seconds < current.window.Seconds
	}
	candidateFiveHour := candidate.window.Seconds == fiveHourWindowSeconds
	currentFiveHour := current.window.Seconds == fiveHourWindowSeconds
	if candidateFiveHour != currentFiveHour {
		return candidateFiveHour
	}
	return candidate.window.Seconds < current.window.Seconds
}

// selectWindows maps cards onto the short and long slots by real duration.
// Exact five-hour and weekly windows win ties; the slot hint is only used when
// upstream omitted a duration entirely.
func selectWindows(candidates []windowCandidate) (*Window, *Window) {
	shortIndex, longIndex := -1, -1
	for index, candidate := range candidates {
		switch candidate.role {
		case roleShort:
			if shortIndex < 0 || betterCandidate(candidate, candidates[shortIndex], false) {
				shortIndex = index
			}
		case roleLong:
			if longIndex < 0 || betterCandidate(candidate, candidates[longIndex], true) {
				longIndex = index
			}
		}
	}
	var shortWindow, longWindow *Window
	if shortIndex >= 0 {
		copied := candidates[shortIndex].window
		shortWindow = &copied
	}
	if longIndex >= 0 {
		copied := candidates[longIndex].window
		longWindow = &copied
	}
	return shortWindow, longWindow
}

func planFromObject(object map[string]any) (string, bool) {
	raw, present, valid := lookupString(object, "plan_type", "planType")
	if !present {
		return "", false
	}
	if !valid {
		return "unknown", true
	}
	return sanitizePlan(raw), true
}

func parseRateLimitCandidates(rateLimit map[string]any, at int64) []windowCandidate {
	candidates := make([]windowCandidate, 0, 2)
	primary, primaryPresent, primaryValid := lookupObject(rateLimit, "primary_window", "primaryWindow", "primary")
	if primaryPresent && primaryValid {
		if candidate, ok := parseWindowObject(primary, at, roleShort,
			[]string{"reset_at", "resetAt"}, []string{"reset_after_seconds", "resetAfterSeconds"}); ok {
			candidates = append(candidates, candidate)
		}
	}
	secondary, secondaryPresent, secondaryValid := lookupObject(rateLimit, "secondary_window", "secondaryWindow", "secondary")
	if secondaryPresent && secondaryValid {
		if candidate, ok := parseWindowObject(secondary, at, roleLong,
			[]string{"reset_at", "resetAt"}, []string{"reset_after_seconds", "resetAfterSeconds"}); ok {
			candidates = append(candidates, candidate)
		}
	}
	return candidates
}

func findRateLimitObject(root map[string]any) (map[string]any, string, bool) {
	if object, present, valid := lookupObject(root, "rate_limit", "rateLimit"); present {
		if !valid {
			return nil, "usage", true
		}
		return object, "usage", true
	}
	if object, present, valid := lookupObject(root, "rate_limits", "rateLimits"); present {
		if !valid {
			return nil, "event", true
		}
		return object, "event", true
	}
	if wrapper, okWrapper := root["data"].(map[string]any); okWrapper {
		return findRateLimitObject(wrapper)
	}
	return nil, "", false
}

// parseUsage parses a Codex wham/usage document or a codex.rate_limits event.
// It accepts snake_case and camelCase aliases, validates reset arithmetic and
// classifies windows by their real duration rather than by slot name. Windows
// with malformed or contradictory fields are dropped rather than repaired into
// a false zero.
func parseUsage(body []byte, at int64) (Quota, error) {
	at = validUnix(at)
	root, errDecode := decodeJSONObject(body)
	if errDecode != nil {
		return Quota{}, errDecode
	}
	quota := Quota{Source: "usage", Updated: at}
	if plan, present := planFromObject(root); present {
		quota.Plan = plan
	}
	rateLimit, source, foundRateLimit := findRateLimitObject(root)
	if foundRateLimit {
		quota.Source = source
		if rateLimit != nil {
			if quota.Plan == "" {
				if plan, present := planFromObject(rateLimit); present {
					quota.Plan = plan
				}
			}
			quota.Short, quota.Long = selectWindows(parseRateLimitCandidates(rateLimit, at))
		}
	}
	if quota.Short == nil && quota.Long == nil && quota.Plan == "" {
		return Quota{}, ErrNoQuotaData
	}
	return quota, nil
}

// --- Response header / CPA signal parsing ---------------------------------

func isHeaderName(value string) bool {
	if value == "" || len(value) > 64 {
		return false
	}
	for index := 0; index < len(value); index++ {
		char := value[index]
		if (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') ||
			(char >= '0' && char <= '9') || char == '-' {
			continue
		}
		return false
	}
	return true
}

func validHeaderText(value string) bool {
	if value == "" || len(value) > maxHeaderValueBytes {
		return false
	}
	for _, char := range value {
		if char < 0x20 || char == 0x7f {
			return false
		}
	}
	return true
}

// headerValue returns (raw trimmed value, present, valid). The final value of a
// multi-valued header wins. Blank values count as absent.
func headerValue(headers http.Header, name string) (string, bool, bool) {
	if len(headers) == 0 {
		return "", false, false
	}
	values, exists := headers[http.CanonicalHeaderKey(name)]
	if !exists {
		for key, candidateValues := range headers {
			if strings.EqualFold(key, name) {
				values = candidateValues
				exists = true
				break
			}
		}
	}
	if !exists || len(values) == 0 {
		return "", false, false
	}
	raw := strings.TrimSpace(values[len(values)-1])
	if raw == "" {
		return "", false, false
	}
	return raw, true, validHeaderText(raw)
}

func parseHeaderDuration(headers http.Header, prefix string) (int64, bool, bool) {
	secondsRaw, secondsPresent, secondsTextValid := headerValue(headers, prefix+"Window-Seconds")
	minutesRaw, minutesPresent, minutesTextValid := headerValue(headers, prefix+"Window-Minutes")
	if (secondsPresent && !secondsTextValid) || (minutesPresent && !minutesTextValid) {
		return 0, false, false
	}
	if !secondsPresent && !minutesPresent {
		return 0, false, true
	}
	var (
		seconds int64
		known   bool
	)
	if secondsPresent {
		value, okParse := parseFloatString(secondsRaw)
		if !okParse {
			return 0, false, false
		}
		seconds = int64(math.Round(value))
		known = true
	}
	if minutesPresent {
		value, okParse := parseFloatString(minutesRaw)
		if !okParse {
			return 0, false, false
		}
		fromMinutes := int64(math.Round(value * 60))
		if known {
			diff := seconds - fromMinutes
			if diff < 0 {
				diff = -diff
			}
			if diff > 1 {
				return 0, false, false
			}
		} else {
			seconds = fromMinutes
			known = true
		}
	}
	if !known || seconds < minWindowSeconds || seconds > maxWindowSeconds {
		return 0, false, false
	}
	return seconds, true, true
}

func parseHeaderReset(headers http.Header, prefix string, at int64) (int64, bool, bool) {
	absRaw, absPresent, absTextValid := headerValue(headers, prefix+"Reset-At")
	relRaw, relPresent, relTextValid := headerValue(headers, prefix+"Reset-After-Seconds")
	if (absPresent && !absTextValid) || (relPresent && !relTextValid) {
		return 0, true, false
	}
	var (
		absolute   int64
		relative   int64
		absValid   bool
		relValid   bool
		absSeen    bool
		relativeOK bool
	)
	if absPresent {
		if numeric, okNumeric := parseFloatString(absRaw); okNumeric && numeric == 0 {
			absPresent = false
		} else {
			absolute, absValid = parseAbsoluteTimeString(absRaw)
			if !absValid {
				return 0, true, false
			}
			absSeen = true
		}
	}
	if !absPresent && !relPresent {
		return 0, false, true
	}
	if relPresent {
		value, okParse := parseFloatString(relRaw)
		if !okParse || value < 0 || value > maxWindowSeconds {
			return 0, true, false
		}
		relative = at + int64(math.Round(value))
		relValid = true
		relativeOK = true
	}
	if !absSeen && !relativeOK {
		return 0, false, true
	}
	reset := absolute
	if !absSeen {
		reset = relative
	} else if relValid {
		diff := absolute - relative
		if diff < 0 {
			diff = -diff
		}
		if diff > resetConflictTolerance {
			return 0, true, false
		}
	}
	if reset <= 0 || reset > at+maxWindowSeconds {
		return 0, true, false
	}
	if at-maxWindowSeconds > 0 && reset < at-maxWindowSeconds {
		return 0, true, false
	}
	return reset, true, true
}

func parseCodexHeaders(headers http.Header, at int64, source string) Quota {
	at = validUnix(at)
	plan := ""
	if raw, present, valid := headerValue(headers, "X-Codex-Plan-Type"); present {
		if valid {
			plan = sanitizePlan(raw)
		} else {
			plan = "unknown"
		}
	}
	candidates := make([]windowCandidate, 0, 2)
	for _, spec := range []struct {
		prefix string
		hint   windowRole
	}{
		{prefix: "X-Codex-Primary-", hint: roleShort},
		{prefix: "X-Codex-Secondary-", hint: roleLong},
	} {
		usedRaw, usedPresent, usedTextValid := headerValue(headers, spec.prefix+"Used-Percent")
		if !usedPresent {
			continue
		}
		if !usedTextValid {
			continue
		}
		usedValue, okParse := parseFloatString(usedRaw)
		if !okParse {
			continue
		}
		used, okPercent := normalizePercent(usedValue)
		if !okPercent {
			continue
		}
		remaining, okRemaining := normalizePercent(100 - used)
		if !okRemaining {
			continue
		}
		seconds, durationKnown, okDuration := parseHeaderDuration(headers, spec.prefix)
		if !okDuration {
			continue
		}
		reset, resetPresent, okReset := parseHeaderReset(headers, spec.prefix, at)
		if !resetPresent || !okReset {
			continue
		}
		candidates = append(candidates, windowCandidate{
			window: Window{
				Remaining: remaining,
				Reset:     reset,
				Seconds:   seconds,
				At:        at,
			},
			role:          roleForHint(spec.hint, seconds, durationKnown),
			durationKnown: durationKnown,
		})
	}
	shortWindow, longWindow := selectWindows(candidates)
	if shortWindow == nil && longWindow == nil && plan == "" {
		return Quota{}
	}
	return Quota{
		Short:   shortWindow,
		Long:    longWindow,
		Plan:    plan,
		Source:  source,
		Updated: at,
	}
}

// parseHeaders extracts Codex quota windows from upstream response headers.
// Headers without usable percent, duration and reset evidence produce no
// window; an unrelated header set returns the zero Quota with Updated == 0.
func parseHeaders(headers http.Header, at int64) Quota {
	return parseCodexHeaders(headers, at, "headers")
}

// parseSignals parses the passive header-shaped map stored by CPA in
// auth.Quota.Signals. Keys are matched case-insensitively and values are
// bounded before parsing.
func parseSignals(signals map[string]string, at int64) Quota {
	if len(signals) == 0 {
		return Quota{}
	}
	keys := make([]string, 0, len(signals))
	for key := range signals {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	headers := make(http.Header, len(signals))
	added := 0
	for _, key := range keys {
		if added >= 128 {
			break
		}
		canonical := http.CanonicalHeaderKey(strings.TrimSpace(key))
		if !isHeaderName(canonical) || !strings.HasPrefix(strings.ToLower(canonical), "x-codex-") {
			continue
		}
		value := strings.TrimSpace(signals[key])
		if !validHeaderText(value) {
			continue
		}
		headers.Set(canonical, value)
		added++
	}
	if len(headers) == 0 {
		return Quota{}
	}
	return parseCodexHeaders(headers, at, "signals")
}

// --- Failure classification ------------------------------------------------

func failureMarkerKind(root map[string]any) (string, map[string]any) {
	objects := make([]map[string]any, 0, 4)
	if errorObject, present, valid := lookupObject(root, "error"); present && valid {
		objects = append(objects, errorObject)
	}
	if bodyObject, present, valid := lookupObject(root, "body"); present && valid {
		if errorObject, presentInner, validInner := lookupObject(bodyObject, "error"); presentInner && validInner {
			objects = append(objects, errorObject)
		}
	}
	if responseObject, present, valid := lookupObject(root, "response"); present && valid {
		if errorObject, presentInner, validInner := lookupObject(responseObject, "error"); presentInner && validInner {
			objects = append(objects, errorObject)
		}
	}
	objects = append(objects, root)

	kinds := make(map[string]map[string]any, 6)
	for _, object := range objects {
		for _, key := range []string{"type", "code"} {
			raw, exists := object[key]
			if !exists {
				continue
			}
			text, okString := raw.(string)
			if !okString {
				continue
			}
			normalized := strings.ToLower(strings.TrimSpace(text))
			switch normalized {
			case "usage_limit_reached", "subscription_sharing_usage_limit_exceeded",
				"insufficient_quota", "credit_balance_exhausted":
				if _, seen := kinds[normalized]; !seen {
					kinds[normalized] = object
				}
			}
		}
	}
	switch {
	case kinds["subscription_sharing_usage_limit_exceeded"] != nil:
		return "subscription_sharing_usage_limit_exceeded", kinds["subscription_sharing_usage_limit_exceeded"]
	case kinds["insufficient_quota"] != nil:
		return "insufficient_quota", kinds["insufficient_quota"]
	case kinds["credit_balance_exhausted"] != nil:
		return "credit_balance_exhausted", kinds["credit_balance_exhausted"]
	case kinds["usage_limit_reached"] != nil:
		return "usage_limit_reached", kinds["usage_limit_reached"]
	default:
		return "", nil
	}
}

func looksLikeTimeout(body string) bool {
	if len(body) > 4096 {
		body = body[:4096]
	}
	lower := strings.ToLower(body)
	for _, needle := range []string{"timeout", "timed out", "deadline exceeded", "context deadline"} {
		if strings.Contains(lower, needle) {
			return true
		}
	}
	return false
}

// classifyFailure maps an HTTP status and optional error body to a fixed code
// and any quota evidence present. Only structured quota markers on HTTP 429
// can confirm exhaustion. A plain or generic 429 never causes a five-hour or
// weekly exclusion, and no returned field contains the upstream message.
func classifyFailure(status int, body string, at int64) (string, Quota) {
	at = validUnix(at)
	if status == 0 {
		if looksLikeTimeout(body) {
			return FailureTimeout, Quota{}
		}
		return FailureNetwork, Quota{}
	}
	if status == http.StatusUnauthorized || status == http.StatusForbidden {
		return FailureAuth, Quota{}
	}
	if status == http.StatusRequestTimeout {
		return FailureTimeout, Quota{}
	}
	if status == http.StatusTooManyRequests {
		if len(body) == 0 || len(body) > maxFailureJSONBytes {
			return FailureRateLimited, Quota{}
		}
		root, errDecode := decodeJSONObject([]byte(body))
		if errDecode != nil {
			return FailureRateLimited, Quota{}
		}
		kind, evidenceObject := failureMarkerKind(root)
		if kind == "" {
			return FailureRateLimited, Quota{}
		}
		quota := Quota{Source: "failure", Updated: at}
		if evidenceObject != nil {
			if plan, present := planFromObject(evidenceObject); present {
				quota.Plan = plan
			}
			if quota.Plan == "" {
				if plan, present := planFromObject(root); present {
					quota.Plan = plan
				}
			}
		}
		// The marker object wins. If it omits reset fields, the root error
		// wrapper may still carry the same deadline.
		absKeys := []string{"resets_at", "resetsAt", "reset_at", "resetAt"}
		relKeys := []string{"resets_in_seconds", "resetsInSeconds", "reset_after_seconds", "resetAfterSeconds"}
		reset, resetPresent, resetValid := parseResetFields(evidenceObject, at, absKeys, relKeys)
		if !resetPresent {
			reset, resetPresent, resetValid = parseResetFields(root, at, absKeys, relKeys)
		}
		switch {
		case resetPresent && resetValid && reset > at:
			quota.Exhausted = true
			quota.BlockedUntil = reset
		case resetPresent && resetValid:
			// The stated deadline already passed. Do not invent a new one.
			quota.Exhausted = false
			quota.BlockedUntil = 0
		default:
			// Confirmed limit, unknown or contradictory deadline. CPA cooldown
			// and a later observation decide recovery; no window is fabricated.
			quota.Exhausted = true
			quota.BlockedUntil = 0
		}
		switch kind {
		case "subscription_sharing_usage_limit_exceeded":
			return FailureSubscriptionLimit, quota
		case "insufficient_quota", "credit_balance_exhausted":
			return FailureBillingQuota, quota
		default:
			return FailureUsageLimit, quota
		}
	}
	if status >= 500 {
		return FailureUpstream, Quota{}
	}
	if status >= 400 {
		return FailureRejected, Quota{}
	}
	return FailureUnknown, Quota{}
}

// --- Merge -----------------------------------------------------------------

func sanitizeStoredWindow(window *Window) *Window {
	if window == nil {
		return nil
	}
	remaining, okPercent := normalizePercent(window.Remaining)
	if !okPercent {
		return nil
	}
	if window.Seconds < 0 || window.Seconds > maxWindowSeconds {
		return nil
	}
	if window.Reset < 0 || window.At < 0 {
		return nil
	}
	return &Window{
		Remaining: remaining,
		Reset:     window.Reset,
		Seconds:   window.Seconds,
		At:        window.At,
	}
}

// sanitizeQuotaForMerge copies and validates persisted state without changing
// the meaning of an expired window: Remaining stays as observed, and only the
// active exhaustion marker is cleared after its deadline.
func sanitizeQuotaForMerge(quota Quota, now int64) Quota {
	result := Quota{
		Short:        sanitizeStoredWindow(quota.Short),
		Long:         sanitizeStoredWindow(quota.Long),
		Plan:         sanitizePlan(quota.Plan),
		Source:       sanitizeSource(quota.Source),
		Updated:      quota.Updated,
		BlockedUntil: quota.BlockedUntil,
		Exhausted:    quota.Exhausted,
	}
	if result.Updated < 0 {
		result.Updated = 0
	}
	if result.BlockedUntil < 0 {
		result.BlockedUntil = 0
	}
	if result.BlockedUntil > 0 && result.BlockedUntil <= now {
		result.BlockedUntil = 0
		result.Exhausted = false
	}
	if result.BlockedUntil > 0 {
		result.Exhausted = true
	}
	return result
}

func quotaEqual(left, right Quota) bool {
	if left.Plan != right.Plan || left.Source != right.Source ||
		left.Updated != right.Updated || left.BlockedUntil != right.BlockedUntil ||
		left.Exhausted != right.Exhausted {
		return false
	}
	if (left.Short == nil) != (right.Short == nil) || (left.Long == nil) != (right.Long == nil) {
		return false
	}
	if left.Short != nil && *left.Short != *right.Short {
		return false
	}
	if left.Long != nil && *left.Long != *right.Long {
		return false
	}
	return true
}

// mergeOneWindow returns (merged window, accepted). It rejects observations
// older than the stored window, reset regression, and any attempt to revive a
// confirmed exhausted window with the same reset deadline. A newer reset
// deadline identifies a new window.
func mergeOneWindow(oldWindow, newWindow *Window, oldBase, newBase int64) (*Window, bool) {
	if newWindow == nil {
		return copyWindow(oldWindow), false
	}
	newAt := windowAt(newWindow, newBase)
	if oldWindow == nil {
		copied := *newWindow
		return &copied, true
	}
	oldAt := windowAt(oldWindow, oldBase)
	if newAt < oldAt {
		return copyWindow(oldWindow), false
	}
	if newWindow.Reset < oldWindow.Reset {
		return copyWindow(oldWindow), false
	}
	// Relative reset values often drift by a second or two across responses.
	if newWindow.Reset-oldWindow.Reset <= resetConflictTolerance && oldWindow.Remaining <= 0 && newWindow.Remaining > 0 {
		return copyWindow(oldWindow), false
	}
	copied := *newWindow
	return &copied, true
}

// allPresentWindowsAfter reports whether a complete two-window snapshot has
// moved every allowance past the previous exhaustion deadline. Requiring both
// windows prevents a partial header update from clearing a block that belonged
// to the omitted window.
func allPresentWindowsAfter(quota Quota, deadline int64) bool {
	if quota.Short == nil || quota.Long == nil {
		return false
	}
	return quota.Short.Reset > deadline && quota.Long.Reset > deadline
}

// exhaustionWindowSuperseded reports whether every stored exhausted window
// that carried the marker deadline has been replaced by an accepted window
// with a later reset. This lets a newer cycle clear a marker derived from that
// window even when only one window was updated.
func exhaustionWindowSuperseded(oldQuota, incoming Quota, acceptedShort, acceptedLong bool, deadline int64) bool {
	matched := false
	if oldQuota.Short != nil && oldQuota.Short.Remaining <= 0 && oldQuota.Short.Reset == deadline {
		matched = true
		if incoming.Short == nil || !acceptedShort || incoming.Short.Reset <= deadline {
			return false
		}
	}
	if oldQuota.Long != nil && oldQuota.Long.Remaining <= 0 && oldQuota.Long.Reset == deadline {
		matched = true
		if incoming.Long == nil || !acceptedLong || incoming.Long.Reset <= deadline {
			return false
		}
	}
	return matched
}

// mergeQuota atomically combines a stored snapshot with a new observation
// without mutating either input. Older data never overwrites newer data.
// Partial observations update only the windows they carry. Confirmed
// exhaustion cannot be revived within the same reset window; a new reset
// deadline can. An active account-level exhaustion marker survives until its
// deadline, until all reported windows move to a newer cycle, or (when its
// deadline is unknown) until a strictly newer usable window snapshot arrives.
func mergeQuota(oldSnapshot, incoming Quota, now int64) (Quota, bool) {
	if now <= 0 {
		now = validUnix(0)
	}
	oldSanitized := sanitizeQuotaForMerge(oldSnapshot, now)
	incomingSanitized := sanitizeQuotaForMerge(incoming, now)

	oldBase := quotaTime(oldSanitized)
	incomingBase := quotaTime(incomingSanitized)
	incomingStale := incomingBase < oldBase
	result := copyQuota(oldSanitized)
	anyAccepted := false
	oldMarkerActive := oldSanitized.Exhausted
	markerDeadline := int64(0)
	if oldMarkerActive {
		markerDeadline = oldSanitized.BlockedUntil
	}

	// Windows. A wholly older snapshot is ignored even when the stored
	// snapshot lacks one of the two windows; it must not fill gaps with stale
	// observations.
	var (
		mergedShort   *Window
		mergedLong    *Window
		acceptedShort bool
		acceptedLong  bool
	)
	if incomingStale {
		mergedShort = copyWindow(oldSanitized.Short)
		mergedLong = copyWindow(oldSanitized.Long)
	} else {
		mergedShort, acceptedShort = mergeOneWindow(oldSanitized.Short, incomingSanitized.Short, oldBase, incomingBase)
		mergedLong, acceptedLong = mergeOneWindow(oldSanitized.Long, incomingSanitized.Long, oldBase, incomingBase)
	}
	if mergedShort != nil {
		result.Short = mergedShort
	} else {
		result.Short = nil
	}
	if mergedLong != nil {
		result.Long = mergedLong
	} else {
		result.Long = nil
	}
	if acceptedShort {
		anyAccepted = true
	}
	if acceptedLong {
		anyAccepted = true
	}
	incomingSnapshotAccepted := (incomingSanitized.Short == nil || acceptedShort) &&
		(incomingSanitized.Long == nil || acceptedLong) &&
		(acceptedShort || acceptedLong)
	incomingHasWindows := incomingSanitized.Short != nil || incomingSanitized.Long != nil

	// Plan. Unknown must not replace a known plan, and a snapshot whose quota
	// window was rejected as stale/regressive must not update metadata either.
	planAccepted := false
	if !incomingStale && incomingSanitized.Plan != "" && incomingBase >= oldBase &&
		(!incomingHasWindows || incomingSnapshotAccepted) {
		if !(incomingSanitized.Plan == "unknown" && result.Plan != "" && result.Plan != "unknown") {
			result.Plan = incomingSanitized.Plan
			planAccepted = true
		}
	}
	if planAccepted {
		anyAccepted = true
	}

	// Account-level confirmed exhaustion. A newer marker can extend a block
	// but never shorten an already confirmed later deadline.
	incomingMarkerAccepted := false
	if !incomingStale && incomingSanitized.Exhausted && incomingBase >= oldBase {
		incomingMarkerAccepted = true
		anyAccepted = true
		deadline := incomingSanitized.BlockedUntil
		if deadline == 0 || (markerDeadline > 0 && deadline < markerDeadline) {
			deadline = markerDeadline
		}
		markerDeadline = deadline
	}

	markerActive := oldMarkerActive
	if incomingMarkerAccepted {
		markerActive = true
	} else if oldMarkerActive {
		// A strictly newer, fully accepted window snapshot can prove a new
		// cycle. Before a timed deadline this requires every reported window
		// to have moved past that deadline.
		if incomingSnapshotAccepted && incomingHasWindows && incomingBase > oldBase {
			if markerDeadline == 0 {
				markerActive = false
				markerDeadline = 0
			} else if allPresentWindowsAfter(incomingSanitized, markerDeadline) ||
				exhaustionWindowSuperseded(oldSanitized, incomingSanitized, acceptedShort, acceptedLong, markerDeadline) {
				markerActive = false
				markerDeadline = 0
			}
		}
	}
	if !markerActive {
		markerDeadline = 0
	}

	// Metadata is only advanced by accepted evidence from the incoming sample.
	if anyAccepted {
		if incomingSanitized.Source != "" && (result.Source == "" || incomingBase >= oldBase) {
			result.Source = incomingSanitized.Source
		}
		if incomingSanitized.Updated > result.Updated {
			result.Updated = incomingSanitized.Updated
		}
		if incomingBase > result.Updated {
			result.Updated = incomingBase
		}
	}

	// Derive the public active-exhaustion fields from windows and marker.
	result.Exhausted = markerActive
	result.BlockedUntil = markerDeadline
	for _, window := range []*Window{result.Short, result.Long} {
		if window == nil || window.Remaining > 0 {
			continue
		}
		if window.Reset == 0 {
			result.Exhausted = true
			continue
		}
		if window.Reset > now {
			result.Exhausted = true
			if window.Reset > result.BlockedUntil {
				result.BlockedUntil = window.Reset
			}
		}
	}
	if !result.Exhausted {
		result.BlockedUntil = 0
	}

	changed := !quotaEqual(oldSnapshot, result)
	return result, changed
}
