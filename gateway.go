package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi"
	wire "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi/v2"
	"github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginapi"
)

const (
	gatewayDefaultManagementURL = "http://127.0.0.1:8317"
	gatewayRosterPath           = "/v0/management/auth-files"
	gatewayAPICallPath          = "/v0/management/api-call"
	gatewayStrategyPath         = "/v0/management/routing/strategy"
	gatewayCodexUsageURL        = "https://chatgpt.com/backend-api/wham/usage"
	gatewayCodexUserAgent       = "codex_cli_rs/0.76.0 (Debian 13.0.0; x86_64) WindowsTerminal"

	gatewayKeyLimit          = 64 << 10
	gatewayRosterBodyLimit   = 32 << 20
	gatewayAPICallBodyLimit  = 2 << 20
	gatewayStrategyBodyLimit = 64 << 10

	gatewayRosterTimeout   = 10 * time.Second
	gatewayFetchTimeout    = 25 * time.Second
	gatewayStrategyTimeout = 5 * time.Second
	gatewayClientTimeout   = 30 * time.Second
)

var errGatewayBodyTooLarge = errors.New("response body exceeds limit")

// Credential describes a Codex credential in the host roster.
type Credential struct {
	// ID is CPA's auth.ID used by scheduler candidates.
	ID string
	// Index is CPA's auth_index used by the management API.
	Index string
	// Key is an irreversible identity digest. It survives renames, token
	// refreshes and priority changes when CPA exposes a strong account identity.
	Key string
	// Name is a masked display name, never the raw file name or e-mail address.
	Name string
	// AccountID is kept in memory only and is never serialized or logged.
	AccountID string `json:"-"`
	// Priority is CPA's native credential priority, including zero and negatives.
	Priority int
	// Disabled reports the host's disabled state.
	Disabled bool
	// Cooldown reports a host cooldown or host error/unavailable state. Pace
	// never re-admits a credential in this state.
	Cooldown bool
	// Observed is the last passive quota observation exposed by CPA, if any.
	Observed Quota
	// Plan is the sanitized subscription plan, when known.
	Plan string
	// Persistent is false when there is no strong account identity. Such a key
	// must not be used to reload persisted quota data.
	Persistent bool
}

// Gateway reads the CPA roster and performs read-only active quota refreshes.
// Methods are safe for concurrent use after construction.
type Gateway struct {
	client     wire.HostClient
	base       *url.URL
	key        string
	active     bool
	httpClient *http.Client
}

// newGateway reads deployment settings without touching OAuth credentials.
// PACE_MANAGEMENT_KEY (or PACE_MANAGEMENT_KEY_FILE) enables active refreshes.
// Without a usable key or with a non-loopback URL, Roster uses host.auth.list.
func newGateway(client wire.HostClient) *Gateway {
	transport := &http.Transport{
		// Deliberately ignore HTTP(S)_PROXY and ALL_PROXY for the loopback calls.
		Proxy: nil,
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil || !gatewayLoopbackHost(host) {
				return nil, errors.New("local CPA required")
			}
			if strings.EqualFold(host, "localhost") {
				addr = net.JoinHostPort("127.0.0.1", port)
			}
			return (&net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}).DialContext(ctx, network, addr)
		},
		TLSHandshakeTimeout:   5 * time.Second,
		IdleConnTimeout:       30 * time.Second,
		MaxIdleConns:          4,
		MaxIdleConnsPerHost:   2,
		ExpectContinueTimeout: time.Second,
	}
	g := &Gateway{
		client: client,
		httpClient: &http.Client{
			Timeout:   gatewayClientTimeout,
			Transport: transport,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}

	key, ok := gatewayReadManagementKey()
	if !ok || !gatewayValidManagementKey(key) {
		return g
	}
	base, ok := gatewayParseLoopbackBase(os.Getenv("PACE_MANAGEMENT_URL"))
	if !ok {
		return g
	}
	g.base = base
	g.key = key
	g.active = true
	return g
}

// Enabled reports whether active, read-only quota refresh is configured.
// Roster still works through host.auth.list when Enabled is false.
func (g *Gateway) Enabled() bool {
	return g != nil && g.active
}

