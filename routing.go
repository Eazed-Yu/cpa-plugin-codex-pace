package main

import (
	"math"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	api "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginapi"
)

// Config is published by value. No picker observes a half-applied settings edit.
type Config struct {
	Mode              string  `json:"mode"`
	RefreshMinutes    int     `json:"refreshMinutes"`
	IdleMinutes       int     `json:"idleMinutes"`
	TTLMinutes        int     `json:"ttlMinutes"`
	ResetDelaySeconds int     `json:"resetDelaySeconds"`
	Concurrency       int     `json:"concurrency"`
	ActiveMinutes     int     `json:"activeMinutes"`
	StartupRefresh    bool    `json:"startupRefresh"`
	Protect           bool    `json:"protect"`
	Threshold         float64 `json:"threshold"`
	MinimumHours      float64 `json:"minimumHours"`
	TiePercent        float64 `json:"tiePercent"`
	RetentionDays     int     `json:"retentionDays"`
	SamplePercent     int     `json:"samplePercent"`
	MaxRecords        int     `json:"maxRecords"`
}

func defaults() Config {
	return Config{Mode: "observe", RefreshMinutes: 30, IdleMinutes: 120, TTLMinutes: 120, ResetDelaySeconds: 60, Concurrency: 1, ActiveMinutes: 30, Protect: true, Threshold: 10, MinimumHours: 0.5, TiePercent: 2, RetentionDays: 30, SamplePercent: 100, MaxRecords: 5000}
}
func (c Config) valid() bool {
	return (c.Mode == "native" || c.Mode == "observe" || c.Mode == "pace") &&
		c.RefreshMinutes >= 1 && c.RefreshMinutes <= 10080 &&
		c.IdleMinutes >= 1 && c.IdleMinutes <= 10080 &&
		c.TTLMinutes >= 1 && c.TTLMinutes <= 10080 &&
		c.ResetDelaySeconds >= 0 && c.ResetDelaySeconds <= 86400 &&
		c.Concurrency >= 1 && c.Concurrency <= 16 &&
		c.ActiveMinutes >= 1 && c.ActiveMinutes <= 10080 &&
		c.Threshold >= 0 && c.Threshold <= 100 &&
		c.MinimumHours >= 0.01 && c.MinimumHours <= 168 &&
		c.TiePercent >= 0 && c.TiePercent <= 100 &&
		c.RetentionDays >= 1 && c.RetentionDays <= 365 &&
		c.SamplePercent >= 0 && c.SamplePercent <= 100 &&
		c.MaxRecords >= 1 && c.MaxRecords <= 100000
}

type Snapshot struct {
	Quota
	Next     int64  `json:"next"`
	Failure  string `json:"failure"`
	Failures int    `json:"failures"`
	FailedAt int64  `json:"failedAt"`
	Active   int64  `json:"active"`
}

// A virtual finish time only models bursts of new picks, never consumed quota.
// One reservation costs 100 ms; a quiet period drains the estimate completely.
type pressure struct {
	finish atomic.Int64
	turn   atomic.Uint64
}
type account struct {
	Credential
	snap atomic.Pointer[Snapshot]
	load pressure
}
type roster struct {
	byID   map[string]*account
	synced int64
}
type assessment struct {
	status         string
	score          float64
	low, exhausted bool
}

