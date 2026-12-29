package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	api "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginapi"
)

type mockSource struct {
	files []Credential
	calls atomic.Int64
	fetch func(context.Context, Credential) (Quota, string)
}

func (g *mockSource) Roster(ctx context.Context) ([]Credential, error) { return g.files, ctx.Err() }
func (g *mockSource) Strategy(context.Context) string                  { return "weighted-round-robin" }
func (g *mockSource) Enabled() bool                                    { return true }
func (g *mockSource) Fetch(ctx context.Context, c Credential) (Quota, string) {
	g.calls.Add(1)
	return g.fetch(ctx, c)
}
func eventually(t *testing.T, f func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for !f() {
		if time.Now().After(deadline) {
			t.Fatal("condition timed out")
		}
		time.Sleep(5 * time.Millisecond)
	}
}
func fakeSource(n int) (*mockSource, api.SchedulerPickRequest) {
	now := time.Now()
	p, r := fixture(n, now)
	g := &mockSource{}
	for i, x := range r.Candidates {
		c := p.byID[x.ID].Credential
		c.Name = "masked-" + strconv.Itoa(i)
		c.Observed = sample(now.Unix(), float64(90-i), 10).Quota
		g.files = append(g.files, c)
	}
	return g, r
}
func live(t *testing.T, g *mockSource, dir string) *engine {
	t.Helper()
	e := start(g, "scheduler", dir)
	t.Cleanup(e.stop)
	eventually(t, func() bool { return len(e.pool.Load().byID) == len(g.files) })
	return e
}
func TestModeAndAuditCorrelation(t *testing.T) {
	g, r := fakeSource(2)
	dir := t.TempDir()
	e := live(t, g, dir)
	if !e.db.ok() || e.config.Load().Mode != "observe" || e.pick(&r).Handled {
		t.Fatal("observe must yield")
	}
	c := defaults()
	c.Mode = "pace"
	if err := e.submit(command{config: &c}); err != nil {
		t.Fatal(err)
	}
	r.Options.Metadata["session_affinity_model"] = r.Model
	if e.pick(&r).Handled {
		t.Fatal("stole an affinity request")
	}
	r.Options.Metadata["session_affinity_model"] = ""
	r.Options.Metadata["selection_id"] = "volatile-selection"
	full := r.Candidates
	r.Candidates = full[:1]
	if e.pick(&r).Handled {
		t.Fatal("single candidate")
	}
	r.Candidates = full
	pick := e.pick(&r)
	if !pick.Handled {
		t.Fatal("expected a valid choice")
	}
	e.usage(&api.UsageRecord{Provider: "codex", AuthID: pick.AuthID, SessionID: "unlogged-session", SelectionID: "volatile-selection", APIKey: "unlogged-secret", ResponseHeaders: http.Header{"X-Codex-Secondary-Used-Percent": {"100"}, "X-Codex-Secondary-Window-Minutes": {"10080"}, "X-Codex-Secondary-Reset-After-Seconds": {"120000"}}})
	eventually(t, func() bool { v, _, _ := e.db.report(); return len(v) == 4 && v[0].Actual != "" })
	v, _, d := e.db.report()
	if v[0].Actual != v[0].Recommended || !v[2].Affinity || v[3].Actual != "" || len(d) != 1 {
		t.Fatalf("unexpected audit data %+v", v)
	}
	if p := e.pick(&r); !p.Handled || p.AuthID == pick.AuthID {
		t.Fatal("ignored passive exhaustion")
	}
	c.Mode = "native"
	if err := e.submit(command{config: &c}); err != nil || e.pick(&r).Handled {
		t.Fatal("native must not handle")
	}
	if g.calls.Load() != 0 {
		t.Fatal("synchronous fetch")
	}
	e.stop()
	db, err := os.ReadFile(filepath.Join(dir, "pace.db"))
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{"volatile-selection", "unlogged-session", "unlogged-secret"} {
		if bytes.Contains(db, []byte(s)) {
			t.Fatal("sensitive data stored")
		}
	}
}
func TestRefreshDedupConcurrencyAndShutdown(t *testing.T) {
	g, _ := fakeSource(4)
	var running, peak atomic.Int64
	unblock := make(chan struct{})
	g.fetch = func(ctx context.Context, c Credential) (Quota, string) {
		n := running.Add(1)
		defer running.Add(-1)
		for p := peak.Load(); n > p && !peak.CompareAndSwap(p, n); p = peak.Load() {
		}
		select {
		case <-ctx.Done():
			return Quota{}, "cancelled"
		case <-unblock:
			return Quota{}, "network"
		}
	}
	e := live(t, g, t.TempDir())
	c := defaults()
	c.Concurrency = 2
	if err := e.submit(command{config: &c}); err != nil {
		t.Fatal(err)
	}
	for range 3 {
		if err := e.submit(command{keys: []string{}}); err != nil {
			t.Fatal(err)
		}
	}
	eventually(t, func() bool { return running.Load() == 2 })
	close(unblock)
	eventually(t, func() bool {
		for _, a := range e.pool.Load().byID {
			if a.snap.Load().Failures != 1 {
				return false
			}
		}
		return true
	})
	if g.calls.Load() != 4 || peak.Load() != 2 {
		t.Errorf("calls %d peak %d", g.calls.Load(), peak.Load())
	}
	for _, a := range e.pool.Load().byID {
		s := a.snap.Load()
		if s.Next-s.FailedAt != 60 || s.Long == nil || s.Failure != "network" {
			t.Fatalf("backoff erased cache %+v", s)
		}
	}
	unblock = make(chan struct{})
	if err := e.submit(command{keys: []string{g.files[0].Key}}); err != nil {
		t.Fatal(err)
	}
	eventually(t, func() bool { return running.Load() == 1 })
	e.stop()
	e.stop()
	if running.Load() != 0 {
		t.Fatal("worker leaked")
	}
}
func TestRestartIdentityAndCorruption(t *testing.T) {
	dir := t.TempDir()
	g, _ := fakeSource(2)
	e := live(t, g, dir)
	c := defaults()
	c.Mode = "pace"
	c.TiePercent = 5
	if err := e.submit(command{config: &c}); err != nil {
		t.Fatal(err)
	}
	if _, _, err := openStore(dir); err == nil {
		t.Fatal("duplicate worker acquired DB")
	}
	e.stop()
	g.files[0].ID = "renamed"
	g.files[0].Observed = Quota{}
	g.files[1].Key = "new-account"
	g.files[1].Observed = Quota{}
	e = live(t, g, dir)
	if *e.config.Load() != c {
		t.Fatal("settings did not survive")
	}
	if e.pool.Load().byID["renamed"].snap.Load().Long == nil || e.pool.Load().byID[g.files[1].ID].snap.Load().Long != nil {
		t.Fatal("incorrect cache identity")
	}
	e.stop()
	if err := os.WriteFile(filepath.Join(dir, "pace.db"), bytes.Repeat([]byte("not sqlite"), 50), 0600); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{dir, filepath.Join(dir, "pace.db", "invalid")} {
		g, r := fakeSource(2)
		e = start(g, "scheduler", path)
		if e.db.ok() || e.pick(&r).Handled || e.submit(command{config: &c}) == nil {
			t.Fatal("storage fault did not yield")
		}
		if e.state()["storage"] != "error" {
			t.Fatal("storage status")
		}
		e.stop()
	}
}
func TestRetentionAndClear(t *testing.T) {
	db, c, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer db.close()
	j := newJournal()
	now := time.Now().Unix()
	c.MaxRecords = 2
	for i := range 6 {
		j.events = append(j.events, Event{At: now - int64(5-i)*10})
	}
	j.counts["redacted"] = 7
	if err := j.flush(db, c, now, true); err != nil {
		t.Fatal(err)
	}
	events, _, dist := db.report()
	if len(events) != 2 || len(dist) != 1 || dist[0].Count != 7 {
		t.Fatalf("events=%d dist=%v", len(events), dist)
	}
	if err := db.clear(); err != nil {
		t.Fatal(err)
	}
	events, _, dist = db.report()
	if len(events)+len(dist) != 0 {
		t.Fatal("clear failed")
	}
}
func TestRefreshSchedule(t *testing.T) {
	now := time.Now().Unix()
	s := sample(now, 90, 24)
	c := defaults()
	if schedule(*s, c, now) != now+7200 {
		t.Fatal("idle")
	}
	s.Active = now
	if schedule(*s, c, now) != now+1800 {
		t.Fatal("active")
	}
	s.Long.Reset = now + 15
	if schedule(*s, c, now) != now+75 {
		t.Fatal("reset")
	}
}
func TestManagementAndRoleRegistration(t *testing.T) {
	for _, role := range []string{"advisor", "scheduler"} {
		r := info(role)
		if r.Capabilities.Advisor == r.Capabilities.Scheduler || r.Capabilities.Advisor != (role == "advisor") || r.Metadata.GitHubRepository == "" {
			t.Fatal("invalid role registration")
		}
	}
	g, _ := fakeSource(2)
	e := live(t, g, t.TempDir())
	cfg := defaults()
	cfg.Mode = "pace"
	b, _ := json.Marshal(cfg)
	req := api.ManagementRequest{Method: "PUT", Path: managementPath + "/settings", Body: b}
	if e.manage(req).StatusCode != 200 {
		t.Fatal("settings")
	}
	for _, bad := range [][]byte{nil, []byte(`{`), append(b, []byte(` {}`)...), []byte(`{"mode":"other"}`)} {
		req.Body = bad
		if e.manage(req).StatusCode != 400 {
			t.Fatal("invalid setting accepted")
		}
	}
	req = api.ManagementRequest{Method: "GET", Path: publicPath}
	resp := e.manage(req)
	if resp.StatusCode != 200 || !bytes.Contains(resp.Body, []byte(`<div id="root"></div>`)) || !bytes.Contains(resp.Body, []byte("<script")) {
		t.Fatal("missing embedded page")
	}
	req.Path = publicPath + "/state"
	if e.manage(req).StatusCode != 404 {
		t.Fatal("resource not isolated")
	}
	e.stop()
	if !errors.Is(e.submit(command{}), context.Canceled) {
		t.Fatal("stopped worker accepted command")
	}
}
func TestPickerWithConcurrentPublication(t *testing.T) {
	g, r := fakeSource(8)
	e := live(t, g, t.TempDir())
	var wg sync.WaitGroup
	for range 12 {
		wg.Go(func() {
			for range 100 {
				e.pick(&r)
			}
		})
	}
	for i := 0; i < 6; i++ {
		c := defaults()
		if i%2 == 0 {
			c.Mode = "pace"
		}
		c.MaxRecords = 30
		if err := e.submit(command{config: &c}); err != nil {
			t.Fatal(err)
		}
		e.usage(&api.UsageRecord{Provider: "codex", AuthID: g.files[0].ID})
	}
	wg.Wait()
}