// Roster returns every Codex credential known to the host, including disabled
// and cooling credentials so callers can report their state accurately.
func (g *Gateway) Roster(ctx context.Context) ([]Credential, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if errCtx := ctx.Err(); errCtx != nil {
		return nil, errCtx
	}
	if !g.Enabled() {
		return g.rosterFromHost(ctx)
	}

	reqCtx, cancel := context.WithTimeout(ctx, gatewayRosterTimeout)
	defer cancel()
	req, errReq := g.managementRequest(reqCtx, http.MethodGet, gatewayRosterPath, nil)
	if errReq != nil {
		return nil, fmt.Errorf("management roster request: %w", errReq)
	}
	resp, errDo := g.httpClient.Do(req)
	if errDo != nil {
		return nil, fmt.Errorf("management roster request failed: %w", errDo)
	}
	defer resp.Body.Close()
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		return nil, fmt.Errorf("management roster returned HTTP %d", resp.StatusCode)
	}
	body, errRead := gatewayReadLimited(resp.Body, gatewayRosterBodyLimit)
	if errRead != nil {
		if errCtx := reqCtx.Err(); errCtx != nil {
			return nil, errCtx
		}
		return nil, fmt.Errorf("management roster read: %w", errRead)
	}
	if errCtx := reqCtx.Err(); errCtx != nil {
		return nil, errCtx
	}
	return gatewayDecodeRoster(body, time.Now())
}

// Fetch refreshes one Codex quota through CPA's authenticated /api-call route.
// The plugin never handles an OAuth token: CPA replaces "$TOKEN$" itself.
// The second return value is empty on success or a short stable error code.
func (g *Gateway) Fetch(ctx context.Context, c Credential) (Quota, string) {
	if ctx == nil {
		ctx = context.Background()
	}
	if !g.Enabled() {
		return Quota{}, "management_disabled"
	}
	if errCtx := ctx.Err(); errCtx != nil {
		return Quota{}, gatewayContextCode(errCtx)
	}
	authIndex := strings.TrimSpace(c.Index)
	if authIndex == "" {
		return Quota{}, "missing_auth_index"
	}

	headers := map[string]string{
		"Authorization": "Bearer $TOKEN$",
		"Accept":        "application/json",
		"Content-Type":  "application/json",
		"User-Agent":    gatewayCodexUserAgent,
	}
	if accountID := strings.TrimSpace(c.AccountID); gatewayValidAccountID(accountID) {
		headers["Chatgpt-Account-Id"] = accountID
	}
	payload, errMarshal := json.Marshal(gatewayAPICallRequest{
		AuthIndex: authIndex,
		Method:    http.MethodGet,
		URL:       gatewayCodexUsageURL,
		Header:    headers,
	})
	if errMarshal != nil {
		return Quota{}, "request_failed"
	}

	reqCtx, cancel := context.WithTimeout(ctx, gatewayFetchTimeout)
	defer cancel()
	req, errReq := g.managementRequest(reqCtx, http.MethodPost, gatewayAPICallPath, payload)
	if errReq != nil {
		return Quota{}, "request_failed"
	}
	resp, errDo := g.httpClient.Do(req)
	if errDo != nil {
		return Quota{}, gatewayContextCodeForRequest(reqCtx, errDo)
	}
	defer resp.Body.Close()
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		switch resp.StatusCode {
		case http.StatusUnauthorized, http.StatusForbidden:
			return Quota{}, "management_auth_failed"
		case http.StatusNotFound:
			return Quota{}, "management_not_found"
		case http.StatusTooManyRequests:
			return Quota{}, "management_rate_limited"
		default:
			return Quota{}, "management_http_error"
		}
	}
	body, errRead := gatewayReadLimited(resp.Body, gatewayAPICallBodyLimit)
	if errRead != nil {
		if errCtx := reqCtx.Err(); errCtx != nil {
			return Quota{}, gatewayContextCode(errCtx)
		}
		if errors.Is(errRead, errGatewayBodyTooLarge) {
			return Quota{}, "invalid_refresh_response"
		}
		return Quota{}, "network_error"
	}
	if errCtx := reqCtx.Err(); errCtx != nil {
		return Quota{}, gatewayContextCode(errCtx)
	}
	return gatewayDecodeAPICall(body, time.Now().Unix())
}

