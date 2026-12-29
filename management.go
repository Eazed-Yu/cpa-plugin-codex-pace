package main

import (
	"bytes"
	"embed"
	"encoding/json"
	"io"
	"net/http"
	"sort"
	"strings"
	"time"

	api "github.com/router-for-me/CLIProxyAPI/v8/sdk/pluginapi"
)

const pluginID = "cpa-codex-pace"
const prefix = "/plugins/" + pluginID
const publicPath = "/v0/resource" + prefix + "/index.html"
const managementPath = "/v0/management" + prefix

//go:embed web/dist/index.html
var page []byte

// Bundle the notices with the installed library, even when the Store extracts
// only the .so. This public resource contains no runtime state.
//
//go:embed LICENSE third_party/licenses/*.txt
var notices embed.FS

func licenseText() []byte {
	var b strings.Builder
	files, _ := notices.ReadDir("third_party/licenses")
	own, _ := notices.ReadFile("LICENSE")
	b.Write(own)
	for _, f := range files {
		data, _ := notices.ReadFile("third_party/licenses/" + f.Name())
		b.WriteString("\n\n" + f.Name() + "\n")
		b.Write(data)
	}
	return []byte(b.String())
}

type routes struct {
	Routes    []api.ManagementRoute `json:"routes"`
	Resources []api.ResourceRoute   `json:"resources"`
}

func registerRoutes() routes {
	return routes{Routes: []api.ManagementRoute{
		{Method: "GET", Path: prefix + "/state"}, {Method: "GET", Path: prefix + "/history"},
		{Method: "PUT", Path: prefix + "/settings"}, {Method: "POST", Path: prefix + "/refresh"}, {Method: "POST", Path: prefix + "/clear"},
	}, Resources: []api.ResourceRoute{{Path: "/index.html", Menu: "Codex 额度调度", Description: "Codex Pace"}, {Path: "/licenses.txt"}}}
}

type row struct {
	Key      string `json:"key"`
	Name     string `json:"name"`
	Priority int    `json:"priority"`
	Snapshot
	Score      float64 `json:"score"`
	Rank       int     `json:"rank"`
	Status     string  `json:"status"`
	Reason     string  `json:"reason"`
	Confidence string  `json:"confidence"`
	Selected   int     `json:"selected"`
	weight     float64
}

