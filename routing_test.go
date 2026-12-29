package main

import (
	"fmt"
	"math"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	api "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginapi"
)

func sample(at int64, remaining, hours float64) *Snapshot {
	return &Snapshot{Quota: Quota{Long: &Window{Remaining: remaining, Reset: at + int64(hours*3600), At: at, Seconds: 604800}, Updated: at, Plan: "plus", Source: "headers"}}
}
func fixture(count int, now time.Time) (*roster, api.SchedulerPickRequest) {
	p := &roster{byID: make(map[string]*account, count), synced: now.Unix()}
	r := api.SchedulerPickRequest{Model: "gpt-5", Providers: []string{"codex"}, Options: api.SchedulerOptions{Metadata: map[string]any{"session_affinity_model": "", "session_affinity_provider": "mixed", "selection_id": "s"}}}
	for i := 0; i < count; i++ {
		id := fmt.Sprintf("a%04d", i)
		a := &account{Credential: Credential{ID: id, Key: id, Index: id, Name: id, Priority: 100, Persistent: true}}
		a.snap.Store(sample(now.Unix(), 70, 24))
		p.byID[id] = a
		r.Candidates = append(r.Candidates, api.SchedulerAuthCandidate{ID: id, Provider: "codex", Priority: 100, Status: "active"})
	}
	return p, r
}
func TestPace(t *testing.T) {
	at := int64(1700000000)
	for _, tc := range []struct{ remaining, hours, want float64 }{{80, 10, 8}, {30, 2, 15}, {90, 72, 1.25}, {50, 24, 50.0 / 24}, {50, 0.25, 100}, {0, 5, 0}, {50, -1, 0}, {50, 0, 0}} {
		if got := pace(sample(at, tc.remaining, tc.hours).Long, at, .5); math.Abs(got-tc.want) > 1e-8 {
			t.Fatalf("%v got %f", tc, got)
		}
	}
	now := time.Unix(at, 0)
	p, r := fixture(4, now)
	for i, v := range [][2]float64{{80, 10}, {30, 2}, {90, 72}, {50, 24}} {
		p.byID[r.Candidates[i].ID].snap.Store(sample(at, v[0], v[1]))
	}
	for _, i := range []int{1, 0, 3, 2} {
		a := new(picker).selectAccount(&r, p, defaults(), now, false, &Event{})
		if a == nil || a.ID != r.Candidates[i].ID {
			t.Fatalf("want %d, got %v", i, a)
		}
		r.Candidates[i].Status = "disabled"
	}
}
func TestWindowTrust(t *testing.T) {
	at := int64(1700000000)
	c := defaults()
	for _, tc := range []struct {
		want   string
		modify func(*Snapshot)
	}{
		{"fresh", func(s *Snapshot) { s.Short = nil }}, {"unknown", func(s *Snapshot) { s.Long = nil }},
		{"exhausted_short", func(s *Snapshot) { s.Short.Remaining = 0 }}, {"exhausted_long", func(s *Snapshot) { s.Long.Remaining = 0; s.Long.At -= 86400 }},
		{"aging", func(s *Snapshot) { s.Long.At -= 4000 }}, {"stale", func(s *Snapshot) { s.Short.At -= 7200 }},
		{"stale", func(s *Snapshot) { s.Long.Reset = at }}, {"stale", func(s *Snapshot) { s.Short.Reset = at - 1 }},
		{"fresh", func(s *Snapshot) { s.Failures = 3; s.Failure = "network" }}, {"cooldown", func(s *Snapshot) { s.BlockedUntil = at + 9 }},
	} {
		s := sample(at, 80, 24)
		s.Short = &Window{Remaining: 25, Reset: at + 3600, At: at, Seconds: 18000}
		tc.modify(s)
		if got := assess(s, c, at); got.status != tc.want {
			t.Errorf("want %s got %+v", tc.want, got)
		}
	}
}
func TestNativePriorityAndSentinel(t *testing.T) {
	now := time.Now()
	p, r := fixture(4, now)
	c := defaults()
	var pick picker
	for i, v := range []float64{3, 8, 20, 100} {
		s := sample(now.Unix(), v, 1)
		s.Plan = []string{"team", "plus", "pro", "free"}[i]
		p.byID[r.Candidates[i].ID].snap.Store(s)
		r.Candidates[i].Priority = []int{100, 100, 50, -100}[i]
	}
	check := func(i int) {
		t.Helper()
		v := pick.selectAccount(&r, p, c, now, false, &Event{})
		if i < 0 && v != nil || i >= 0 && (v == nil || v.ID != r.Candidates[i].ID) {
			t.Fatalf("expected %d got %v", i, v)
		}
	}
	check(1)
	r.Candidates[1].Priority = -100
	check(0)
	r.Candidates[1].Priority = 100
	check(1)
	r.Candidates[0].Priority = 0
	r.Candidates[1].Priority = 0
	r.Candidates[2].Priority = -1
	check(1)
	r.Candidates[0].Status = "cooldown"
	r.Candidates[1].Status = "disabled"
	check(2)
	p.byID[r.Candidates[2].ID].snap.Store(sample(now.Unix(), 0, 3))
	check(3)
	p.byID[r.Candidates[3].ID].snap.Store(sample(now.Unix(), 0, 3))
	check(-1)
	r.Candidates = nil
	check(-1)
}
func TestUnknownAndProtection(t *testing.T) {
	now := time.Now()
	p, r := fixture(2, now)
	c := defaults()
	var pick picker
	a, b := p.byID[r.Candidates[0].ID], p.byID[r.Candidates[1].ID]
	check := func(want *account) {
		t.Helper()
		if got := pick.selectAccount(&r, p, c, now, false, &Event{}); got != want {
			t.Fatalf("want %p got %p", want, got)
		}
	}
	a.snap.Store(nil)
	check(nil)
	r.Candidates[0].Priority = -1
	check(b)
	r.Candidates[0].Priority = 100
	s := sample(now.Unix(), 80, 24)
	s.Short = &Window{Remaining: 9, Reset: now.Unix() + 1800, At: now.Unix(), Seconds: 18000}
	a.snap.Store(s)
	check(b)
	c.Protect = false
	check(a)
	c.Protect = true
	r.Candidates[0].Priority = 101
	check(a)
	r.Candidates[1].Provider = "other"
	check(nil)
}
func TestRotationAndBursts(t *testing.T) {
	now := time.Now()
	p, r := fixture(4, now)
	c := defaults()
	var pick picker
	counts := map[string]int{}
	p.byID[r.Candidates[0].ID].snap.Store(sample(now.Unix(), 69, 24))
	for i := 0; i < 400; i++ {
		a := pick.selectAccount(&r, p, c, now, false, &Event{})
		counts[a.ID]++
		r.Candidates[0], r.Candidates[2] = r.Candidates[2], r.Candidates[0]
	}
	for id := range p.byID {
		if counts[id] != 100 {
			t.Fatal(counts)
		}
	}
	var used sync.Map
	var wg sync.WaitGroup
	var taken atomic.Int64
	for range 128 {
		wg.Go(func() {
			a := pick.selectAccount(&r, p, c, now, true, &Event{})
			if a != nil {
				taken.Add(1)
				used.Store(a.ID, true)
			}
		})
	}
	wg.Wait()
	for id := range p.byID {
		if _, ok := used.Load(id); !ok {
			t.Fatalf("burst omitted %s", id)
		}
	}
	if taken.Load() < 64 {
		t.Fatal(taken.Load())
	}
	if p.byID[r.Candidates[0].ID].snap.Load().Long.Remaining != 69 {
		t.Fatal("pressure mutated actual quota")
	}
}
func TestCompatibilityGuards(t *testing.T) {
	_, r := fixture(2, time.Now())
	if skip, _ := guard(&r, false); skip != "" {
		t.Fatal(skip)
	}
	for k, v := range map[string]any{"pinned_auth_id": "a", "execution_session_id": "opaque", "parent_session_id": "opaque", "session_affinity_model": r.Model} {
		r.Options.Metadata[k] = v
		if skip, _ := guard(&r, false); skip == "" {
			t.Fatal(k)
		}
		delete(r.Options.Metadata, k)
		r.Options.Metadata["session_affinity_model"] = ""
	}
	delete(r.Options.Metadata, "session_affinity_model")
	if skip, _ := guard(&r, false); skip == "" {
		t.Fatal("missing guard")
	}
	if skip, _ := guard(&r, true); skip == "" {
		t.Fatal("full request entered advisor")
	}
	if skip, _ := guard(&api.SchedulerPickRequest{Candidates: r.Candidates}, true); skip != "" {
		t.Fatal(skip)
	}
}
func BenchmarkScheduler(b *testing.B) {
	for _, n := range []int{8, 64, 256} {
		b.Run(fmt.Sprint(n), func(b *testing.B) {
			now := time.Now()
			p, r := fixture(n, now)
			c := defaults()
			c.Mode = "pace"
			var pick picker
			b.ReportAllocs()
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				pick.selectAccount(&r, p, c, now.Add(time.Duration(i%60000)*time.Millisecond), true, &Event{})
			}
		})
	}
}
