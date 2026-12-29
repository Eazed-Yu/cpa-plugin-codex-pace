package main

import (
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"sync/atomic"
	"syscall"
	"time"

	_ "github.com/mattn/go-sqlite3"
)

//go:embed migrations/001.sql
var schema string

type store struct {
	db   *sql.DB
	lock *os.File
	bad  atomic.Bool
}

func openStore(dir string) (*store, Config, error) {
	c := defaults()
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, c, err
	}
	path, err := filepath.Abs(filepath.Join(dir, "pace.db"))
	if err != nil {
		return nil, c, err
	}
	f, err := os.OpenFile(path+".lock", os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, c, err
	}
	if err = syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		f.Close()
		return nil, c, err
	}
	s := &store{lock: f}
	success := false
	defer func() {
		if !success {
			s.close()
		}
	}()
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, c, err
	}
	file.Close()
	u := url.URL{Scheme: "file", Path: path}
	s.db, err = sql.Open("sqlite3", u.String()+"?_busy_timeout=1000&_journal_mode=WAL&_foreign_keys=on&_synchronous=NORMAL")
	if err != nil {
		return nil, c, err
	}
	s.db.SetMaxOpenConns(1)
	var v int
	if err = s.db.QueryRow("PRAGMA user_version").Scan(&v); err != nil {
		return nil, c, err
	}
	if v == 0 {
		tx, e := s.db.Begin()
		if e != nil {
			return nil, c, e
		}
		defer tx.Rollback()
		if _, e = tx.Exec(schema); e != nil {
			return nil, c, e
		}
		if e = tx.Commit(); e != nil {
			return nil, c, e
		}
	} else if v != 1 {
		return nil, c, errors.New("unsupported database version")
	}
	var raw []byte
	if err = s.db.QueryRow("SELECT body FROM settings WHERE id=1").Scan(&raw); err == nil {
		if json.Unmarshal(raw, &c) != nil || !c.valid() {
			return nil, defaults(), errors.New("invalid settings")
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, c, err
	}
	success = true
	return s, c, nil
}
func (s *store) close() {
	if s != nil {
		if s.db != nil {
			s.db.Close()
		}
		s.lock.Close()
	}
}
func (s *store) ok() bool { return s != nil && !s.bad.Load() }
func (s *store) settings(c Config) error {
	body, _ := json.Marshal(c)
	_, err := s.db.Exec(`INSERT INTO settings VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body`, string(body))
	s.bad.Store(err != nil)
	return err
}
func (s *store) load(key string) Snapshot {
	var q Snapshot
	var body []byte
	if s == nil {
		return q
	}
	err := s.db.QueryRow(`SELECT body,next,failures,failure,failed_at,active FROM snapshots JOIN refresh_jobs USING(key) WHERE key=?`, key).Scan(&body, &q.Next, &q.Failures, &q.Failure, &q.FailedAt, &q.Active)
	if err == sql.ErrNoRows {
		return Snapshot{}
	}
	if err != nil || json.Unmarshal(body, &q.Quota) != nil {
		s.bad.Store(true)
		return Snapshot{}
	}
	return q
}
func pointValue(w *Window, at int64) any {
	if w != nil && w.At == at {
		return w.Remaining
	}
	return nil
}

type pendingWrite struct {
	snap       *Snapshot
	history    bool
	persistent bool
}
type journal struct {
	dirty  map[string]pendingWrite
	events []Event
	actual map[string]string
	counts map[string]int
	links  map[string]int64
}

func newJournal() *journal {
	return &journal{dirty: map[string]pendingWrite{}, actual: map[string]string{}, counts: map[string]int{}, links: map[string]int64{}}
}
func (j *journal) mark(a *account, s *Snapshot, history bool) {
	a.snap.Store(s)
	if a.Persistent || history {
		j.dirty[a.Key] = pendingWrite{s, history || j.dirty[a.Key].history, a.Persistent}
	}
}

