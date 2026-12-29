package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	wire "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginabi/v2"
	"github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginapi"
)

func gwSetEnv(t *testing.T, key, base string) {
	t.Helper()
	t.Setenv("PACE_MANAGEMENT_KEY", key)
	t.Setenv("PACE_MANAGEMENT_KEY_FILE", "")
	t.Setenv("PACE_MANAGEMENT_URL", base)
}

func gwTestServer(t *testing.T, expectedKey string, handler http.HandlerFunc) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if expectedKey != "" && r.Header.Get("Authorization") != "Bearer "+expectedKey {
			w.Header().Set("Content-Type", "text/plain")
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte("unauthorized response body must not leak"))
			return
		}
		handler(w, r)
	}))
	t.Cleanup(server.Close)
	return server
}

func gwWriteJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func gwRosterBody(t *testing.T, files ...map[string]any) []byte {
	t.Helper()
	body, errMarshal := json.Marshal(map[string]any{
		"observed_at": time.Now().UTC().Format(time.RFC3339Nano),
		"files":       files,
	})
	if errMarshal != nil {
		t.Fatalf("marshal roster: %v", errMarshal)
	}
	return body
}

func gwQuotaObservation(now time.Time) map[string]any {
	return map[string]any{
		"observed_at": now.Add(-time.Minute).UTC().Format(time.RFC3339Nano),
		"signals": map[string]any{
			"X-Codex-Plan-Type":                "plus",
			"X-Codex-Primary-Used-Percent":     "25",
			"X-Codex-Primary-Window-Minutes":   "300",
			"X-Codex-Primary-Reset-At":         strconv.FormatInt(now.Add(3*time.Hour).Unix(), 10),
			"X-Codex-Secondary-Used-Percent":   "40",
			"X-Codex-Secondary-Window-Minutes": "10080",
			"X-Codex-Secondary-Reset-At":       strconv.FormatInt(now.Add(72*time.Hour).Unix(), 10),
		},
	}
}

func gwCodexFile(id, index, account, email, name string, priority any) map[string]any {
	file := map[string]any{
		"id":         id,
		"auth_index": index,
		"name":       name,
		"type":       "codex",
		"provider":   "codex",
		"label":      name,
		"status":     "active",
		"disabled":   false,
		"priority":   priority,
		"email":      email,
		"id_token": map[string]any{
			"chatgpt_account_id": account,
			"plan_type":          "plus",
		},
	}
	return file
}

func gwFindCredential(t *testing.T, credentials []Credential, id string) Credential {
	t.Helper()
	for _, credential := range credentials {
		if credential.ID == id {
			return credential
		}
	}
	t.Fatalf("credential %q not found in %#v", id, credentials)
	return Credential{}
}

func gwTestHostClient(t *testing.T, reply func(*wire.Frame) (any, error)) wire.HostClient {
	t.Helper()
	request, errEncode := wire.Encode(wire.Key{Direction: wire.Plugin, ID: 15}, wire.Request, struct{}{})
	if errEncode != nil {
		t.Fatalf("encode test request: %v", errEncode)
	}
	var captured wire.HostClient
	_, errHandle := wire.Handle(request, func(in *wire.Frame, consume func(*wire.Frame) error) error {
		value, errReply := reply(in)
		if errReply != nil {
			return errReply
		}
		response, errEncodeResponse := wire.Encode(in.Key, wire.Success, value)
		if errEncodeResponse != nil {
			return errEncodeResponse
		}
		return consume(response)
	}, func(call *wire.Call) (*wire.Result, error) {
		captured = call.HostClient()
		return &wire.Result{Data: struct{}{}}, nil
	})
	if errHandle != nil {
		t.Fatalf("wire.Handle: %v", errHandle)
	}
	return captured
}

func gwUsagePayload(now time.Time) []byte {
	payload := map[string]any{
		"plan_type": "plus",
		"rate_limit": map[string]any{
			"limit_reached": false,
			"primary_window": map[string]any{
				"used_percent":         20,
				"limit_window_seconds": 18000,
				"reset_at":             now.Add(2 * time.Hour).Unix(),
				"reset_after_seconds":  7200,
			},
			"secondary_window": map[string]any{
				"used_percent":         30,
				"limit_window_seconds": 604800,
				"reset_at":             now.Add(24 * time.Hour).Unix(),
				"reset_after_seconds":  86400,
			},
		},
	}
	body, _ := json.Marshal(payload)
	return body
}