// Strategy reads CPA's currently configured built-in routing strategy.
// It returns an empty string when the strategy is unavailable.
func (g *Gateway) Strategy(ctx context.Context) string {
	if !g.Enabled() {
		return ""
	}
	if ctx == nil {
		ctx = context.Background()
	}
	reqCtx, cancel := context.WithTimeout(ctx, gatewayStrategyTimeout)
	defer cancel()
	req, errReq := g.managementRequest(reqCtx, http.MethodGet, gatewayStrategyPath, nil)
	if errReq != nil {
		return ""
	}
	resp, errDo := g.httpClient.Do(req)
	if errDo != nil {
		return ""
	}
	defer resp.Body.Close()
	if resp.StatusCode < http.StatusOK || resp.StatusCode >= http.StatusMultipleChoices {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		return ""
	}
	body, errRead := gatewayReadLimited(resp.Body, gatewayStrategyBodyLimit)
	if errRead != nil {
		return ""
	}
	var out struct {
		Strategy string `json:"strategy"`
	}
	if errJSON := json.Unmarshal(body, &out); errJSON != nil {
		return ""
	}
	return gatewayCleanStrategy(out.Strategy)
}

func (g *Gateway) managementRequest(ctx context.Context, method, relPath string, body []byte) (*http.Request, error) {
	if g == nil || !g.active || g.base == nil {
		return nil, errors.New("management API is not configured")
	}
	var reader io.Reader
	if body != nil {
		reader = bytes.NewReader(body)
	}
	target := *g.base
	target.Path = path.Join(target.Path, relPath)
	target.RawPath = ""
	target.RawQuery = ""
	target.Fragment = ""
	target.RawFragment = ""
	req, errNew := http.NewRequestWithContext(ctx, method, target.String(), reader)
	if errNew != nil {
		return nil, errors.New("build management request failed")
	}
	req.Header.Set("Authorization", "Bearer "+g.key)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	return req, nil
}

func (g *Gateway) rosterFromHost(ctx context.Context) ([]Credential, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if errCtx := ctx.Err(); errCtx != nil {
		return nil, errCtx
	}
	if g == nil {
		return nil, errors.New("host credential roster is unavailable")
	}
	var response struct {
		Files []pluginapi.HostAuthFileEntry `json:"files"`
	}
	if errList := gatewayHostAuthList(g.client, &response); errList != nil {
		if errCtx := ctx.Err(); errCtx != nil {
			return nil, errCtx
		}
		return nil, fmt.Errorf("host credential roster unavailable: %w", errList)
	}
	if errCtx := ctx.Err(); errCtx != nil {
		return nil, errCtx
	}

	now := time.Now()
	credentials := make([]Credential, 0, len(response.Files))
	for _, entry := range response.Files {
		if entry.RuntimeOnly || strings.EqualFold(strings.TrimSpace(entry.AccountType), "api_key") {
			continue
		}
		if !strings.EqualFold(strings.TrimSpace(entry.Provider), "codex") &&
			!strings.EqualFold(strings.TrimSpace(entry.Type), "codex") {
			continue
		}
		id := strings.TrimSpace(entry.ID)
		if id == "" {
			// Without the host auth ID this row cannot be matched to a scheduler
			// candidate, so it is not safe to present as an account.
			continue
		}
		disabled := entry.Disabled || strings.EqualFold(strings.TrimSpace(entry.Status), "disabled")
		cooldown := !disabled && (entry.Unavailable ||
			strings.EqualFold(strings.TrimSpace(entry.Status), "error") ||
			strings.EqualFold(strings.TrimSpace(entry.Status), "unavailable") ||
			(!entry.NextRetryAfter.IsZero() && entry.NextRetryAfter.After(now)))
		weak := gatewayWeakIdentity(entry.Email, entry.ProjectID, entry.CreatedAt.Unix())
		key := gatewayIdentityKey("ephemeral", "codex", id, weak)
		credentials = append(credentials, Credential{
			ID:         id,
			Index:      strings.TrimSpace(entry.AuthIndex),
			Key:        key,
			Name:       gatewayMaskName(entry.Email, entry.Label, entry.Name, id),
			Priority:   entry.Priority,
			Disabled:   disabled,
			Cooldown:   cooldown,
			Plan:       "",
			Persistent: false,
		})
	}
	gatewaySortCredentials(credentials)
	return credentials, nil
}

func gatewayHostAuthList(client wire.HostClient, out any) (err error) {
	defer func() {
		if recover() != nil {
			err = errors.New("host.auth.list failed")
		}
	}()
	return client.Do(pluginabi.MethodHostAuthList, &struct{}{}, out, false)
}

func gatewaySortCredentials(credentials []Credential) {
	sort.SliceStable(credentials, func(i, j int) bool {
		if credentials[i].Key != credentials[j].Key {
			return credentials[i].Key < credentials[j].Key
		}
		if credentials[i].ID != credentials[j].ID {
			return credentials[i].ID < credentials[j].ID
		}
		return credentials[i].Name < credentials[j].Name
	})
}