// Usage can follow a decision in this batch or a later one. Only a host
// SelectionID can associate the two; never infer links from model or time.
func (j *journal) flush(s *store, c Config, now int64, clean bool) (err error) {
	if s == nil {
		return nil
	}
	if !clean && len(j.dirty)+len(j.events)+len(j.counts)+len(j.actual) == 0 {
		return nil
	}
	defer func() { s.bad.Store(err != nil) }()
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	run := func(q string, args ...any) {
		if err == nil {
			_, err = tx.Exec(q, args...)
		}
	}
	for k, p := range j.dirty {
		v := p.snap
		if p.persistent {
			body, e := json.Marshal(v.Quota)
			if e != nil {
				return e
			}
			run(`INSERT INTO snapshots VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET body=excluded.body,touched=excluded.touched`, k, string(body), now)
			run(`INSERT OR REPLACE INTO refresh_jobs VALUES(?,?,?,?,?,?)`, k, v.Next, v.Failures, v.Failure, v.FailedAt, v.Active)
		}
		if p.history && v.Updated > 0 {
			run(`INSERT INTO history VALUES(?,?,?,?) ON CONFLICT(key,at) DO UPDATE SET short=coalesce(excluded.short,short),long=coalesce(excluded.long,long)`, k, v.Updated, pointValue(v.Short, v.Updated), pointValue(v.Long, v.Updated))
		}
	}
	if err != nil {
		return err
	}
	links := map[string]int64{}
	if len(j.events) > 0 {
		stmt, e := tx.Prepare(`INSERT INTO events(at,body) VALUES(?,?)`)
		if e != nil {
			return e
		}
		defer stmt.Close()
		for _, v := range j.events {
			body, e := json.Marshal(v)
			if e != nil {
				return e
			}
			r, e := stmt.Exec(v.At, string(body))
			if e != nil {
				return e
			}
			if v.selection != "" {
				links[v.selection], _ = r.LastInsertId()
			}
		}
		run(`DELETE FROM events WHERE id <= (SELECT id FROM events ORDER BY id DESC LIMIT 1 OFFSET ?)`, c.MaxRecords)
	}
	for key, name := range j.actual {
		id := links[key]
		if id == 0 {
			id = j.links[key]
		}
		if id != 0 {
			run(`UPDATE events SET actual=? WHERE id=?`, name, id)
		}
	}
	for name, n := range j.counts {
		run(`INSERT INTO distribution VALUES(?,?,?) ON CONFLICT(day,name) DO UPDATE SET n=n+excluded.n`, now/86400, name, n)
	}
	if clean {
		cutoff := now - int64(c.RetentionDays)*86400
		run(`DELETE FROM history WHERE at<?`, cutoff)
		run(`DELETE FROM events WHERE at<?`, cutoff)
		run(`DELETE FROM distribution WHERE day<?`, cutoff/86400)
		run(`DELETE FROM snapshots WHERE touched<?`, cutoff)
		run(`DELETE FROM events WHERE id <= (SELECT id FROM events ORDER BY id DESC LIMIT 1 OFFSET ?)`, c.MaxRecords)
	}
	if err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	if len(j.links) > 8192 {
		clear(j.links)
	}
	for k, id := range links {
		j.links[k] = id
	}
	for k := range j.actual {
		delete(j.links, k)
	}
	clear(j.dirty)
	clear(j.actual)
	clear(j.counts)
	clear(j.events)
	j.events = j.events[:0]
	return nil
}
func (s *store) clear() error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.Exec(`DELETE FROM events; DELETE FROM history; DELETE FROM distribution;`); err != nil {
		return err
	}
	return tx.Commit()
}

type point struct {
	At    int64    `json:"at"`
	Short *float64 `json:"short"`
	Long  *float64 `json:"long"`
}
type trendPoint struct {
	At        int64   `json:"at"`
	Remaining float64 `json:"remaining"`
}
type segment struct {
	Name  string `json:"name"`
	Count int    `json:"count"`
}

func queryList[T any](s *store, q string, scan func(*sql.Rows, *T) error, args ...any) []T {
	out := []T{}
	if s == nil {
		return out
	}
	rows, err := s.db.Query(q, args...)
	if err != nil {
		s.bad.Store(true)
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var x T
		if err = scan(rows, &x); err != nil {
			s.bad.Store(true)
			break
		}
		out = append(out, x)
	}
	if rows.Err() != nil {
		s.bad.Store(true)
	}
	return out
}
func (s *store) points(key string) []point {
	return queryList(s, `SELECT at,short,long FROM (SELECT at,short,long FROM history WHERE key=? ORDER BY at DESC LIMIT 2000) ORDER BY at`, func(r *sql.Rows, p *point) error { return r.Scan(&p.At, &p.Short, &p.Long) }, key)
}
func (s *store) report() ([]Event, []trendPoint, []segment) {
	events := queryList(s, `SELECT body,actual FROM events ORDER BY id DESC LIMIT 500`, func(r *sql.Rows, e *Event) error {
		var b []byte
		var n string
		if err := r.Scan(&b, &n); err != nil {
			return err
		}
		if err := json.Unmarshal(b, e); err != nil {
			return err
		}
		e.Actual = n
		return nil
	})
	// Average accounts, not volume: an active account cannot dominate the chart.
	trend := queryList(s, `SELECT hour*3600,avg(mean) FROM (SELECT at/3600 AS hour,key,avg(long) AS mean FROM history WHERE long IS NOT NULL AND at>=? GROUP BY hour,key) GROUP BY hour ORDER BY hour`, func(r *sql.Rows, p *trendPoint) error { return r.Scan(&p.At, &p.Remaining) }, time.Now().Add(-7*24*time.Hour).Unix())
	dist := queryList(s, `SELECT name,sum(n) FROM distribution GROUP BY name ORDER BY sum(n) DESC`, func(r *sql.Rows, p *segment) error { return r.Scan(&p.Name, &p.Count) })
	return events, trend, dist
}