func TestGatewayRosterFromManagement(t *testing.T) {
	now := time.Now().UTC()
	observedAt := now.Add(-time.Minute).Unix()
	payload := gwRosterBody(t,
		func() map[string]any {
			file := gwCodexFile("codex-a.json", "idx-a", "acct-secret-A", "alice@example.com", "alice@example.com.json", 100)
			file["quota"] = gwQuotaObservation(now)
			file["created_at"] = now.Add(-48 * time.Hour).UTC().Format(time.RFC3339)
			return file
		}(),
		func() map[string]any {
			file := gwCodexFile("renamed.json", "idx-renamed", "acct-secret-A", "alice@example.com", "renamed.json", -100)
			file["created_at"] = now.Add(-48 * time.Hour).UTC().Format(time.RFC3339)
			return file
		}(),
		func() map[string]any {
			file := gwCodexFile("disabled.json", "idx-disabled", "acct-secret-D", "bob@example.com", "disabled.json", -100)
			file["disabled"] = true
			file["status"] = "disabled"
			return file
		}(),
		func() map[string]any {
			file := gwCodexFile("cooling.json", "idx-cooling", "acct-secret-C", "carol@example.com", "cooling.json", 0)
			file["unavailable"] = true
			file["next_retry_after"] = now.Add(10 * time.Minute).UTC().Format(time.RFC3339)
			return file
		}(),
		func() map[string]any {
			file := gwCodexFile("priority-string.json", "idx-string", "acct-secret-S", "string@example.com", "priority-string.json", "50")
			file["id_token"] = "raw.jwt.that.must.not.be.read"
			return file
		}(),
		map[string]any{
			"id":         "claude.json",
			"auth_index": "idx-claude",
			"name":       "claude.json",
			"type":       "claude",
			"provider":   "claude",
			"status":     "active",
			"priority":   1000,
		},
	)

	var calls atomic.Int32
	server := gwTestServer(t, "test-key", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet || r.URL.Path != gatewayRosterPath {
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
			http.Error(w, "unexpected", http.StatusBadRequest)
			return
		}
		if r.Header.Get("Accept") != "application/json" {
			t.Errorf("Accept = %q", r.Header.Get("Accept"))
		}
		calls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(payload)
	})
	gwSetEnv(t, "test-key", server.URL)
	gateway := newGateway(wire.HostClient{})
	if !gateway.Enabled() {
		t.Fatal("gateway should be enabled with a loopback management URL and key")
	}
	credentials, errRoster := gateway.Roster(context.Background())
	if errRoster != nil {
		t.Fatalf("Roster: %v", errRoster)
	}
	if calls.Load() != 1 {
		t.Fatalf("roster calls = %d, want 1", calls.Load())
	}
	if len(credentials) != 5 {
		t.Fatalf("credential count = %d, want 5: %#v", len(credentials), credentials)
	}

	first := gwFindCredential(t, credentials, "codex-a.json")
	renamed := gwFindCredential(t, credentials, "renamed.json")
	if first.Key != renamed.Key {
		t.Fatalf("rename changed identity key: %s != %s", first.Key, renamed.Key)
	}
	if len(first.Key) != 32 {
		t.Fatalf("identity key length = %d, want 32", len(first.Key))
	}
	for _, secret := range []string{"acct-secret-A", "alice", "codex-a", "test-key"} {
		if strings.Contains(first.Key, secret) {
			t.Fatalf("identity key leaks %q", secret)
		}
	}
	if first.Name != "al***@e***.com" {
		t.Fatalf("masked name = %q", first.Name)
	}
	if strings.Contains(first.Name, "alice") || strings.Contains(first.Name, "example.com") {
		t.Fatalf("name was not masked: %q", first.Name)
	}
	if first.AccountID != "acct-secret-A" {
		t.Fatalf("AccountID = %q", first.AccountID)
	}
	if !first.Persistent {
		t.Fatal("strong account identity should be persistent")
	}
	if first.Priority != 100 || renamed.Priority != -100 {
		t.Fatalf("priorities = %d, %d; want 100, -100", first.Priority, renamed.Priority)
	}
	if first.Plan != "plus" {
		t.Fatalf("plan = %q, want plus", first.Plan)
	}
	if first.Disabled || first.Cooldown {
		t.Fatalf("active credential marked disabled/cooldown: %#v", first)
	}
	if first.Observed.Short == nil || first.Observed.Long == nil {
		t.Fatalf("observed windows missing: %#v", first.Observed)
	}
	if first.Observed.Short.Remaining != 75 || first.Observed.Long.Remaining != 60 {
		t.Fatalf("observed remaining = short %v long %v, want 75/60", first.Observed.Short.Remaining, first.Observed.Long.Remaining)
	}
	if first.Observed.Updated != observedAt {
		t.Fatalf("observed updated = %d, want %d", first.Observed.Updated, observedAt)
	}
	if first.Observed.Source != "signals" {
		t.Fatalf("observed source = %q", first.Observed.Source)
	}
	encoded, errMarshal := json.Marshal(first)
	if errMarshal != nil {
		t.Fatalf("marshal credential: %v", errMarshal)
	}
	if bytes.Contains(encoded, []byte("acct-secret-A")) {
		t.Fatalf("AccountID leaked through JSON: %s", encoded)
	}

	disabled := gwFindCredential(t, credentials, "disabled.json")
	if !disabled.Disabled || disabled.Cooldown {
		t.Fatalf("disabled state = disabled %v cooldown %v", disabled.Disabled, disabled.Cooldown)
	}
	cooling := gwFindCredential(t, credentials, "cooling.json")
	if cooling.Disabled || !cooling.Cooldown {
		t.Fatalf("cooling state = disabled %v cooldown %v", cooling.Disabled, cooling.Cooldown)
	}
	weak := gwFindCredential(t, credentials, "priority-string.json")
	if weak.Persistent {
		t.Fatal("raw token string must not be treated as a strong identity")
	}
	if weak.AccountID != "" {
		t.Fatalf("weak account id = %q, want empty", weak.AccountID)
	}
	if weak.Priority != 50 {
		t.Fatalf("string priority = %d, want 50", weak.Priority)
	}
	if len(weak.Key) != 32 {
		t.Fatalf("weak key length = %d", len(weak.Key))
	}
	if weak.Name != "st***@e***.com" {
		t.Fatalf("weak masked name = %q", weak.Name)
	}
	for _, credential := range credentials {
		if credential.ID == "claude.json" {
			t.Fatalf("non-codex credential included: %#v", credential)
		}
	}
}