func gatewayReadManagementKey() (string, bool) {
	if value := strings.TrimSpace(os.Getenv("PACE_MANAGEMENT_KEY")); value != "" {
		return value, gatewayValidManagementKey(value)
	}
	keyFile := strings.TrimSpace(os.Getenv("PACE_MANAGEMENT_KEY_FILE"))
	if keyFile == "" {
		return "", false
	}
	file, errOpen := os.Open(keyFile)
	if errOpen != nil {
		return "", false
	}
	defer file.Close()
	raw, errRead := io.ReadAll(io.LimitReader(file, gatewayKeyLimit+1))
	if errRead != nil || len(raw) > gatewayKeyLimit {
		return "", false
	}
	value := strings.TrimSpace(string(raw))
	if !gatewayValidManagementKey(value) {
		return "", false
	}
	return value, true
}

func gatewayValidManagementKey(value string) bool {
	if value == "" || len(value) > 8192 {
		return false
	}
	for i := 0; i < len(value); i++ {
		if value[i] < 0x20 || value[i] == 0x7f {
			return false
		}
	}
	return true
}

func gatewayParseLoopbackBase(raw string) (*url.URL, bool) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		raw = gatewayDefaultManagementURL
	}
	for i := 0; i < len(raw); i++ {
		if raw[i] < 0x20 || raw[i] == 0x7f || raw[i] == '\\' {
			return nil, false
		}
	}
	parsed, errParse := url.Parse(raw)
	if errParse != nil || parsed.Opaque != "" || parsed.User != nil {
		return nil, false
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return nil, false
	}
	if parsed.RawQuery != "" || parsed.ForceQuery || parsed.Fragment != "" || parsed.RawFragment != "" {
		return nil, false
	}
	host := parsed.Hostname()
	if host == "" || parsed.Host == "" || strings.HasSuffix(parsed.Host, ":") {
		return nil, false
	}
	if !gatewayLoopbackHost(host) {
		return nil, false
	}
	if port := parsed.Port(); port != "" {
		number, errPort := strconv.Atoi(port)
		if errPort != nil || number < 1 || number > 65535 {
			return nil, false
		}
	}

	basePath := ""
	if parsed.Path != "" {
		if !strings.HasPrefix(parsed.Path, "/") {
			return nil, false
		}
		for _, segment := range strings.Split(parsed.Path, "/") {
			if segment == ".." {
				return nil, false
			}
		}
		cleaned := path.Clean(parsed.Path)
		if cleaned != "/" && cleaned != "." {
			basePath = strings.TrimRight(cleaned, "/")
		}
	}
	return &url.URL{Scheme: scheme, Host: parsed.Host, Path: basePath}, true
}

