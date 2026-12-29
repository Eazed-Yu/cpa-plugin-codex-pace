package main

import (
	"context"
	"crypto/rand"
	"errors"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	api "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginapi"
)

type upstream interface {
	Enabled() bool
	Roster(context.Context) ([]Credential, error)
	Fetch(context.Context, Credential) (Quota, string)
	Strategy(context.Context) string
}

type engine struct {
	ctx             context.Context
	cancel          context.CancelFunc
	done            chan struct{}
	role            string
	gateway         upstream
	db              *store
	config          atomic.Pointer[Config]
	pool            atomic.Pointer[roster]
	affinity        atomic.Value
	strategy        atomic.Value
	decisions       picker
	sample, dropped atomic.Uint64
	queue           chan message
	commands        chan command
}
type message struct {
	event *Event
	use   *observation
}
type observation struct {
	id, index, key, selection string
	at                        int64
	quota                     Quota
	failure                   string
}
type command struct {
	config *Config
	keys   []string
	clear  bool
	reply  chan error
}
type result struct {
	a       *account
	at      int64
	quota   Quota
	failure string
}
type inventory struct {
	files    []Credential
	strategy string
	err      error
}

func start(g upstream, role, dir string) *engine {
	ctx, cancel := context.WithCancel(context.Background())
	db, c, err := openStore(dir)
	if err != nil {
		c = defaults()
	}
	e := &engine{ctx: ctx, cancel: cancel, done: make(chan struct{}), gateway: g, role: role, db: db, queue: make(chan message, 4096), commands: make(chan command, 8)}
	e.affinity.Store("unknown")
	e.strategy.Store("unknown")
	e.config.Store(&c)
	e.pool.Store(&roster{byID: map[string]*account{}})
	go e.run()
	return e
}
func dataDir() string {
	if dir := os.Getenv("PACE_DATA_DIR"); dir != "" {
		return dir
	}
	return "data/cpa-codex-pace"
}
func (e *engine) stop() {
	if e != nil {
		e.cancel()
		<-e.done
	}
}
func (e *engine) submit(cmd command) error {
	if e.db == nil {
		return errors.New("storage unavailable")
	}
	// The caller owns the draft and may reuse it immediately after submission.
	if cmd.config != nil {
		published := *cmd.config
		cmd.config = &published
	}
	cmd.reply = make(chan error, 1)
	t := time.NewTimer(4 * time.Second)
	defer t.Stop()
	select {
	case e.commands <- cmd:
	case <-e.ctx.Done():
		return context.Canceled
	case <-t.C:
		return context.DeadlineExceeded
	}
	select {
	case err := <-cmd.reply:
		return err
	case <-e.ctx.Done():
		return context.Canceled
	case <-t.C:
		return context.DeadlineExceeded
	}
}
func (e *engine) enqueue(m message) {
	select {
	case e.queue <- m:
	default:
		e.dropped.Add(1)
	}
}
func (e *engine) sampled(c Config) bool {
	return c.SamplePercent == 100 || c.SamplePercent > 0 && (e.sample.Add(1)*37)%100 < uint64(c.SamplePercent)
}
func safeModel(s string) string {
	if len(s) > 128 || strings.Contains(s, "sk-") {
		return "—"
	}
	for _, r := range s {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || strings.ContainsRune("-_/.:()+", r)) {
			return "—"
		}
	}
	return s
}
func (e *engine) pick(r *api.SchedulerPickRequest) (resp api.SchedulerPickResponse) {
	defer func() {
		if recover() != nil {
			resp = api.SchedulerPickResponse{}
			e.dropped.Add(1)
		}
	}()
	if e.ctx.Err() != nil || e.db == nil || len(r.Candidates) == 0 {
		return
	}
	if r.Candidates[0].Provider != "codex" {
		return
	}
	now := time.Now()
	c := *e.config.Load()
	skip, aff := guard(r, e.role == "advisor")
	if aff != "unknown" && e.affinity.Load() != aff {
		e.affinity.Store(aff)
	}
	if c.Mode == "native" {
		return
	}
	if skip == "" && len(r.Candidates) == 1 {
		skip = "single_candidate"
	}
	if !e.db.ok() {
		skip = "storage_unavailable"
	}
	ev := Event{At: now.Unix(), Model: safeModel(r.Model), Count: len(r.Candidates), Mode: c.Mode, Fallback: skip, Affinity: skip == "session_affinity"}
	take := c.Mode == "pace" && skip == ""
	a := e.decisions.selectAccount(r, e.pool.Load(), c, now, take, &ev)
	if a != nil && take && e.ctx.Err() == nil {
		resp = api.SchedulerPickResponse{Handled: true, AuthID: a.ID}
		ev.selection, _ = r.Options.Metadata[api.SelectionIDMetadataKey].(string)
	} else if ev.Fallback == "" {
		if a == nil {
			ev.Fallback = ev.Reason
		} else {
			ev.Fallback = "observe"
		}
	}
	if e.sampled(c) {
		ev.Micros = time.Since(now).Microseconds()
		e.enqueue(message{event: &ev})
	}
	return
}
func (e *engine) usage(u *api.UsageRecord) {
	if u.Provider != "codex" || u.AuthID == "" || e.ctx.Err() != nil || e.db == nil {
		return
	}
	a := e.pool.Load().byID[u.AuthID]
	if a == nil || u.AuthIndex != "" && a.Index != u.AuthIndex {
		return
	}
	at := time.Now().Unix()
	// Prefer the response timestamp where available; queue lag must not extend TTL.
	if !u.RequestedAt.IsZero() {
		end := u.RequestedAt.Add(u.Latency).Unix()
		if end > 0 && end < at {
			at = end
		}
	}
	q := parseHeaders(u.ResponseHeaders, at)
	fail := ""
	if u.Failed {
		var block Quota
		fail, block = classifyFailure(u.Failure.StatusCode, u.Failure.Body, at)
		q, _ = mergeQuota(q, block, at)
	}
	e.enqueue(message{use: &observation{id: a.ID, index: a.Index, key: a.Key, selection: u.SelectionID, at: at, quota: q, failure: fail}})
}