func (e *engine) state() map[string]any {
	c := *e.config.Load()
	pool := e.pool.Load()
	now := time.Now().Unix()
	events, trend, dist := e.db.report()
	counts := map[string]int{}
	for _, p := range dist {
		counts[p.Name] = p.Count
	}
	rows := make([]row, 0, len(pool.byID))
	for _, a := range pool.byID {
		s := *a.snap.Load()
		v := assess(&s, c, now)
		r := row{Key: a.Key, Name: a.Name, Priority: a.Priority, Snapshot: s, Score: v.score, weight: v.score, Status: v.status, Reason: v.status, Confidence: "unknown", Selected: counts[a.Name]}
		if r.Plan == "" {
			r.Plan = a.Plan
		}
		switch v.status {
		case "fresh":
			r.Confidence = "high"
		case "aging":
			r.Confidence = "medium"
		case "stale":
			r.Confidence = "low"
		}
		if v.score > 0 {
			r.Reason = "highest_pace"
			if v.low {
				r.Reason = "short_protection"
				r.weight *= 0.5
			}
		}
		switch {
		case a.Disabled:
			r.Status = "disabled"
			r.Reason = "disabled"
			r.weight = 0
		case a.Cooldown:
			r.Status = "cooldown"
			r.Reason = "cooldown"
			r.weight = 0
		case s.Failures > 0 && !v.exhausted:
			r.Status = "refresh_failed"
			r.Reason = "refresh_failed"
		}
		if !e.gateway.Enabled() {
			r.Next = 0
		}
		rows = append(rows, r)
	}
	sort.Slice(rows, func(i, j int) bool {
		a, b := rows[i], rows[j]
		if (a.weight > 0) != (b.weight > 0) {
			return a.weight > 0
		}
		if a.Priority != b.Priority {
			return a.Priority > b.Priority
		}
		if a.weight != b.weight {
			return a.weight > b.weight
		}
		return a.Key < b.Key
	})
	for i := range rows {
		if rows[i].weight > 0 {
			rows[i].Rank = i + 1
			if i > 0 && rows[i].Priority < rows[0].Priority {
				rows[i].Reason = "lower_priority"
			} else if i > 0 && rows[i].Reason == "highest_pace" {
				rows[i].Reason = "lower_pace"
				if rows[i].weight >= rows[0].weight*(1-c.TiePercent/100) {
					rows[i].Reason = "tie_rotation"
				}
			}
		}
	}
	storage := "ok"
	if !e.db.ok() {
		storage = "error"
	}
	return map[string]any{"config": c, "role": e.role, "strategy": e.strategy.Load(), "affinity": e.affinity.Load(), "storage": storage, "refreshEnabled": e.gateway.Enabled(), "dropped": e.dropped.Load(), "accounts": rows, "events": events, "trend": trend, "distribution": dist, "lastSync": pool.synced, "rosterFresh": now-pool.synced <= 90, "version": version}
}
func response(code int, v any) api.ManagementResponse {
	b, err := json.Marshal(v)
	if err != nil {
		code = 500
		b = []byte(`{"error":"encode"}`)
	}
	return api.ManagementResponse{StatusCode: code, Headers: http.Header{"Content-Type": {"application/json; charset=utf-8"}, "Cache-Control": {"no-store"}, "X-Content-Type-Options": {"nosniff"}}, Body: b}
}
func decodeBody(body []byte, v any) bool {
	if len(body) > 256<<10 {
		return false
	}
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	return dec.Decode(v) == nil && dec.Decode(new(any)) == io.EOF
}
func (e *engine) manage(r api.ManagementRequest) api.ManagementResponse {
	if r.Method == "GET" && r.Path == "/v0/resource"+prefix+"/licenses.txt" {
		return api.ManagementResponse{StatusCode: 200, Headers: http.Header{"Content-Type": {"text/plain; charset=utf-8"}, "X-Content-Type-Options": {"nosniff"}}, Body: licenseText()}
	}
	if r.Method == "GET" && r.Path == publicPath {
		return api.ManagementResponse{StatusCode: 200, Headers: http.Header{"Content-Type": {"text/html; charset=utf-8"}, "Cache-Control": {"no-store"}, "Referrer-Policy": {"no-referrer"}, "Content-Security-Policy": {"default-src 'none'; base-uri 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self'"}}, Body: page}
	}
	if e == nil || e.ctx.Err() != nil {
		return response(503, map[string]string{"error": "offline"})
	}
	bad := func() api.ManagementResponse { return response(400, map[string]string{"error": "invalid input"}) }
	var cmd command
	switch r.Method + " " + r.Path {
	case "GET " + managementPath + "/state":
		return response(200, e.state())
	case "GET " + managementPath + "/history":
		key := r.Query.Get("key")
		if key == "" || len(key) > 128 {
			return bad()
		}
		return response(200, map[string]any{"points": e.db.points(key)})
	case "PUT " + managementPath + "/settings":
		var c Config
		if !decodeBody(r.Body, &c) || !c.valid() {
			return bad()
		}
		cmd.config = &c
	case "POST " + managementPath + "/refresh":
		var v struct {
			Keys []string `json:"keys"`
		}
		if !decodeBody(r.Body, &v) || v.Keys == nil {
			return bad()
		}
		cmd.keys = v.Keys
	case "POST " + managementPath + "/clear":
		cmd.clear = true
	default:
		return response(404, map[string]string{"error": "not found"})
	}
	if err := e.submit(cmd); err != nil {
		return response(503, map[string]string{"error": "operation unavailable"})
	}
	return response(200, map[string]bool{"ok": true})
}