func pace(w *Window, now int64, minHours float64) float64 {
	if w == nil || w.Reset <= now || w.Remaining <= 0 || w.Remaining > 100 {
		return 0
	}
	return w.Remaining / math.Max(float64(w.Reset-now)/3600, minHours)
}
func assess(s *Snapshot, c Config, now int64) assessment {
	if s == nil {
		return assessment{status: "unknown"}
	}
	for _, w := range []*Window{s.Short, s.Long} {
		// Bad duration/time evidence cannot push selection down a priority tier.
		if w != nil && (w.At <= 0 || w.At > now || w.Seconds > maxWindowSeconds || w.Reset-w.At > w.Seconds+resetConflictTolerance ||
			w == s.Short && w.Seconds != fiveHourWindowSeconds || w == s.Long && w.Seconds < weeklyWindowSeconds) {
			return assessment{status: "unknown"}
		}
		if w != nil && w.Reset > now && w.Remaining == 0 {
			if w == s.Short {
				return assessment{status: "exhausted_short", exhausted: true}
			}
			return assessment{status: "exhausted_long", exhausted: true}
		}
	}
	if s.BlockedUntil > now {
		return assessment{status: "cooldown", exhausted: true}
	}
	// A limit with no reliable deadline is not a timed exclusion, and an
	// expired account-level marker is not proof of a new window either.
	if s.Exhausted || s.Long == nil {
		return assessment{status: "unknown"}
	}
	status := "fresh"
	for _, w := range []*Window{s.Short, s.Long} {
		if w == nil {
			continue
		}
		age := now - w.At
		if age >= int64(c.TTLMinutes)*60 || w.Reset <= now || w.Remaining < 0 || w.Remaining > 100 || math.IsNaN(w.Remaining) {
			return assessment{status: "stale"}
		}
		if age >= int64(c.TTLMinutes)*30 {
			status = "aging"
		}
	}
	return assessment{status: status, score: pace(s.Long, now, c.MinimumHours), low: c.Protect && s.Short != nil && s.Short.Remaining < c.Threshold}
}

type Event struct {
	At          int64   `json:"at"`
	Model       string  `json:"model"`
	Count       int     `json:"count"`
	Priority    *int    `json:"priority"`
	Recommended string  `json:"recommended"`
	Actual      string  `json:"actual"`
	Mode        string  `json:"mode"`
	Reason      string  `json:"reason"`
	Fallback    string  `json:"fallback"`
	Affinity    bool    `json:"affinity"`
	Micros      int64   `json:"micros"`
	Score       float64 `json:"score"`
	Effective   float64 `json:"effective"`
	selection   string  // transient, never serialized
}

type option struct {
	a                *account
	score, effective float64
	finish           int64
	low              bool
}
type picker struct{ turn atomic.Uint64 }

// Only large pools need scratch space beyond the stack buffer. Clear
// references before reuse so a deleted credential can be collected.
var scratch sync.Pool

func putScratch(s *[]option) { clear(*s); scratch.Put(s) }

// v8.1.40 conductor_selection.go:97,1224,2667,3236. An empty string
// *present* for a non-empty route proves a bare built-in selector. Absence
// is not evidence. An advisor invitation comes after native affinity checks.
func guard(r *api.SchedulerPickRequest, advisor bool) (fallback, affinity string) {
	m := r.Options.Metadata
	if _, ok := m["pinned_auth_id"]; ok {
		return "pinned", "unknown"
	}
	if advisor {
		if len(m) != 0 || r.Model != "" || r.Provider != "" || len(r.Providers) > 0 || len(r.Options.Headers) > 0 {
			return "unsafe_context", "unknown"
		}
		return "", "on"
	}
	if strings.TrimSpace(r.Model) == "" {
		return "unsafe_context", "unknown"
	}
	a, ok := m["session_affinity_model"].(string)
	if !ok {
		return "unsafe_context", "unknown"
	}
	if a != "" {
		return "session_affinity", "on"
	}
	if _, ok := m["execution_session_id"]; ok || http.Header(r.Options.Headers).Get("Upgrade") != "" {
		return "websocket", "off"
	}
	if _, ok := m["parent_session_id"]; ok {
		return "child_session", "off"
	}
	if r.Provider != "" && r.Provider != "codex" || len(r.Providers) > 1 || len(r.Providers) == 1 && r.Providers[0] != "codex" {
		return "mixed_provider", "off"
	}
	return "", "off"
}