func TestGatewayRosterIdentityLifecycle(t *testing.T) {
	var mu sync.Mutex
	var current []byte
	setRoster := func(files ...map[string]any) {
		mu.Lock()
		defer mu.Unlock()
		current = gwRosterBody(t, files...)
	}
	server := gwTestServer(t, "life-key", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		body := current
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(body)
	})
	gwSetEnv(t, "life-key", server.URL)
	gateway := newGateway(wire.HostClient{})
	roster := func() []Credential {
		t.Helper()
		credentials, errRoster := gateway.Roster(context.Background())
		if errRoster != nil {
			t.Fatalf("Roster: %v", errRoster)
		}
		return credentials
	}

	setRoster(gwCodexFile("same.json", "idx-1", "acct-one", "user@example.com", "same.json", 100))
	original := roster()
	if len(original) != 1 {
		t.Fatalf("count = %d, want 1", len(original))
	}
	keyOriginal := original[0].Key

	setRoster(func() map[string]any {
		file := gwCodexFile("renamed.json", "idx-2", "acct-one", "user@example.com", "renamed.json", -50)
		file["id_token"] = map[string]any{
			"chatgpt_account_id": "acct-one",
			"plan_type":          "pro",
		}
		file["access_token"] = "rotated-token-must-not-matter"
		return file
	}())
	renamed := roster()
	if len(renamed) != 1 {
		t.Fatalf("renamed count = %d, want 1", len(renamed))
	}
	if renamed[0].Key != keyOriginal {
		t.Fatalf("rename/token refresh/priority update changed key: %s != %s", renamed[0].Key, keyOriginal)
	}
	if renamed[0].Priority != -50 || renamed[0].Plan != "pro" || renamed[0].ID != "renamed.json" {
		t.Fatalf("updated fields not reflected: %#v", renamed[0])
	}

	// Same file name, same weak fields, different strong account identity.
	setRoster(func() map[string]any {
		file := gwCodexFile("same.json", "idx-1", "acct-two", "user@example.com", "same.json", 100)
		file["created_at"] = time.Now().UTC().Format(time.RFC3339)
		return file
	}())
	replaced := roster()
	if replaced[0].Key == keyOriginal {
		t.Fatalf("same-name replacement reused old account key %s", replaced[0].Key)
	}
	if !replaced[0].Persistent {
		t.Fatal("replacement with strong identity should be persistent")
	}

	// No strong identity: neither rename nor same-name replacement may reuse the key.
	setRoster(func() map[string]any {
		file := gwCodexFile("weak.json", "idx-w", "", "weak@example.com", "weak.json", 10)
		file["id_token"] = "raw.jwt.ignored"
		return file
	}())
	weakOne := roster()
	if len(weakOne) != 1 || weakOne[0].Persistent {
		t.Fatalf("weak identity=%#v", weakOne)
	}
	keyWeak := weakOne[0].Key
	setRoster(func() map[string]any {
		file := gwCodexFile("weak-renamed.json", "idx-w2", "", "weak@example.com", "weak-renamed.json", 10)
		file["id_token"] = "raw.jwt.ignored"
		return file
	}())
	weakRenamed := roster()
	if weakRenamed[0].Persistent || weakRenamed[0].Key == keyWeak {
		t.Fatalf("weak rename reused key: %#v", weakRenamed[0])
	}
	setRoster(func() map[string]any {
		file := gwCodexFile("weak.json", "idx-w", "", "other@example.com", "weak.json", 10)
		file["id_token"] = "raw.jwt.ignored"
		return file
	}())
	weakReplaced := roster()
	if weakReplaced[0].Persistent || weakReplaced[0].Key == keyWeak {
		t.Fatalf("weak same-name replacement reused key: %#v", weakReplaced[0])
	}
}

func TestGatewayRosterHostFallback(t *testing.T) {
	var calls atomic.Int32
	var method atomic.Value
	now := time.Now()
	client := gwTestHostClient(t, func(frame *wire.Frame) (any, error) {
		method.Store(frame.Key.Name())
		calls.Add(1)
		return struct {
			Files []pluginapi.HostAuthFileEntry `json:"files"`
		}{
			Files: []pluginapi.HostAuthFileEntry{
				{
					ID: "host-a", AuthIndex: "hidx-a", Name: "host-alice.json",
					Provider: "codex", Type: "codex", Email: "alice@example.com",
					Priority: 42, Status: "active",
				},
				{
					ID: "host-disabled", AuthIndex: "hidx-d", Name: "host-disabled.json",
					Provider: "codex", Type: "codex", Disabled: true, Status: "disabled",
					Priority: -5,
				},
				{
					ID: "host-cool", AuthIndex: "hidx-c", Name: "host-cool.json",
					Provider: "codex", Type: "codex", Unavailable: true, Status: "error",
					Priority: 0, NextRetryAfter: now.Add(5 * time.Minute),
				},
				{
					ID: "host-claude", AuthIndex: "hidx-claude", Name: "claude.json",
					Provider: "claude", Type: "claude", Priority: 999,
				},
				{
					ID: "", AuthIndex: "hidx-empty", Name: "no-id.json",
					Provider: "codex", Type: "codex", Priority: 999,
				},
			},
		}, nil
	})
	server := gwTestServer(t, "unused-key", func(w http.ResponseWriter, r *http.Request) {
		t.Errorf("management API must not be called without a key: %s %s", r.Method, r.URL.Path)
		http.Error(w, "unexpected", http.StatusInternalServerError)
	})
	gwSetEnv(t, "", server.URL)

	gateway := newGateway(client)
	if gateway.Enabled() {
		t.Fatal("gateway should be passive without a management key")
	}
	credentials, errRoster := gateway.Roster(context.Background())
	if errRoster != nil {
		t.Fatalf("Roster: %v", errRoster)
	}
	if calls.Load() != 1 || method.Load() != "host.auth.list" {
		t.Fatalf("host calls=%d method=%v", calls.Load(), method.Load())
	}
	if len(credentials) != 3 {
		t.Fatalf("credential count = %d, want 3: %#v", len(credentials), credentials)
	}
	active := gwFindCredential(t, credentials, "host-a")
	if active.Key == "" || active.Persistent || active.AccountID != "" {
		t.Fatalf("fallback active credential = %#v", active)
	}
	if active.Name != "al***@e***.com" || active.Priority != 42 || active.Disabled || active.Cooldown {
		t.Fatalf("fallback active fields = %#v", active)
	}
	if active.Observed.Short != nil || active.Observed.Long != nil || active.Observed.Updated != 0 {
		t.Fatalf("fallback must not invent quota data: %#v", active.Observed)
	}
	disabled := gwFindCredential(t, credentials, "host-disabled")
	if !disabled.Disabled || disabled.Cooldown || disabled.Priority != -5 {
		t.Fatalf("fallback disabled = %#v", disabled)
	}
	cooling := gwFindCredential(t, credentials, "host-cool")
	if cooling.Disabled || !cooling.Cooldown {
		t.Fatalf("fallback cooling = %#v", cooling)
	}
}