func gatewayLoopbackHost(host string) bool {
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func gatewayReadLimited(reader io.Reader, limit int64) ([]byte, error) {
	data, errRead := io.ReadAll(io.LimitReader(reader, limit+1))
	if errRead != nil {
		return nil, errRead
	}
	if int64(len(data)) > limit {
		return nil, errGatewayBodyTooLarge
	}
	return data, nil
}

func gatewayContextCode(err error) string {
	if errors.Is(err, context.DeadlineExceeded) {
		return "timeout"
	}
	if errors.Is(err, context.Canceled) {
		return "canceled"
	}
	var netErr net.Error
	if errors.As(err, &netErr) && netErr.Timeout() {
		return "timeout"
	}
	return "network_error"
}

func gatewayContextCodeForRequest(ctx context.Context, err error) string {
	if ctx != nil {
		if ctxErr := ctx.Err(); ctxErr != nil {
			return gatewayContextCode(ctxErr)
		}
	}
	return gatewayContextCode(err)
}

type gatewayAuthFile struct {
	ID                    string          `json:"id"`
	AuthIndex             string          `json:"auth_index"`
	Name                  string          `json:"name"`
	Type                  string          `json:"type"`
	Provider              string          `json:"provider"`
	AccountType           string          `json:"account_type"`
	RuntimeOnly           bool            `json:"runtime_only"`
	Label                 string          `json:"label"`
	Status                string          `json:"status"`
	Disabled              bool            `json:"disabled"`
	Unavailable           bool            `json:"unavailable"`
	QuotaBlocked          bool            `json:"quota_blocked"`
	Priority              json.RawMessage `json:"priority"`
	Email                 string          `json:"email"`
	ProjectID             string          `json:"project_id"`
	ChatgptAccountID      string          `json:"chatgpt_account_id"`
	ChatgptAccountIDCamel string          `json:"chatgptAccountId"`
	PlanType              string          `json:"plan_type"`
	PlanTypeCamel         string          `json:"planType"`
	CreatedAt             json.RawMessage `json:"created_at"`
	NextRetryAfter        json.RawMessage `json:"next_retry_after"`
	IDToken               json.RawMessage `json:"id_token"`
	Quota                 json.RawMessage `json:"quota"`
}

type gatewayIDTokenClaims struct {
	ChatgptAccountID      string                `json:"chatgpt_account_id"`
	ChatgptAccountIDCamel string                `json:"chatgptAccountId"`
	PlanType              string                `json:"plan_type"`
	PlanTypeCamel         string                `json:"planType"`
	Auth                  *gatewayIDTokenClaims `json:"https://api.openai.com/auth"`
}

type gatewayQuotaObservation struct {
	ObservedAt json.RawMessage            `json:"observed_at"`
	Signals    map[string]json.RawMessage `json:"signals"`
}

type gatewayAPICallRequest struct {
	AuthIndex string            `json:"auth_index"`
	Method    string            `json:"method"`
	URL       string            `json:"url"`
	Header    map[string]string `json:"header"`
}

func gatewayDecodeRoster(body []byte, now time.Time) ([]Credential, error) {
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) == 0 {
		return nil, errors.New("management roster: empty response")
	}
	var rawFiles []json.RawMessage
	if trimmed[0] == '[' {
		if errUnmarshal := json.Unmarshal(trimmed, &rawFiles); errUnmarshal != nil {
			return nil, errors.New("management roster: invalid response")
		}
	} else {
		var response struct {
			Files *[]json.RawMessage `json:"files"`
		}
		if errUnmarshal := json.Unmarshal(trimmed, &response); errUnmarshal != nil {
			return nil, errors.New("management roster: invalid response")
		}
		if response.Files == nil {
			return nil, errors.New("management roster: missing files")
		}
		rawFiles = *response.Files
	}

	credentials := make([]Credential, 0, len(rawFiles))
	failures := 0
	for _, rawFile := range rawFiles {
		credential, include, errEntry := gatewayCredentialFromAuthFile(rawFile, now)
		if errEntry != nil {
			failures++
			continue
		}
		if include {
			credentials = append(credentials, credential)
		}
	}
	if len(rawFiles) > 0 && len(credentials) == 0 && failures > 0 {
		return nil, errors.New("management roster: invalid credential entries")
	}
	gatewaySortCredentials(credentials)
	return credentials, nil
}

func gatewayCredentialFromAuthFile(raw json.RawMessage, now time.Time) (Credential, bool, error) {
	var entry gatewayAuthFile
	if errUnmarshal := json.Unmarshal(raw, &entry); errUnmarshal != nil {
		return Credential{}, false, errUnmarshal
	}
	provider := strings.ToLower(strings.TrimSpace(entry.Provider))
	if provider == "" {
		provider = strings.ToLower(strings.TrimSpace(entry.Type))
	}
	if provider != "codex" || entry.RuntimeOnly || strings.EqualFold(strings.TrimSpace(entry.AccountType), "api_key") {
		return Credential{}, false, nil
	}
	id := strings.TrimSpace(entry.ID)
	if id == "" {
		return Credential{}, false, errors.New("codex credential has no id")
	}

	accountID, plan := gatewayAuthFileClaims(entry)
	priority := 0
	if parsed, ok := gatewayParsePriority(entry.Priority); ok {
		priority = parsed
	}
	status := strings.TrimSpace(entry.Status)
	disabled := entry.Disabled || strings.EqualFold(status, "disabled")
	cooldown := false
	if !disabled {
		cooldown = entry.Unavailable || entry.QuotaBlocked ||
			strings.EqualFold(status, "error") || strings.EqualFold(status, "unavailable")
		if !cooldown {
			if retryAt, ok := gatewayParseUnixTimestamp(entry.NextRetryAfter); ok && retryAt > now.Unix() {
				cooldown = true
			}
		}
	}
	observed := gatewayParseObservedQuota(entry.Quota)
	if plan == "" && observed.Plan != "" {
		plan = gatewayCleanPlan(observed.Plan)
	}
	createdAt, _ := gatewayParseUnixTimestamp(entry.CreatedAt)
	weak := gatewayWeakIdentity(entry.Email, entry.ProjectID, createdAt)
	persistent := accountID != ""
	var key string
	if persistent {
		// Team members can share a workspace ID without sharing a quota.
		key = gatewayIdentityKey("account", provider, accountID, strings.ToLower(strings.TrimSpace(entry.Email)))
	} else {
		key = gatewayIdentityKey("ephemeral", provider, id, weak)
	}
	return Credential{
		ID:         id,
		Index:      strings.TrimSpace(entry.AuthIndex),
		Key:        key,
		Name:       gatewayMaskName(entry.Email, entry.Label, entry.Name, id),
		AccountID:  accountID,
		Priority:   priority,
		Disabled:   disabled,
		Cooldown:   cooldown,
		Observed:   observed,
		Plan:       plan,
		Persistent: persistent,
	}, true, nil
}