func (p *picker) selectAccount(req *api.SchedulerPickRequest, pool *roster, c Config, now time.Time, reserve bool, e *Event) *account {
	n := len(req.Candidates)
	if n == 0 {
		e.Reason = "no_candidates"
		return nil
	}
	if pool == nil || now.Unix()-pool.synced > 90 {
		e.Reason = "roster_unavailable"
		return nil
	}
	// Only the highest live tier is retained. A hole in that tier vetoes
	// takeover; incomplete data in a strictly lower tier cannot affect it.
	var small [32]option
	choices := small[:0]
	if n > len(small) {
		buf, _ := scratch.Get().(*[]option)
		if buf == nil || cap(*buf) < n {
			v := make([]option, n)
			buf = &v
		}
		choices = (*buf)[:0]
		if cap(*buf) <= 4096 {
			defer putScratch(buf)
		}
	}
	tier, found, unknown, protected := 0, false, false, false
	ms := now.UnixMilli()
	for i := range req.Candidates {
		x := &req.Candidates[i]
		if x.Provider != "codex" || x.ID == "" || strings.TrimSpace(x.ID) != x.ID {
			e.Reason = "mixed_provider"
			return nil
		}
		if x.Status == "disabled" || x.Status == "cooldown" || x.Status == "unavailable" || x.Status == "suspended" || x.Status == "pending" || x.Status == "refreshing" {
			continue
		}
		if found && x.Priority < tier {
			continue
		}
		a := pool.byID[x.ID]
		var v assessment
		if a != nil && !a.Disabled && !a.Cooldown {
			v = assess(a.snap.Load(), c, now.Unix())
		}
		if v.exhausted {
			continue
		}
		if !found || x.Priority > tier {
			tier = x.Priority
			found = true
			unknown = false
			choices = choices[:0]
		}
		if v.score <= 0 {
			unknown = true
			continue
		}
		end := a.load.finish.Load()
		effective := v.score
		if v.low {
			effective *= 0.5
		}
		if reserve {
			effective /= 1 + float64(max(0, end-ms))/1000
		}
		choices = append(choices, option{a, v.score, effective, end, v.low})
	}
	if !found {
		e.Reason = "all_exhausted"
		return nil
	}
	e.Priority = &tier
	if unknown || len(choices) == 0 {
		e.Reason = "incomplete_quota"
		return nil
	}
	// Competing requests retry a lost reservation against fresh estimates.
	for attempt := 0; attempt < 8; attempt++ {
		best, raw := 0.0, 0.0
		for i := range choices {
			o := &choices[i]
			if attempt > 0 {
				o.finish = o.a.load.finish.Load()
				o.effective = o.score / (1 + float64(max(0, o.finish-ms))/1000)
				if o.low {
					o.effective *= 0.5
				}
			}
			best = max(best, o.effective)
			raw = max(raw, o.score)
			protected = protected || o.low
		}
		floor := best * (1 - c.TiePercent/100)
		var chosen *option
		var last uint64
		tied := 0
		for i := range choices {
			o := &choices[i]
			if o.effective < floor {
				continue
			}
			tied++
			t := o.a.load.turn.Load()
			if chosen == nil || t < last || t == last && o.a.Key < chosen.a.Key {
				chosen = o
				last = t
			}
		}
		if chosen == nil {
			break
		}
		if reserve {
			end := min(ms+60000, max(ms, chosen.finish)+100)
			if !chosen.a.load.finish.CompareAndSwap(chosen.finish, end) {
				continue
			}
		}
		chosen.a.load.turn.Store(p.turn.Add(1))
		e.Recommended = chosen.a.Name
		e.Score = chosen.score
		e.Effective = chosen.effective
		switch {
		case tied > 1:
			e.Reason = "tie_rotation"
		case protected:
			e.Reason = "short_protection"
		case chosen.score < raw:
			e.Reason = "burst_balance"
		default:
			e.Reason = "highest_pace"
		}
		return chosen.a
	}
	e.Reason = "contention"
	return nil
}