func TestGatewayRosterHostFallbackErrorsAndCancellation(t *testing.T) {
	gwSetEnv(t, "", "http://127.0.0.1:1")

	// A zero HostClient cannot invoke host.auth.list.
	gateway := newGateway(wire.HostClient{})
	if _, errRoster := gateway.Roster(context.Background()); errRoster == nil {
		t.Fatal("Roster with unavailable host client should fail")
	}

	failing := gwTestHostClient(t, func(*wire.Frame) (any, error) {
		return nil, fmt.Errorf("host list failed")
	})
	gateway = newGateway(failing)
	if _, errRoster := gateway.Roster(context.Background()); errRoster == nil {
		t.Fatal("Roster should propagate host.auth.list failure")
	}

	var called atomic.Int32
	client := gwTestHostClient(t, func(*wire.Frame) (any, error) {
		called.Add(1)
		return struct {
			Files []pluginapi.HostAuthFileEntry `json:"files"`
		}{}, nil
	})
	gateway = newGateway(client)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, errRoster := gateway.Roster(ctx); errRoster == nil || !strings.Contains(errRoster.Error(), "canceled") {
		t.Fatalf("canceled Roster error = %v", errRoster)
	}
	if called.Load() != 0 {
		t.Fatalf("host.auth.list called %d times after cancellation", called.Load())
	}
}

func TestGatewayFetchUsageSuccess(t *testing.T) {
	now := time.Now().UTC()
	usageBody := gwUsagePayload(now)
	var mu sync.Mutex
	var captured map[string]any
	var calls int
	server := gwTestServer(t, "fetch-key", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != gatewayAPICallPath {
			t.Errorf("unexpected request: %s %s", r.Method, r.URL.Path)
			http.Error(w, "unexpected", http.StatusBadRequest)
			return
		}
		if r.Header.Get("Content-Type") != "application/json" {
			t.Errorf("Content-Type = %q", r.Header.Get("Content-Type"))
		}
		raw, _ := io.ReadAll(r.Body)
		var request map[string]any
		if errUnmarshal := json.Unmarshal(raw, &request); errUnmarshal != nil {
			t.Errorf("api-call body: %v", errUnmarshal)
		}
		mu.Lock()
		captured = request
		calls++
		mu.Unlock()
		gwWriteJSON(w, http.StatusOK, map[string]any{
			"status_code": http.StatusOK,
			"header":      map[string][]string{"X-Codex-Plan-Type": {"plus"}},
			"body":        string(usageBody),
		})
	})
	gwSetEnv(t, "fetch-key", server.URL)
	gateway := newGateway(wire.HostClient{})
	quota, code := gateway.Fetch(context.Background(), Credential{Index: "idx-1", AccountID: "acct-123"})
	if code != "" {
		t.Fatalf("Fetch code = %q, want success", code)
	}
	if quota.Short == nil || quota.Long == nil {
		t.Fatalf("Fetch windows missing: %#v", quota)
	}
	if quota.Short.Remaining != 80 || quota.Long.Remaining != 70 {
		t.Fatalf("remaining = %v/%v, want 80/70", quota.Short.Remaining, quota.Long.Remaining)
	}
	if quota.Plan != "plus" || quota.Source != "usage" || quota.Updated <= 0 {
		t.Fatalf("Fetch metadata = plan %q source %q updated %d", quota.Plan, quota.Source, quota.Updated)
	}

	mu.Lock()
	request := captured
	totalCalls := calls
	mu.Unlock()
	if totalCalls != 1 {
		t.Fatalf("api-call count = %d, want 1", totalCalls)
	}
	if request["auth_index"] != "idx-1" {
		t.Fatalf("auth_index = %#v", request["auth_index"])
	}
	if request["method"] != "GET" {
		t.Fatalf("method = %#v", request["method"])
	}
	if request["url"] != gatewayCodexUsageURL {
		t.Fatalf("url = %#v", request["url"])
	}
	if _, exists := request["proxy_url"]; exists {
		t.Fatalf("refresh must not override host proxy policy: %#v", request)
	}
	if _, exists := request["data"]; exists {
		t.Fatalf("unexpected data field: %#v", request)
	}
	headers, okHeaders := request["header"].(map[string]any)
	if !okHeaders {
		t.Fatalf("header = %#v", request["header"])
	}
	if headers["Authorization"] != "Bearer $TOKEN$" {
		t.Fatalf("Authorization = %#v, want literal $TOKEN$ placeholder", headers["Authorization"])
	}
	if headers["Chatgpt-Account-Id"] != "acct-123" {
		t.Fatalf("Chatgpt-Account-Id = %#v", headers["Chatgpt-Account-Id"])
	}
	if headers["User-Agent"] != gatewayCodexUserAgent {
		t.Fatalf("User-Agent = %#v", headers["User-Agent"])
	}
	serialized, _ := json.Marshal(request)
	if !bytes.Contains(serialized, []byte("$TOKEN$")) || bytes.Contains(serialized, []byte("eyJ")) {
		t.Fatalf("request must carry only the placeholder, got %s", serialized)
	}

	// An unsafe account ID is dropped instead of being forwarded as a header.
	quota, code = gateway.Fetch(context.Background(), Credential{Index: "idx-1", AccountID: "bad\r\nX-Evil: 1"})
	if code != "" {
		t.Fatalf("Fetch with invalid account id code = %q", code)
	}
	if quota.Plan != "plus" {
		t.Fatalf("second Fetch plan = %q", quota.Plan)
	}
	mu.Lock()
	headers, _ = captured["header"].(map[string]any)
	mu.Unlock()
	if _, exists := headers["Chatgpt-Account-Id"]; exists {
		t.Fatalf("invalid account id forwarded: %#v", headers)
	}
}