func gatewayAuthFileClaims(entry gatewayAuthFile) (accountID, plan string) {
	accountCandidates := []string{entry.ChatgptAccountID, entry.ChatgptAccountIDCamel}
	planCandidates := []string{entry.PlanType, entry.PlanTypeCamel}
	if claims := gatewayParseIDTokenClaims(entry.IDToken); claims != nil {
		accountCandidates = append(accountCandidates, claims.ChatgptAccountID, claims.ChatgptAccountIDCamel)
		planCandidates = append(planCandidates, claims.PlanType, claims.PlanTypeCamel)
		if claims.Auth != nil {
			accountCandidates = append(accountCandidates, claims.Auth.ChatgptAccountID, claims.Auth.ChatgptAccountIDCamel)
			planCandidates = append(planCandidates, claims.Auth.PlanType, claims.Auth.PlanTypeCamel)
		}
	}
	for _, candidate := range accountCandidates {
		value := strings.TrimSpace(candidate)
		if gatewayValidAccountID(value) {
			accountID = value
			break
		}
	}
	for _, candidate := range planCandidates {
		if value := gatewayCleanPlan(candidate); value != "" {
			plan = value
			break
		}
	}
	return accountID, plan
}

// gatewayParseIDTokenClaims reads only the already-decoded claims object that
// CPA exposes. A raw JWT/id_token string is deliberately ignored, never decoded.
func gatewayParseIDTokenClaims(raw json.RawMessage) *gatewayIDTokenClaims {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return nil
	}
	var claims gatewayIDTokenClaims
	if errUnmarshal := json.Unmarshal(trimmed, &claims); errUnmarshal != nil {
		return nil
	}
	return &claims
}

func gatewayValidAccountID(value string) bool {
	if value == "" || len(value) > 256 {
		return false
	}
	for i := 0; i < len(value); i++ {
		if value[i] <= 0x20 || value[i] >= 0x7f {
			return false
		}
	}
	return true
}

func gatewayCleanPlan(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if value == "" || len(value) > 32 {
		return ""
	}
	for i := 0; i < len(value); i++ {
		c := value[i]
		if (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-' || c == '.' {
			continue
		}
		return ""
	}
	return value
}

func gatewayCleanStrategy(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if value == "" || len(value) > 48 {
		return ""
	}
	for i := 0; i < len(value); i++ {
		c := value[i]
		if (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-' {
			continue
		}
		return ""
	}
	return value
}

func gatewayWeakIdentity(email, projectID string, createdAt int64) string {
	return strings.ToLower(strings.TrimSpace(email)) + "\x00" +
		strings.TrimSpace(projectID) + "\x00" + strconv.FormatInt(createdAt, 10)
}

func gatewayIdentityKey(kind, provider, identity, weak string) string {
	hash := sha256.New()
	_, _ = hash.Write([]byte("cpa-codex-pace/identity/v1\x00"))
	_, _ = hash.Write([]byte(kind))
	_, _ = hash.Write([]byte{0})
	_, _ = hash.Write([]byte(provider))
	_, _ = hash.Write([]byte{0})
	_, _ = hash.Write([]byte(identity))
	_, _ = hash.Write([]byte{0})
	_, _ = hash.Write([]byte(weak))
	// 128 bits is ample for a per-installation account key while keeping the
	// digest short and non-reversible.
	return hex.EncodeToString(hash.Sum(nil)[:16])
}