// Only this coordinator mutates the job sets and journal. Fetch workers return
// identity-tagged results; reloads and file replacements cannot retarget them.
type coordinator struct {
	*engine
	j            *journal
	wg           sync.WaitGroup
	results      chan result
	lists        chan inventory
	busy         map[string]bool
	manual       map[string]bool
	listing      bool
	first        bool
	lastList     int64
	listFailures int
	epoch        string
}

func (e *engine) run() {
	w := &coordinator{engine: e, epoch: rand.Text(), j: newJournal(), results: make(chan result, 16), lists: make(chan inventory, 1), busy: map[string]bool{}, manual: map[string]bool{}, first: true}
	defer close(e.done)
	defer e.db.close()
	if g, ok := e.gateway.(*Gateway); ok {
		defer g.httpClient.CloseIdleConnections()
	}
	defer func() {
		if recover() != nil {
			e.dropped.Add(1)
		}
		e.cancel()
		w.wg.Wait()
	}()
	ticker := time.NewTicker(250 * time.Millisecond)
	defer ticker.Stop()
	if e.db == nil { // A broken or already-owned database must not start another refresher.
		<-e.ctx.Done()
		return
	}
	w.list(time.Now().Unix())
	var lastTick, lastClean int64
	for {
		select {
		case <-e.ctx.Done():
			for n := len(e.queue); n > 0; n-- {
				w.handle(<-e.queue)
			}
			w.persist(false)
			return
		case cmd := <-e.commands:
			cmd.reply <- w.apply(cmd)
		case m := <-e.queue:
			w.handle(m)
			if len(w.j.events) >= 512 {
				w.persist(false)
			}
		case l := <-w.lists:
			w.listing = false
			if l.err == nil {
				w.listFailures = 0
				w.publish(l.files, time.Now().Unix())
				w.first = false
				w.launch()
			} else {
				w.listFailures++
			}
			if l.strategy == "" {
				l.strategy = "unknown"
			}
			e.strategy.Store(l.strategy)
		case r := <-w.results:
			w.finish(r)
			w.launch()
		case t := <-ticker.C:
			now := t.Unix()
			clean := now-lastClean >= 3600
			if clean {
				lastClean = now
			}
			w.persist(clean)
			if now != lastTick {
				lastTick = now
				interval := int64(15)
				if w.listFailures > 0 {
					interval = min(300, int64(2)<<min(8, w.listFailures-1))
				} else if len(e.pool.Load().byID) == 0 {
					interval = 3
				}
				if now-w.lastList >= interval {
					w.list(now)
				}
				w.launch()
			}
		}
	}
}
func (w *coordinator) persist(clean bool) error {
	if w.db == nil {
		w.j = newJournal()
		return errors.New("storage unavailable")
	}
	err := w.j.flush(w.db, *w.config.Load(), time.Now().Unix(), clean)
	if err != nil {
		w.dropped.Add(uint64(len(w.j.events)))
		w.j = newJournal()
	}
	return err
}
func (w *coordinator) list(now int64) {
	if w.listing {
		return
	}
	w.listing = true
	w.lastList = now
	w.wg.Go(func() {
		l := inventory{err: errors.New("roster failed")}
		defer func() {
			if recover() != nil {
				l.err = errors.New("roster failed")
			}
			w.lists <- l
		}()
		ctx, cancel := context.WithTimeout(w.ctx, 10*time.Second)
		defer cancel()
		l.files, l.err = w.gateway.Roster(ctx)
		if l.err == nil && w.gateway.Enabled() {
			l.strategy = w.gateway.Strategy(ctx)
		}
	})
}
func (w *coordinator) publish(files []Credential, now int64) {
	prev := w.pool.Load()
	next := &roster{byID: make(map[string]*account, len(files)), synced: now}
	c := *w.config.Load()
	// Duplicate credentials may share an upstream identity. Keep their job
	// and management keys distinct without changing the host candidate IDs.
	multiplicity := make(map[string]int, len(files))
	for _, f := range files {
		multiplicity[f.Key]++
	}
	for _, f := range files {
		if multiplicity[f.Key] > 1 {
			f.Key = gatewayIdentityKey("duplicate", "codex", f.Key, f.ID)
		}
		if f.ID == "" || f.Key == "" {
			continue
		}
		if !f.Persistent {
			f.Key = gatewayIdentityKey("boot", "codex", f.Key, w.epoch)
		}
		if len(f.Key) >= 8 {
			f.Name += " · " + f.Key[:8]
		}
		a := prev.byID[f.ID]
		if a == nil || a.Key != f.Key || a.Index != f.Index || a.Disabled != f.Disabled || a.Cooldown != f.Cooldown || a.Priority != f.Priority || a.Plan != f.Plan || a.AccountID != f.AccountID {
			old := a
			a = &account{Credential: f}
			s := Snapshot{}
			if old != nil && old.Key == f.Key {
				s = *old.snap.Load()
			} else if f.Persistent {
				s = w.db.load(f.Key)
				if s.Updated > now || s.Next > now+604800 {
					s = Snapshot{}
				}
			}
			if s.Next == 0 {
				s.Next = now + int64(c.RefreshMinutes)*60
			}
			if w.first && c.StartupRefresh && s.Failures == 0 {
				s.Next = now
			}
			w.j.mark(a, &s, false)
		}
		if f.Observed.Updated > 0 && f.Observed.Updated <= now {
			s := *a.snap.Load()
			if q, ok := mergeQuota(s.Quota, f.Observed, now); ok {
				s.Quota = q
				if q.Updated >= s.FailedAt {
					s.Failure = ""
					s.Failures = 0
					s.FailedAt = 0
				}
				if s.Failures == 0 && !(w.first && c.StartupRefresh) {
					s.Next = schedule(s, c, now)
				}
				w.j.mark(a, &s, true)
			}
		}
		next.byID[f.ID] = a
	}
	for _, a := range prev.byID {
		if cur := next.byID[a.ID]; cur == nil || a.Key != cur.Key {
			delete(w.manual, a.Key)
		}
	}
	w.pool.Store(next)
}
func schedule(s Snapshot, c Config, now int64) int64 {
	interval := c.IdleMinutes
	if s.Active > now-int64(c.ActiveMinutes)*60 {
		interval = c.RefreshMinutes
	}
	next := now + int64(interval)*60
	if s.Updated > 0 {
		next = min(next, s.Updated+int64(c.TTLMinutes)*60)
	}
	if s.Exhausted && s.BlockedUntil == 0 {
		next = min(next, now+60)
	}
	for _, win := range []*Window{s.Short, s.Long} {
		if win != nil && win.Reset > win.At {
			next = min(next, win.Reset+int64(c.ResetDelaySeconds))
			next = min(next, win.At+int64(c.TTLMinutes)*60)
		}
	}
	if s.BlockedUntil > s.Updated {
		next = min(next, s.BlockedUntil+int64(c.ResetDelaySeconds))
	}
	return next
}
func (w *coordinator) handle(m message) {
	if m.event != nil {
		w.j.events = append(w.j.events, *m.event)
		return
	}
	u := m.use
	a := w.pool.Load().byID[u.id]
	if a == nil || a.Key != u.key || a.Index != u.index {
		return
	}
	c := *w.config.Load()
	now := time.Now().Unix()
	s := *a.snap.Load()
	if w.sampled(c) {
		w.j.counts[a.Name]++
	}
	if u.selection != "" {
		w.j.actual[u.selection] = a.Name
	}
	changed := false
	if q, ok := mergeQuota(s.Quota, u.quota, now); ok {
		s.Quota = q
		changed = true
		if s.FailedAt <= u.at {
			s.Failures = 0
			s.Failure = ""
			s.FailedAt = 0
		}
	}
	if u.failure != "" && u.at >= s.FailedAt && u.at >= s.Updated {
		s.Failure = u.failure
		s.FailedAt = u.at
	}
	if !changed && u.failure == "" && s.Active >= u.at-15 {
		return
	}
	s.Active = max(s.Active, u.at)
	if s.Failures == 0 {
		next := schedule(s, c, now)
		if changed {
			s.Next = next
		} else {
			s.Next = min(s.Next, next)
		}
	}
	w.j.mark(a, &s, changed)
}
func (w *coordinator) launch() {
	if !w.gateway.Enabled() || w.ctx.Err() != nil || w.db == nil {
		return
	}
	c := *w.config.Load()
	pool := w.pool.Load()
	now := time.Now().Unix()
	if now-pool.synced > 90 {
		return
	}
	for _, manual := range []bool{true, false} {
		if manual && len(w.manual) == 0 {
			continue
		}
		for _, a := range pool.byID {
			if len(w.busy) >= c.Concurrency {
				return
			}
			if a.Disabled || a.Cooldown || w.busy[a.Key] || w.manual[a.Key] != manual || !manual && a.snap.Load().Next > now {
				continue
			}
			delete(w.manual, a.Key)
			w.busy[a.Key] = true
			w.wg.Go(func() {
				r := result{a: a, at: now}
				defer func() {
					if recover() != nil {
						r.failure = "network"
					}
					select {
					case w.results <- r:
					case <-w.ctx.Done():
					}
				}()
				ctx, cancel := context.WithTimeout(w.ctx, 20*time.Second)
				defer cancel()
				r.quota, r.failure = w.gateway.Fetch(ctx, a.Credential)
			})
		}
	}
}
func (w *coordinator) finish(r result) {
	delete(w.busy, r.a.Key)
	a := w.pool.Load().byID[r.a.ID]
	if a == nil || a.Key != r.a.Key || a.Index != r.a.Index {
		return
	}
	s := *a.snap.Load()
	now := time.Now().Unix()
	c := *w.config.Load()
	if s.Updated > r.at && s.Updated <= now {
		return
	}
	if s.Updated > now {
		s.Quota = Quota{}
	}
	// An expired short window absent from a new, authoritative long-only
	// usage response must not keep a weekly-only plan permanently stale.
	if r.failure == "" && r.quota.Long != nil && r.quota.Short == nil && s.Short != nil && s.Short.Reset <= r.quota.Updated && r.quota.Updated >= s.Updated {
		s.Short = nil
	}
	q, ok := mergeQuota(s.Quota, r.quota, now)
	if ok {
		s.Quota = q
	}
	if r.failure == "" && (!ok && r.quota.Updated < s.Updated || r.quota.Updated == 0 || s.Long != nil && s.Long.Reset <= now || s.Short != nil && s.Short.Reset <= now) {
		r.failure = "invalid_quota"
	}
	if r.failure != "" {
		s.Failure = r.failure
		s.Failures++
		s.FailedAt = now
		s.Next = now + min(3600, int64(60)<<min(6, s.Failures-1))
	} else {
		s.Failure = ""
		s.Failures = 0
		s.FailedAt = 0
		s.Next = max(now+1, schedule(s, c, now))
	}
	w.j.mark(a, &s, ok)
}
func (w *coordinator) apply(cmd command) error {
	if w.db == nil {
		return errors.New("storage unavailable")
	}
	if c := cmd.config; c != nil {
		if !c.valid() {
			return errors.New("invalid settings")
		}
		if err := w.db.settings(*c); err != nil {
			return errors.New("storage unavailable")
		}
		old := w.config.Swap(c)
		now := time.Now().Unix()
		if old.RefreshMinutes != c.RefreshMinutes || old.IdleMinutes != c.IdleMinutes || old.TTLMinutes != c.TTLMinutes || old.ActiveMinutes != c.ActiveMinutes || old.ResetDelaySeconds != c.ResetDelaySeconds {
			for _, a := range w.pool.Load().byID {
				s := *a.snap.Load()
				if s.Failures == 0 {
					s.Next = schedule(s, *c, now)
					w.j.mark(a, &s, false)
				}
			}
		}
		return w.persist(true)
	}
	if cmd.clear {
		// Commands have a separate control channel. Include already enqueued decisions.
		for n := len(w.queue); n > 0; n-- {
			w.handle(<-w.queue)
		}
		if w.persist(false) != nil {
			return errors.New("storage unavailable")
		}
		clear(w.j.links)
		return w.db.clear()
	}
	if !w.gateway.Enabled() {
		return errors.New("management key required")
	}
	selected := map[string]bool{}
	for _, k := range cmd.keys {
		selected[k] = true
	}
	for _, a := range w.pool.Load().byID {
		if !a.Disabled && !a.Cooldown && !w.busy[a.Key] && (len(selected) == 0 || selected[a.Key]) {
			w.manual[a.Key] = true
		}
	}
	w.launch()
	return nil
}