func TestGatewayFetchUpstreamFailures(t *testing.T) {
	now := time.Now().UTC()
	cases := []struct {
		name       string
		statusCode int
		body       string
		wantCode   string
	}{
		{
			name:       "normal_rate_limit_429",
			statusCode: http.StatusTooManyRequests,
			body:       `{"error":{"type":"rate_limit_error","message":"Too many requests"}}`,
			wantCode:   FailureRateLimited,
		},
		{
			name:       "usage_limit_reached_429",
			statusCode: http.StatusTooManyRequests,
			body:       `{"error":{"type":"usage_limit_reached","message":"limit reached","resets_in_seconds":3600}}`,
			wantCode:   FailureUsageLimit,
		},
		{
			name:       "auth_401",
			statusCode: http.StatusUnauthorized,
			body:       `{"error":{"message":"unauthorized"}}`,
			wantCode:   FailureAuth,
		},
		{
			name:       "auth_403",
			statusCode: http.StatusForbidden,
			body:       `{"error":{"message":"forbidden"}}`,
			wantCode:   FailureAuth,
		},
		{
			name:       "upstream_503",
			statusCode: http.StatusServiceUnavailable,
			body:       `{"error":{"message":"unavailable"}}`,
			wantCode:   FailureUpstream,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := gwTestServer(t, "up-key", func(w http.ResponseWriter, r *http.Request) {
				gwWriteJSON(w, http.StatusOK, map[string]any{
					"status_code": tc.statusCode,
					"body":        tc.body,
				})
			})
			gwSetEnv(t, "up-key", server.URL)
			gateway := newGateway(wire.HostClient{})
			quota, code := gateway.Fetch(context.Background(), Credential{Index: "idx-up"})
			if code != tc.wantCode {
				t.Fatalf("code = %q, want %q", code, tc.wantCode)
			}
			if strings.Contains(code, "Too many") || strings.Contains(code, "unauthorized") {
				t.Fatalf("error code leaks upstream body: %q", code)
			}
			if tc.name == "normal_rate_limit_429" {
				if quota.Exhausted || quota.Short != nil || quota.Long != nil || quota.BlockedUntil != 0 {
					t.Fatalf("ordinary 429 was treated as quota exhaustion: %#v", quota)
				}
			}
			if tc.name == "usage_limit_reached_429" {
				expectedReset := now.Add(time.Hour).Unix()
				if !quota.Exhausted || quota.BlockedUntil < expectedReset-2 || quota.BlockedUntil > expectedReset+5 {
					t.Fatalf("usage_limit_reached quota = %#v, want reset near %d", quota, expectedReset)
				}
			}
		})
	}
}

func TestGatewayFetchMalformedResponses(t *testing.T) {
	usageBody := string(gwUsagePayload(time.Now().UTC()))
	cases := []struct {
		name       string
		httpStatus int
		response   string
		wantCode   string
	}{
		{name: "invalid_outer_json", httpStatus: 200, response: "not json", wantCode: "invalid_refresh_response"},
		{name: "missing_status_code", httpStatus: 200, response: `{"body":"{}"}`, wantCode: "invalid_refresh_response"},
		{name: "invalid_status_code", httpStatus: 200, response: `{"status_code":999,"body":"{}"}`, wantCode: "invalid_refresh_response"},
		{name: "invalid_usage_json", httpStatus: 200, response: `{"status_code":200,"body":"not json"}`, wantCode: "invalid_usage_payload"},
		{name: "missing_usage_body", httpStatus: 200, response: `{"status_code":200}`, wantCode: "invalid_usage_payload"},
		{name: "empty_usage_body", httpStatus: 200, response: `{"status_code":200,"body":""}`, wantCode: "invalid_usage_payload"},
		{name: "plan_only_usage", httpStatus: 200, response: `{"status_code":200,"body":"{\"plan_type\":\"plus\"}"}`, wantCode: "empty_usage"},
		{name: "empty_object_usage", httpStatus: 200, response: `{"status_code":200,"body":"{}"}`, wantCode: "invalid_usage_payload"},
		{name: "valid_raw_json_body", httpStatus: 200, response: fmt.Sprintf(`{"status_code":200,"body":%s}`, usageBody), wantCode: ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := gwTestServer(t, "bad-key", func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.httpStatus)
				_, _ = w.Write([]byte(tc.response))
			})
			gwSetEnv(t, "bad-key", server.URL)
			gateway := newGateway(wire.HostClient{})
			quota, code := gateway.Fetch(context.Background(), Credential{Index: "idx-bad"})
			if code != tc.wantCode {
				t.Fatalf("code = %q, want %q (quota=%#v)", code, tc.wantCode, quota)
			}
			if tc.name == "plan_only_usage" && (quota.Short != nil || quota.Long != nil) {
				t.Fatalf("plan-only response produced windows: %#v", quota)
			}
			if tc.name == "valid_raw_json_body" && (quota.Short == nil || quota.Long == nil) {
				t.Fatalf("raw JSON envelope body not parsed: %#v", quota)
			}
		})
	}
}