func gatewayParsePriority(raw json.RawMessage) (int, bool) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		return 0, false
	}
	if trimmed[0] == '"' {
		var text string
		if errUnmarshal := json.Unmarshal(trimmed, &text); errUnmarshal != nil {
			return 0, false
		}
		value, errParse := strconv.ParseInt(strings.TrimSpace(text), 10, strconv.IntSize)
		if errParse != nil {
			return 0, false
		}
		return int(value), true
	}
	decoder := json.NewDecoder(bytes.NewReader(trimmed))
	decoder.UseNumber()
	var decoded any
	if errDecode := decoder.Decode(&decoded); errDecode != nil {
		return 0, false
	}
	number, okNumber := decoded.(json.Number)
	if !okNumber {
		return 0, false
	}
	text := strings.TrimSpace(number.String())
	if value, errInt := strconv.ParseInt(text, 10, strconv.IntSize); errInt == nil {
		return int(value), true
	}
	float, errFloat := strconv.ParseFloat(text, 64)
	if errFloat != nil || math.IsNaN(float) || math.IsInf(float, 0) || math.Trunc(float) != float {
		return 0, false
	}
	maxInt := int(^uint(0) >> 1)
	minInt := -maxInt - 1
	if float >= float64(maxInt) || float < float64(minInt) {
		return 0, false
	}
	return int(float), true
}

func gatewayParseUnixTimestamp(raw json.RawMessage) (int64, bool) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		return 0, false
	}
	if trimmed[0] == '"' {
		var text string
		if errUnmarshal := json.Unmarshal(trimmed, &text); errUnmarshal != nil {
			return 0, false
		}
		text = strings.TrimSpace(text)
		if text == "" {
			return 0, false
		}
		if parsed, errParse := time.Parse(time.RFC3339Nano, text); errParse == nil {
			unix := parsed.Unix()
			if unix <= 0 {
				return 0, false
			}
			return unix, true
		}
		return gatewayParseUnixNumber(text)
	}
	return gatewayParseUnixNumber(string(trimmed))
}

func gatewayParseUnixNumber(text string) (int64, bool) {
	value, errParse := strconv.ParseFloat(strings.TrimSpace(text), 64)
	if errParse != nil || math.IsNaN(value) || math.IsInf(value, 0) || value <= 0 {
		return 0, false
	}
	// Management timestamps are unix seconds; accept milliseconds as well.
	if value >= 1e11 {
		value /= 1000
	}
	if value <= 0 || value > float64(math.MaxInt64) {
		return 0, false
	}
	return int64(value), true
}

func gatewayParseObservedQuota(raw json.RawMessage) Quota {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return Quota{}
	}
	var observation gatewayQuotaObservation
	if errUnmarshal := json.Unmarshal(trimmed, &observation); errUnmarshal != nil {
		return Quota{}
	}
	observedAt, ok := gatewayParseUnixTimestamp(observation.ObservedAt)
	if !ok || observedAt <= 0 {
		// Without a trustworthy observation time the data cannot be aged or
		// shown as fresh; leave it as unknown instead of guessing.
		return Quota{}
	}
	signals := gatewayDecodeSignals(observation.Signals)
	if len(signals) == 0 {
		return Quota{}
	}
	return parseSignals(signals, observedAt)
}

func gatewayDecodeSignals(raw map[string]json.RawMessage) map[string]string {
	if len(raw) == 0 {
		return nil
	}
	keys := make([]string, 0, len(raw))
	for key := range raw {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	signals := make(map[string]string, len(raw))
	for _, key := range keys {
		if len(signals) >= 128 {
			break
		}
		name := strings.TrimSpace(key)
		if name == "" || len(name) > 128 {
			continue
		}
		valueRaw := bytes.TrimSpace(raw[key])
		if len(valueRaw) == 0 || len(valueRaw) > 1024 {
			continue
		}
		var value string
		switch valueRaw[0] {
		case '"':
			if errUnmarshal := json.Unmarshal(valueRaw, &value); errUnmarshal != nil {
				continue
			}
		case 't', 'f', '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9':
			value = string(valueRaw)
		default:
			continue
		}
		if value == "" || len(value) > 512 {
			continue
		}
		signals[name] = value
	}
	if len(signals) == 0 {
		return nil
	}
	return signals
}

func gatewayDecodeAPICall(body []byte, now int64) (Quota, string) {
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) == 0 {
		return Quota{}, "invalid_refresh_response"
	}
	var envelope struct {
		StatusCode int             `json:"status_code"`
		Body       json.RawMessage `json:"body"`
	}
	if errUnmarshal := json.Unmarshal(trimmed, &envelope); errUnmarshal != nil {
		return Quota{}, "invalid_refresh_response"
	}
	if envelope.StatusCode < 100 || envelope.StatusCode > 599 {
		return Quota{}, "invalid_refresh_response"
	}
	upstreamBody, okBody := gatewayEnvelopeBody(envelope.Body)
	if envelope.StatusCode < http.StatusOK || envelope.StatusCode >= http.StatusMultipleChoices {
		code, quota := classifyFailure(envelope.StatusCode, string(upstreamBody), now)
		code = strings.TrimSpace(code)
		if code == "" {
			code = gatewayFallbackFailureCode(envelope.StatusCode)
		}
		return quota, code
	}
	if !okBody || len(upstreamBody) == 0 {
		return Quota{}, "invalid_usage_payload"
	}
	quota, errParse := parseUsage(upstreamBody, now)
	if errParse != nil {
		return Quota{}, "invalid_usage_payload"
	}
	if !gatewayHasQuota(quota) {
		return quota, "empty_usage"
	}
	return quota, ""
}