func TestGatewayFetchManagementFailures(t *testing.T) {
	t.Run("management_401", func(t *testing.T) {
		server := gwTestServer(t, "right-key", func(w http.ResponseWriter, r *http.Request) {
			t.Error("handler should not run with a wrong key")
			gwWriteJSON(w, http.StatusOK, map[string]any{"status_code": 200, "body": "{}"})
		})
		gwSetEnv(t, "wrong-key", server.URL)
		quota, code := newGateway(wire.HostClient{}).Fetch(context.Background(), Credential{Index: "idx"})
		if code != "management_auth_failed" || quota.Short != nil || quota.Long != nil {
			t.Fatalf("code=%q quota=%#v", code, quota)
		}
	})
	for _, tc := range []struct {
		status   int
		wantCode string
	}{
		{http.StatusNotFound, "management_not_found"},
		{http.StatusTooManyRequests, "management_rate_limited"},
		{http.StatusInternalServerError, "management_http_error"},
	} {
		t.Run(fmt.Sprintf("management_%d", tc.status), func(t *testing.T) {
			server := gwTestServer(t, "status-key", func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte("sensitive upstream response body"))
			})
			gwSetEnv(t, "status-key", server.URL)
			quota, code := newGateway(wire.HostClient{}).Fetch(context.Background(), Credential{Index: "idx"})
			if code != tc.wantCode || quota.Short != nil {
				t.Fatalf("code=%q quota=%#v, want %q", code, quota, tc.wantCode)
			}
		})
	}

	t.Run("disabled", func(t *testing.T) {
		gwSetEnv(t, "", "http://127.0.0.1:1")
		quota, code := newGateway(wire.HostClient{}).Fetch(context.Background(), Credential{Index: "idx"})
		if code != "management_disabled" || quota.Short != nil {
			t.Fatalf("code=%q quota=%#v", code, quota)
		}
	})

	t.Run("missing_index", func(t *testing.T) {
		var calls atomic.Int32
		server := gwTestServer(t, "index-key", func(w http.ResponseWriter, r *http.Request) {
			calls.Add(1)
			gwWriteJSON(w, http.StatusOK, map[string]any{"status_code": 200, "body": "{}"})
		})
		gwSetEnv(t, "index-key", server.URL)
		quota, code := newGateway(wire.HostClient{}).Fetch(context.Background(), Credential{Index: "  "})
		if code != "missing_auth_index" || quota.Short != nil || calls.Load() != 0 {
			t.Fatalf("code=%q quota=%#v calls=%d", code, quota, calls.Load())
		}
	})

	t.Run("network_error", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
		base := server.URL
		server.Close()
		gwSetEnv(t, "net-key", base)
		_, code := newGateway(wire.HostClient{}).Fetch(context.Background(), Credential{Index: "idx"})
		if code != "network_error" {
			t.Fatalf("code=%q, want network_error", code)
		}
	})

	t.Run("timeout", func(t *testing.T) {
		started := make(chan struct{})
		server := gwTestServer(t, "slow-key", func(w http.ResponseWriter, r *http.Request) {
			close(started)
			// Bounded sleep keeps httptest.Server.Close from waiting on a
			// connection whose client already gave up.
			time.Sleep(150 * time.Millisecond)
		})
		gwSetEnv(t, "slow-key", server.URL)
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
		defer cancel()
		_, code := newGateway(wire.HostClient{}).Fetch(ctx, Credential{Index: "idx"})
		if code != "timeout" {
			t.Fatalf("code=%q, want timeout", code)
		}
		select {
		case <-started:
		case <-time.After(time.Second):
			t.Fatal("request did not reach the server")
		}
	})

	t.Run("canceled", func(t *testing.T) {
		server := gwTestServer(t, "cancel-key", func(w http.ResponseWriter, r *http.Request) {
			t.Error("handler should not run for a canceled request")
		})
		gwSetEnv(t, "cancel-key", server.URL)
		ctx, cancel := context.WithCancel(context.Background())
		cancel()
		_, code := newGateway(wire.HostClient{}).Fetch(ctx, Credential{Index: "idx"})
		if code != "canceled" {
			t.Fatalf("code=%q, want canceled", code)
		}
	})
}