func gatewayEnvelopeBody(raw json.RawMessage) ([]byte, bool) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		return nil, false
	}
	if trimmed[0] == '"' {
		var text string
		if errUnmarshal := json.Unmarshal(trimmed, &text); errUnmarshal != nil {
			return nil, false
		}
		return []byte(text), true
	}
	// The real management API returns a JSON string. Raw JSON is accepted so a
	// compatible proxy cannot turn a valid quota response into a protocol error.
	if trimmed[0] == '{' || trimmed[0] == '[' {
		return bytes.Clone(trimmed), true
	}
	return nil, false
}

func gatewayHasQuota(quota Quota) bool {
	return quota.Short != nil || quota.Long != nil || quota.BlockedUntil > 0 || quota.Exhausted
}

func gatewayFallbackFailureCode(status int) string {
	switch {
	case status == http.StatusUnauthorized || status == http.StatusForbidden:
		return "auth_error"
	case status == http.StatusTooManyRequests:
		return "rate_limited"
	case status >= http.StatusInternalServerError:
		return "upstream_error"
	default:
		return "upstream_status"
	}
}

func gatewayMaskName(email, label, name, id string) string {
	source := strings.TrimSpace(gatewaySanitizeText(email, 160))
	if source == "" {
		source = strings.TrimSpace(gatewaySanitizeText(label, 160))
	}
	if source == "" {
		source = gatewaySanitizeText(gatewayStripFileName(name), 160)
	}
	if source == "" {
		source = gatewaySanitizeText(id, 160)
	}
	if source == "" {
		return "Codex account"
	}
	if at := strings.IndexByte(source, '@'); at > 0 && at < len(source)-1 {
		local := []rune(source[:at])
		domain := []rune(source[at+1:])
		return gatewayMaskLocal(local) + "@" + gatewayMaskDomain(domain)
	}
	return gatewayMaskOpaque([]rune(source))
}

func gatewaySanitizeText(value string, maxRunes int) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return ""
	}
	runes := make([]rune, 0, len(value))
	for _, r := range value {
		if r < 0x20 || r == 0x7f || r == '<' || r == '>' {
			continue
		}
		runes = append(runes, r)
		if maxRunes > 0 && len(runes) >= maxRunes {
			break
		}
	}
	return strings.TrimSpace(string(runes))
}

func gatewayStripFileName(name string) string {
	name = strings.TrimSpace(name)
	if index := strings.LastIndexAny(name, `/\`); index >= 0 {
		name = name[index+1:]
	}
	if strings.HasSuffix(strings.ToLower(name), ".json") {
		name = name[:len(name)-len(".json")]
	}
	return name
}

func gatewayMaskLocal(local []rune) string {
	if len(local) == 0 {
		return "***"
	}
	if len(local) == 1 {
		return string(local[:1]) + "***"
	}
	return string(local[:2]) + "***"
}

func gatewayMaskDomain(domain []rune) string {
	if len(domain) == 0 {
		return "***"
	}
	// Preserve only the first character and a short TLD, if present.
	base := domain
	tld := ""
	for i := len(domain) - 1; i > 0; i-- {
		if domain[i] == '.' {
			candidate := domain[i+1:]
			if len(candidate) >= 1 && len(candidate) <= 12 {
				base = domain[:i]
				tld = "." + string(candidate)
			}
			break
		}
	}
	if len(base) == 0 {
		return "***" + tld
	}
	return string(base[:1]) + "***" + tld
}

func gatewayMaskOpaque(runes []rune) string {
	switch len(runes) {
	case 0:
		return "Codex account"
	case 1:
		return string(runes[:1]) + "***"
	case 2, 3, 4, 5:
		return string(runes[:1]) + "***" + string(runes[len(runes)-1:])
	default:
		return string(runes[:2]) + "***" + string(runes[len(runes)-2:])
	}
}