func TestGatewayManagementConfiguration(t *testing.T) {
	cases := []struct {
		name string
		key  string
		url  string
		want bool
	}{
		{name: "no_key_ignores_valid_url", key: "", url: "http://127.0.0.1:8317", want: false},
		{name: "default_loopback_url", key: "k", url: "", want: true},
		{name: "localhost", key: "k", url: "http://localhost:8317", want: true},
		{name: "ipv6_loopback", key: "k", url: "http://[::1]:8317", want: true},
		{name: "ipv4_loopback_subnet", key: "k", url: "https://127.4.5.6:9000/prefix/", want: true},
		{name: "non_loopback_ip", key: "k", url: "http://192.168.1.5:8317", want: false},
		{name: "public_hostname", key: "k", url: "https://example.com", want: false},
		{name: "lookalike_hostname", key: "k", url: "http://127.0.0.1.example.com:8317", want: false},
		{name: "wildcard_bind", key: "k", url: "http://0.0.0.0:8317", want: false},
		{name: "wrong_scheme", key: "k", url: "file:///etc/passwd", want: false},
		{name: "userinfo", key: "k", url: "http://user:pass@127.0.0.1:8317", want: false},
		{name: "query", key: "k", url: "http://127.0.0.1:8317?key=secret", want: false},
		{name: "fragment", key: "k", url: "http://127.0.0.1:8317/#x", want: false},
		{name: "dotdot_path", key: "k", url: "http://127.0.0.1:8317/prefix/../other", want: false},
		{name: "zero_port", key: "k", url: "http://127.0.0.1:0", want: false},
		{name: "key_control_char", key: "bad\nkey", url: "http://127.0.0.1:8317", want: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			gwSetEnv(t, tc.key, tc.url)
			gateway := newGateway(wire.HostClient{})
			if gateway.Enabled() != tc.want {
				t.Fatalf("Enabled() = %v, want %v", gateway.Enabled(), tc.want)
			}
			if !tc.want {
				return
			}
			transport, okTransport := gateway.httpClient.Transport.(*http.Transport)
			if !okTransport || transport.Proxy != nil {
				t.Fatalf("loopback client must disable proxy lookup: %#v", gateway.httpClient.Transport)
			}
			if gateway.httpClient.CheckRedirect == nil {
				t.Fatal("redirect policy not set")
			}
			if errRedirect := gateway.httpClient.CheckRedirect(nil, nil); errRedirect != http.ErrUseLastResponse {
				t.Fatalf("redirect error = %v, want ErrUseLastResponse", errRedirect)
			}
		})
	}

	t.Run("base_path_join", func(t *testing.T) {
		var gotPath string
		server := gwTestServer(t, "prefix-key", func(w http.ResponseWriter, r *http.Request) {
			gotPath = r.URL.Path
			gwWriteJSON(w, http.StatusOK, map[string]any{"files": []any{}})
		})
		gwSetEnv(t, "prefix-key", server.URL+"/prefix/")
		credentials, errRoster := newGateway(wire.HostClient{}).Roster(context.Background())
		if errRoster != nil {
			t.Fatalf("Roster: %v", errRoster)
		}
		if gotPath != "/prefix"+gatewayRosterPath || len(credentials) != 0 {
			t.Fatalf("path=%q credentials=%#v", gotPath, credentials)
		}
	})

	t.Run("key_file", func(t *testing.T) {
		server := gwTestServer(t, "file-secret", func(w http.ResponseWriter, r *http.Request) {
			gwWriteJSON(w, http.StatusOK, map[string]any{"files": []any{}})
		})
		keyFile := filepath.Join(t.TempDir(), "management-key")
		if errWrite := os.WriteFile(keyFile, []byte("  file-secret\n"), 0o600); errWrite != nil {
			t.Fatal(errWrite)
		}
		t.Setenv("PACE_MANAGEMENT_KEY", "")
		t.Setenv("PACE_MANAGEMENT_KEY_FILE", keyFile)
		t.Setenv("PACE_MANAGEMENT_URL", server.URL)
		gateway := newGateway(wire.HostClient{})
		if !gateway.Enabled() {
			t.Fatal("key file did not enable the gateway")
		}
		if _, errRoster := gateway.Roster(context.Background()); errRoster != nil {
			t.Fatalf("Roster with key file: %v", errRoster)
		}
	})

	t.Run("key_file_limits", func(t *testing.T) {
		dir := t.TempDir()
		missing := filepath.Join(dir, "missing")
		gwSetEnv(t, "", "http://127.0.0.1:8317")
		t.Setenv("PACE_MANAGEMENT_KEY_FILE", missing)
		if newGateway(wire.HostClient{}).Enabled() {
			t.Fatal("missing key file enabled the gateway")
		}
		large := filepath.Join(dir, "large")
		if errWrite := os.WriteFile(large, bytes.Repeat([]byte("a"), gatewayKeyLimit+1), 0o600); errWrite != nil {
			t.Fatal(errWrite)
		}
		t.Setenv("PACE_MANAGEMENT_KEY_FILE", large)
		if newGateway(wire.HostClient{}).Enabled() {
			t.Fatal("oversized key file enabled the gateway")
		}
	})
}

func TestGatewayStrategy(t *testing.T) {
	var sawPath atomic.Value
	server := gwTestServer(t, "strategy-key", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			t.Errorf("strategy method = %s", r.Method)
		}
		sawPath.Store(r.URL.Path)
		gwWriteJSON(w, http.StatusOK, map[string]string{"strategy": "fill-first"})
	})
	gwSetEnv(t, "strategy-key", server.URL)
	gateway := newGateway(wire.HostClient{})
	if got := gateway.Strategy(context.Background()); got != "fill-first" {
		t.Fatalf("Strategy = %q, want fill-first", got)
	}
	if sawPath.Load() != gatewayStrategyPath {
		t.Fatalf("strategy path = %v", sawPath.Load())
	}

	// Management failures degrade to an unknown strategy.
	gwSetEnv(t, "wrong-key", server.URL)
	if got := newGateway(wire.HostClient{}).Strategy(context.Background()); got != "" {
		t.Fatalf("unauthorized Strategy = %q, want empty", got)
	}
	gwSetEnv(t, "", server.URL)
	if got := newGateway(wire.HostClient{}).Strategy(context.Background()); got != "" {
		t.Fatalf("disabled Strategy = %q, want empty", got)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	gwSetEnv(t, "strategy-key", server.URL)
	if got := newGateway(wire.HostClient{}).Strategy(ctx); got != "" {
		t.Fatalf("canceled Strategy = %q, want empty", got)
	}

	badServer := gwTestServer(t, "strategy-key", func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"strategy":"<script>alert(1)</script>"}`))
	})
	gwSetEnv(t, "strategy-key", badServer.URL)
	if got := newGateway(wire.HostClient{}).Strategy(context.Background()); got != "" {
		t.Fatalf("unsafe Strategy = %q, want empty", got)
	}
}

func TestGatewayRosterManagementErrors(t *testing.T) {
	t.Run("authorization_failure_does_not_leak_body_or_key", func(t *testing.T) {
		server := gwTestServer(t, "right-key", func(w http.ResponseWriter, r *http.Request) {
			t.Error("handler should not run with a wrong key")
			gwWriteJSON(w, http.StatusOK, map[string]any{"files": []any{}})
		})
		gwSetEnv(t, "wrong-key-secret", server.URL)
		_, errRoster := newGateway(wire.HostClient{}).Roster(context.Background())
		if errRoster == nil {
			t.Fatal("Roster should fail on HTTP 401")
		}
		for _, sensitive := range []string{"unauthorized response body", "wrong-key-secret", "right-key"} {
			if strings.Contains(errRoster.Error(), sensitive) {
				t.Fatalf("roster error leaks %q: %v", sensitive, errRoster)
			}
		}
	})

	t.Run("server_error_does_not_leak_body", func(t *testing.T) {
		server := gwTestServer(t, "err-key", func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusInternalServerError)
			_, _ = w.Write([]byte("database password in response"))
		})
		gwSetEnv(t, "err-key", server.URL)
		_, errRoster := newGateway(wire.HostClient{}).Roster(context.Background())
		if errRoster == nil || strings.Contains(errRoster.Error(), "database password") {
			t.Fatalf("Roster error = %v", errRoster)
		}
	})

	invalidResponses := []struct {
		name string
		body string
	}{
		{name: "invalid_json", body: "not json"},
		{name: "missing_files", body: `{"observed_at":"2026-01-01T00:00:00Z"}`},
		{name: "null_files", body: `{"files":null}`},
		{name: "object_instead_of_array", body: `{"files":{}}`},
		{name: "all_entries_malformed", body: `{"files":[{"id":123,"provider":"codex"}]}`},
		{name: "empty_body", body: ""},
	}
	for _, tc := range invalidResponses {
		t.Run(tc.name, func(t *testing.T) {
			server := gwTestServer(t, "invalid-key", func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(tc.body))
			})
			gwSetEnv(t, "invalid-key", server.URL)
			credentials, errRoster := newGateway(wire.HostClient{}).Roster(context.Background())
			if errRoster == nil {
				t.Fatalf("Roster accepted malformed response: %#v", credentials)
			}
		})
	}

	t.Run("one_malformed_entry_is_skipped", func(t *testing.T) {
		payload := `{"files":[{"id":123,"provider":"codex"},` +
			`{"id":"good.json","auth_index":"good-idx","name":"good.json","provider":"codex","priority":1}]}`
		server := gwTestServer(t, "mixed-key", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(payload))
		})
		gwSetEnv(t, "mixed-key", server.URL)
		credentials, errRoster := newGateway(wire.HostClient{}).Roster(context.Background())
		if errRoster != nil || len(credentials) != 1 || credentials[0].ID != "good.json" {
			t.Fatalf("credentials=%#v err=%v", credentials, errRoster)
		}
	})

	t.Run("redirect_is_not_followed", func(t *testing.T) {
		var targetCalls atomic.Int32
		target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			targetCalls.Add(1)
			gwWriteJSON(w, http.StatusOK, map[string]any{"files": []any{}})
		}))
		defer target.Close()
		server := gwTestServer(t, "redirect-key", func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, target.URL+gatewayRosterPath, http.StatusFound)
		})
		gwSetEnv(t, "redirect-key", server.URL)
		_, errRoster := newGateway(wire.HostClient{}).Roster(context.Background())
		if errRoster == nil {
			t.Fatal("Roster should treat redirect as failure")
		}
		if targetCalls.Load() != 0 {
			t.Fatalf("redirect target called %d times", targetCalls.Load())
		}
	})
}

func TestGatewayMaskNameAndPriorityHelpers(t *testing.T) {
	maskCases := []struct {
		email, label, name, id string
		want                   string
	}{
		{"alice@example.com", "", "", "", "al***@e***.com"},
		{"", "", "alice@example.com.json", "", "al***@e***.com"},
		{"", "", "codex-account-123456.json", "", "co***56"},
		{"", "", "", "abcdef123", "ab***23"},
		{"", "short", "", "", "s***t"},
		{"", "", "<script>", "", "sc***pt"},
		{"", "", "a\nb", "", "a***b"},
		{"", "", "", "", "Codex account"},
		{"", "subdomain@deep.example.org", "", "", "su***@d***.org"},
	}
	for _, tc := range maskCases {
		if got := gatewayMaskName(tc.email, tc.label, tc.name, tc.id); got != tc.want {
			t.Errorf("gatewayMaskName(%q,%q,%q,%q) = %q, want %q", tc.email, tc.label, tc.name, tc.id, got, tc.want)
		}
	}

	priorityCases := []struct {
		raw  string
		want int
		ok   bool
	}{
		{`100`, 100, true},
		{`0`, 0, true},
		{`-100`, -100, true},
		{`"50"`, 50, true},
		{`"-5"`, -5, true},
		{`10.0`, 10, true},
		{`10.5`, 0, false},
		{`null`, 0, false},
		{`"abc"`, 0, false},
		{`1e30`, 0, false},
	}
	for _, tc := range priorityCases {
		got, ok := gatewayParsePriority(json.RawMessage(tc.raw))
		if got != tc.want || ok != tc.ok {
			t.Errorf("gatewayParsePriority(%s) = (%d,%v), want (%d,%v)", tc.raw, got, ok, tc.want, tc.ok)
		}
	}
}
