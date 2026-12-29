#!/usr/bin/env python3
"""Real CPA host integration checks for Codex Pace.

Starts the unmodified CLIProxyAPI v8.1.40 server, loads the built c-shared
plugin through CPA's own plugin host, and routes synthetic Codex OAuth auth
files through a loopback TLS proxy that emulates the fixed Codex upstream.
Only temporary accounts, loopback sockets, and fake tokens are used.
"""
from __future__ import annotations

import base64
import concurrent.futures
import copy
import json
import os
import shutil
import signal
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CPA_BIN = Path(os.environ.get("CPA_BIN", str(ROOT / ".cache/CLIProxyAPI/CLIProxyAPI")))
PACE_SO = Path(os.environ.get("PACE_SO", ROOT / "dist/linux_amd64/cpa-codex-pace.so"))
PLUGIN_ID = "cpa-codex-pace"
MODEL = "gpt-5.6-sol"
PLUGIN_BASE = f"/v0/management/plugins/{PLUGIN_ID}"
RESOURCE = f"/v0/resource/plugins/{PLUGIN_ID}/index.html"
MGMT_SECRET = "integration-management-secret"
CLIENT_SECRET = "integration-client-secret"

PASSED: list[str] = []
FAILED: list[tuple[str, str]] = []


def check(name: str, cond: bool, detail: str = "") -> None:
    if cond:
        PASSED.append(name)
        print(f"PASS {name}", flush=True)
    else:
        FAILED.append((name, detail))
        print(f"FAIL {name}: {detail}", flush=True)


def wait_for(predicate, timeout=8.0, interval=0.05, message="condition"):
    end = time.time() + timeout
    last = None
    while time.time() < end:
        try:
            v = predicate()
            if v:
                return v
            last = v
        except Exception as exc:  # polling helper
            last = repr(exc)
        time.sleep(interval)
    raise TimeoutError(f"timed out waiting for {message}; last={last!r}")


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def fake_jwt(label: str, now: int) -> str:
    claims = {
        "exp": now + 7200, "iat": now, "iss": "https://auth.openai.com",
        "sub": f"user-{label}", "email": f"{label}@example.test",
        "https://api.openai.com/auth": {
            "chatgpt_account_id": f"acc-{label}", "chatgpt_plan_type": "plus",
        },
    }
    return f"{b64url(json.dumps({'alg':'RS256','typ':'JWT'}).encode())}.{b64url(json.dumps(claims).encode())}.synthetic-signature"


def http_json(url: str, method="GET", body=None, headers=None, timeout=5.0):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    for key, value in (headers or {}).items():
        req.add_header(key, value)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            try:
                parsed = json.loads(raw)
            except Exception:
                parsed = raw.decode("utf-8", "replace")
            return resp.status, parsed, dict(resp.headers)
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = raw.decode("utf-8", "replace")
        return exc.code, parsed, dict(exc.headers)


# ---------------------------------------------------------------- certificates
def make_certificates(directory: Path) -> ssl.SSLContext:
    directory.mkdir(parents=True, exist_ok=True)
    run = lambda args: subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", str(directory / "ca.key"),
         "-out", str(directory / "ca.pem"), "-days", "2", "-subj", "/CN=Pace Integration CA"])
    run(["openssl", "req", "-newkey", "rsa:2048", "-nodes", "-keyout", str(directory / "server.key"),
         "-out", str(directory / "server.csr"), "-subj", "/CN=chatgpt.com"])
    (directory / "ext.cnf").write_text("subjectAltName=DNS:chatgpt.com,DNS:auth.openai.com,DNS:api.openai.com\n")
    run(["openssl", "x509", "-req", "-in", str(directory / "server.csr"), "-CA", str(directory / "ca.pem"),
         "-CAkey", str(directory / "ca.key"), "-CAcreateserial", "-out", str(directory / "server.pem"),
         "-days", "2", "-extfile", str(directory / "ext.cnf")])
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(str(directory / "server.pem"), str(directory / "server.key"))
    return ctx


# --------------------------------------------------------------- mock upstream
class TLSProxy(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, ctx: ssl.SSLContext):
        super().__init__(("127.0.0.1", 0), ProxyHandler)
        self.ctx = ctx
        self.lock = threading.Lock()
        self.requests: list[dict] = []
        self.tokens: dict[str, str] = {}
        self.mode = "ok"
        self.fail_id = ""
        self.quota_headers = b""

    def record(self, account: str, path: str, headers: dict) -> None:
        with self.lock:
            self.requests.append({"account": account, "path": path, "headers": headers, "at": time.time()})

    def served(self, since: int = 0) -> list[str]:
        with self.lock:
            return [r["account"] for r in self.requests[since:] if r["path"].startswith("/backend-api/codex/responses")]

    def count(self) -> int:
        with self.lock:
            return len(self.requests)


def sse(event: str, data: dict) -> bytes:
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n".encode()


def codex_sse(account: str) -> bytes:
    def response(status="completed", output=None):
        return {"id": f"resp_{account}", "object": "response", "created_at": int(time.time()), "status": status,
                "model": MODEL, "output": output or [],
                "usage": {"input_tokens": 2, "output_tokens": 1, "total_tokens": 3,
                          "input_tokens_details": {"cached_tokens": 0},
                          "output_tokens_details": {"reasoning_tokens": 0}}}
    item = {"id": "msg_1", "type": "message", "role": "assistant", "status": "completed",
            "content": [{"type": "output_text", "text": "ok", "annotations": []}]}
    return b"".join([
        sse("response.created", {"type": "response.created", "response": response("in_progress")}),
        sse("response.output_item.done", {"type": "response.output_item.done", "output_index": 0, "item": item}),
        sse("response.completed", {"type": "response.completed", "response": response(output=[item])}),
    ])


class ProxyHandler(__import__("socketserver").BaseRequestHandler):
    def handle(self):
        self.request.settimeout(12)
        data = b""
        try:
            while b"\r\n\r\n" not in data:
                chunk = self.request.recv(4096)
                if not chunk:
                    return
                data += chunk
            head, rest = data.split(b"\r\n\r\n", 1)
            first = head.split(b"\r\n", 1)[0].decode("latin1")
            method, target, _ = first.split(" ", 2)
            if method != "CONNECT":
                self.request.sendall(b"HTTP/1.1 501 Not Implemented\r\nContent-Length: 0\r\n\r\n")
                return
            self.request.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
            sock = self.server.ctx.wrap_socket(self.request, server_side=True)
            try:
                data = rest
                while b"\r\n\r\n" not in data:
                    chunk = sock.recv(65536)
                    if not chunk:
                        return
                    data += chunk
                raw_head, body = data.split(b"\r\n\r\n", 1)
                lines = raw_head.decode("latin1").split("\r\n")
                m, path, _ = lines[0].split(" ", 2)
                headers = {}
                for line in lines[1:]:
                    if ": " in line:
                        k, v = line.split(": ", 1)
                        headers[k.lower()] = v
                length = int(headers.get("content-length", "0"))
                while len(body) < length:
                    body += sock.recv(65536)
                auth = headers.get("authorization", "")
                token = auth[7:] if auth.lower().startswith("bearer ") else ""
                account = self.server.tokens.get(token, "unknown")
                self.server.record(account, path, headers)
                if m == "POST" and "/codex/responses" in path:
                    if self.server.mode == "rate_limit" or account == self.server.fail_id:
                        payload = json.dumps({"error": {"type": "usage_limit_reached", "message": "synthetic limit reached"}}).encode()
                        out = (b"HTTP/1.1 429 Too Many Requests\r\nContent-Type: application/json\r\nRetry-After: 45\r\n"
                               b"Content-Length: " + str(len(payload)).encode() + b"\r\nConnection: close\r\n\r\n" + payload)
                    elif self.server.mode == "server_error":
                        payload = b'{"error":{"message":"synthetic upstream error","type":"server_error"}}'
                        out = (b"HTTP/1.1 500 Internal Server Error\r\nContent-Type: application/json\r\n"
                               b"Content-Length: " + str(len(payload)).encode() + b"\r\nConnection: close\r\n\r\n" + payload)
                    else:
                        payload = codex_sse(account)
                        out = (b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\n" + self.server.quota_headers +
                               b"Content-Length: " + str(len(payload)).encode() + b"\r\nConnection: close\r\n\r\n" + payload)
                    sock.sendall(out)
                elif m == "GET" and path == "/backend-api/wham/usage" and account != "unknown":
                    payload = json.dumps({"plan_type":"plus","rate_limit":{"primary_window":{
                        "limit_window_seconds":604800,"used_percent":45,"reset_after_seconds":36000}}}).encode()
                    sock.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: "
                                 + str(len(payload)).encode() + b"\r\nConnection: close\r\n\r\n" + payload)
                elif m == "POST" and target.startswith("auth.openai.com") and "/oauth/token" in path:
                    payload = b'{"error":"invalid_grant","error_description":"synthetic refresh is disabled"}'
                    sock.sendall(b"HTTP/1.1 400 Bad Request\r\nContent-Type: application/json\r\nContent-Length: "
                                 + str(len(payload)).encode() + b"\r\nConnection: close\r\n\r\n" + payload)
                else:
                    payload = b'{"detail":"not found"}'
                    sock.sendall(b"HTTP/1.1 404 Not Found\r\nContent-Type: application/json\r\nContent-Length: "
                                 + str(len(payload)).encode() + b"\r\nConnection: close\r\n\r\n" + payload)
            finally:
                try:
                    sock.close()
                except Exception:
                    pass
        except Exception as exc:
            print(f"proxy connection error: {exc!r}", file=sys.stderr, flush=True)


# ------------------------------------------------------- mock management API
class ManagementMock(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self):
        super().__init__(("127.0.0.1", 0), ManagementHandler)
        self.lock = threading.Lock()
        self.accounts: dict[str, dict] = {}
        self.api_calls: list[dict] = []
        self.requests: list[tuple[str, str]] = []
        self.fail_mode = ""
        self.authorized = True
        self.roster_ready = False

    def put_account(self, aid: str, **fields) -> None:
        with self.lock:
            acc = self.accounts.setdefault(aid, {"id": aid, "email": f"{aid}@example.test",
                                                 "account_id": f"acc-{aid.split('.')[0]}", "plan": "plus",
                                                 "priority": 0, "index": f"idx-{aid}", "disabled": False,
                                                 "status": "active", "unavailable": False, "created_at": 1700000000,
                                                 "short": 80.0, "long": 80.0, "short_hours": 4.0,
                                                 "long_hours": 10.0, "refresh_fail": ""})
            acc.update(fields)

    def roster(self):
        with self.lock:
            out = []
            now = int(time.time())
            for a in self.accounts.values():
                out.append({
                    "id": a["id"], "name": a["id"], "auth_index": a["index"], "type": "codex",
                    "provider": "codex", "label": a["email"], "email": a["email"], "status": a["status"],
                    "disabled": a["disabled"], "unavailable": a["unavailable"], "quota_blocked": False,
                    "priority": a["priority"], "created_at": a["created_at"], "next_retry_after": None,
                    "chatgpt_account_id": a["account_id"], "plan_type": a["plan"],
                    "id_token": {"chatgpt_account_id": a["account_id"], "plan_type": a["plan"]},
                    "quota": {"observed_at": now, "signals": {}},
                })
            return out


class ManagementHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def send_json(self, status: int, payload) -> None:
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.server.requests.append(("GET", self.path))
        if self.path.startswith("/v0/management/auth-files"):
            if not self.server.roster_ready:
                self.send_json(503, {"error": "synthetic roster is not seeded yet"})
                return
            self.send_json(200, {"files": self.server.roster()})
        elif self.path.startswith("/v0/management/routing/strategy"):
            self.send_json(200, {"strategy": "round-robin"})
        else:
            self.send_json(404, {"error": "not found"})

    def do_POST(self):
        self.server.requests.append(("POST", self.path))
        n = int(self.headers.get("content-length", "0"))
        raw = self.rfile.read(n)
        try:
            req = json.loads(raw or b"{}")
        except Exception:
            self.send_json(400, {"error": "invalid body"})
            return
        if not self.path.startswith("/v0/management/api-call"):
            self.send_json(404, {"error": "not found"})
            return
        idx = str(req.get("auth_index") or req.get("authIndex") or "")
        with self.server.lock:
            acc = next((a for a in self.server.accounts.values() if a["index"] == idx), None)
            if acc is not None:
                snapshot = dict(acc)
            else:
                snapshot = None
        if snapshot is None:
            self.send_json(200, {"status_code": 404, "header": {}, "body": '{"error":"unknown auth_index"}'})
            return
        with self.server.lock:
            self.server.api_calls.append({"id": snapshot["id"], "at": time.time(), "auth_index": idx,
                                          "url": req.get("url", ""), "header": req.get("header", {})})
        failure = snapshot["refresh_fail"] or self.server.fail_mode
        if failure == "http500":
            self.send_json(200, {"status_code": 500, "header": {}, "body": '{"error":"synthetic upstream failure"}'})
            return
        if failure == "bad_json":
            self.send_json(200, {"status_code": 200, "header": {}, "body": "not-json"})
            return
        if failure == "empty":
            self.send_json(200, {"status_code": 200, "header": {}, "body": "{}"})
            return
        if failure == "proxy_http_error":
            self.send_json(502, {"error": "synthetic management gateway failure"})
            return
        now = int(time.time())
        short_reset = now + int(snapshot["short_hours"] * 3600)
        long_reset = now + int(snapshot["long_hours"] * 3600)
        payload = {
            "plan_type": snapshot["plan"],
            "rate_limit": {
                "allowed": snapshot["long"] > 0 and snapshot["short"] > 0,
                "limit_reached": snapshot["short"] <= 0 and snapshot["long"] <= 0,
                "primary_window": {"used_percent": round(100 - snapshot["short"], 4), "limit_window_seconds": 18000,
                                   "reset_after_seconds": int(snapshot["short_hours"] * 3600), "reset_at": short_reset},
                "secondary_window": {"used_percent": round(100 - snapshot["long"], 4), "limit_window_seconds": 604800,
                                     "reset_after_seconds": int(snapshot["long_hours"] * 3600), "reset_at": long_reset},
            },
        }
        headers = {
            "Content-Type": "application/json", "X-Codex-Plan-Type": snapshot["plan"],
            "X-Codex-Primary-Used-Percent": str(round(100 - snapshot["short"], 4)),
            "X-Codex-Primary-Window-Minutes": "300", "X-Codex-Primary-Reset-At": str(short_reset),
            "X-Codex-Secondary-Used-Percent": str(round(100 - snapshot["long"], 4)),
            "X-Codex-Secondary-Window-Minutes": "10080", "X-Codex-Secondary-Reset-At": str(long_reset),
        }
        self.send_json(200, {"status_code": 200, "header": headers, "body": json.dumps(payload)})


# -------------------------------------------------------------- CPA process
class CPA:
    def __init__(self, root: Path, proxy: TLSProxy, mock: ManagementMock, *, role="scheduler",
                 affinity=False, data_dir=None, accounts=None, plugin_enabled=True,
                 source="mock", rebind="any", strategy="round-robin"):
        self.source, self.rebind, self.strategy = source, rebind, strategy
        self.root = root
        self.proxy = proxy
        self.mock = mock
        self.role = role
        self.affinity = affinity
        self.port = free_port()
        self.dir = root / f"cpa-{role}-{int(affinity)}-{self.port}"
        self.auth_dir = self.dir / "auth"
        self.plugin_dir = self.dir / "plugins"
        self.data_dir = Path(data_dir) if data_dir else self.dir / "data"
        self.config = self.dir / "config.yaml"
        self.log_path = self.dir / "cpa.log"
        self.proc = None
        self.password = MGMT_SECRET
        self.base = f"http://127.0.0.1:{self.port}"
        self.auth_dir.mkdir(parents=True, exist_ok=True)
        self.plugin_dir.mkdir(parents=True, exist_ok=True)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(PACE_SO, self.plugin_dir / f"{PLUGIN_ID}.so")
        self.accounts = accounts or {}
        self.probe = root / "pace-test-probe.so"
        if self.probe.exists():
            shutil.copyfile(self.probe, self.plugin_dir / self.probe.name)
        self.plugin_enabled = plugin_enabled
        self.write_auth_files()
        self.write_config(plugin_enabled=plugin_enabled)

    def write_auth_files(self):
        now = int(time.time())
        for aid, a in self.accounts.items():
            token = fake_jwt(aid.split(".")[0], now)
            payload = {
                "type": "codex", "email": a["email"], "access_token": token,
                "refresh_token": f"fake-refresh-{aid}", "id_token": fake_jwt(aid.split(".")[0], now),
                "account_id": a["account_id"], "chatgpt_account_id": a["account_id"],
                "plan_type": a.get("plan", "plus"), "priority": a["priority"],
                "disabled": bool(a.get("disabled", False)),
                "last_refresh": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now)),
                "expired": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now + 3600)),
                "proxy_url": f"http://127.0.0.1:{self.proxy.server_address[1]}",
            }
            if a.get("excluded_models"):
                payload["excluded_models"] = a["excluded_models"]
            target = self.auth_dir / aid
            tmp = target.with_suffix(".tmp")
            tmp.write_text(json.dumps(payload, indent=2))
            tmp.replace(target)
            self.proxy.tokens[token] = aid

    def write_config(self, *, plugin_enabled=None):
        enabled = plugin_enabled if plugin_enabled is not None else bool(self.plugin_enabled)
        self.plugin_enabled = enabled
        cfg = f'''server:
  host: "127.0.0.1"
  port: {self.port}
auth-dir: "{self.auth_dir}"
management:
  allow-remote: false
  secret-key: "{MGMT_SECRET}"
  disable-control-panel: true
access:
  api-keys:
    - "{CLIENT_SECRET}"
routing:
  strategy: {self.strategy}
  session-affinity: {str(self.affinity).lower()}
  session-affinity-ttl: "1h"
  session-affinity-rebind-on: "{self.rebind}"
plugins:
  enabled: true
  dir: "{self.plugin_dir}"
  configs:
    {PLUGIN_ID}:
      enabled: {str(enabled).lower()}
      priority: 100
      role: "{self.role}"
'''
        if self.probe.exists():
            cfg += '    pace-test-probe:\n      enabled: true\n'
        tmp = self.config.with_suffix(".tmp")
        tmp.write_text(cfg)
        tmp.replace(self.config)
        self.mock.write_timeout = 1

    def start(self):
        env = os.environ.copy()
        env.update({
            "NO_PROXY": "127.0.0.1,localhost", "no_proxy": "127.0.0.1,localhost",
            "HTTP_PROXY": "http://127.0.0.1:1", "HTTPS_PROXY": "http://127.0.0.1:1",
            "ALL_PROXY": "http://127.0.0.1:1", "SSL_CERT_FILE": str(self.root / "ca.pem"),
            "PACE_DATA_DIR": str(self.data_dir),
            "PACE_MANAGEMENT_URL": self.base if self.source != "mock" else f"http://127.0.0.1:{self.mock.server_address[1]}",
            "PACE_MANAGEMENT_KEY": "" if self.source == "passive" else MGMT_SECRET,
            "PACE_MANAGEMENT_KEY_FILE": "",
        })
        log = open(self.log_path, "ab")
        self.proc = subprocess.Popen([str(CPA_BIN), "-local-model", "-config", str(self.config)], env=env,
                                     stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        wait_for(lambda: self.raw("/v1/models", headers={"Authorization": f"Bearer {CLIENT_SECRET}"})[0] == 200,
                 timeout=12, message="CPA startup")

    def stop(self):
        if self.proc and self.proc.poll() is None:
            try:
                os.killpg(self.proc.pid, signal.SIGTERM)
                self.proc.wait(timeout=6)
            except Exception:
                try:
                    os.killpg(self.proc.pid, signal.SIGKILL)
                except Exception:
                    pass
        self.proc = None

    def raw(self, path, method="GET", body=None, headers=None, timeout=8.0):
        return http_json(self.base + path, method, body, headers, timeout)

    def mgmt(self, path, method="GET", body=None, auth=MGMT_SECRET):
        headers = {}
        if auth is not None:
            headers["Authorization"] = f"Bearer {auth}"
        return self.raw("/v0/management" + path, method, body, headers)

    def snapshot_auths(self):
        st, data, _ = self.mgmt("/auth-files")
        if st != 200:
            return {}
        return {f.get("id"): f for f in data.get("files", [])}

    def sync_mock_indexes(self):
        files = self.snapshot_auths()
        for aid, entry in files.items():
            if aid in self.accounts:
                self.mock.put_account(aid, index=entry.get("auth_index", ""), priority=entry.get("priority", 0))
        return files

    def enable_plugin(self, enabled=True):
        st, data, _ = self.mgmt(f"/plugins/{PLUGIN_ID}/enabled", "PATCH", {"enabled": enabled})
        if st != 200:
            raise RuntimeError(f"plugin toggle {enabled} failed: {st} {data}")
        if enabled:
            wait_for(lambda: self.state()[0] == 200, timeout=8, message="plugin state after enable")
        else:
            wait_for(lambda: self.state()[0] != 200, timeout=4, message="plugin state after disable")

    def state(self):
        return self.mgmt(f"/plugins/{PLUGIN_ID}/state")

    def settings(self):
        st, data, _ = self.state()
        if st != 200:
            raise RuntimeError(f"state unavailable: {st} {data}")
        return data.get("config", {})

    def put_settings(self, **changes):
        cfg = copy.deepcopy(self.settings())
        cfg.update(changes)
        st, data, _ = self.mgmt(f"/plugins/{PLUGIN_ID}/settings", "PUT", cfg)
        if st != 200:
            raise RuntimeError(f"settings update failed: {st} {data}")
        return cfg

    def refresh(self, keys=None):
        st, data, _ = self.mgmt(f"/plugins/{PLUGIN_ID}/refresh", "POST", {"keys": keys or []})
        if st != 200:
            raise RuntimeError(f"refresh failed: {st} {data}")
        return data

    def set_mode(self, mode):
        return self.put_settings(mode=mode)

    def write_auth_priority(self, aid, priority=None, disabled=None):
        target = self.auth_dir / aid
        data = json.loads(target.read_text())
        if priority is not None:
            data["priority"] = priority
            self.accounts[aid]["priority"] = priority
            self.mock.put_account(aid, priority=priority)
        if disabled is not None:
            data["disabled"] = disabled
            data["status"] = "disabled" if disabled else "active"
            self.accounts[aid]["disabled"] = disabled
            self.mock.put_account(aid, disabled=disabled, status=data["status"])
        tmp = target.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2))
        tmp.replace(target)

    def wait_priority(self, aid, priority, timeout=5.0):
        wait_for(lambda: self.snapshot_auths().get(aid, {}).get("priority") == priority,
                 timeout=timeout, message=f"host priority {aid}={priority}")

    def wait_disabled(self, aid, disabled, timeout=5.0):
        def observe():
            f = self.snapshot_auths().get(aid, {})
            return bool(f.get("disabled")) == disabled
        wait_for(observe, timeout=timeout, message=f"host disabled {aid}={disabled}")

    def request(self, session=None, extra_headers=None, expect=200, timeout=10):
        headers = {"Authorization": f"Bearer {CLIENT_SECRET}", "Content-Type": "application/json"}
        if session:
            headers["X-Session-ID"] = session
        headers.update(extra_headers or {})
        body = {"model": MODEL, "input": "hi", "max_output_tokens": 8}
        st, data, _ = self.raw("/v1/responses", "POST", body, headers, timeout=timeout)
        if expect is not None and st != expect:
            raise AssertionError(f"responses status {st}, want {expect}: {data}")
        return st, data

    def wait_accounts(self, count=4, timeout=8.0):
        wait_for(lambda: len(self.state()[1].get("accounts", [])) >= count, timeout=timeout, message="state accounts")

    def wait_refresh_count(self, count, timeout=8.0):
        wait_for(lambda: len(self.mock.api_calls) >= count, timeout=timeout, message="quota refresh calls")

    def login(self, do_refresh=True):
        # Hold the synthetic roster until auth indices exist in this host process.
        # CPA is already running with the plugin enabled; its initial roster poll
        # receives 503 and retries (host epoch first-list retry is 2s).
        self.mock.roster_ready = False
        self.mock.accounts.clear()
        self.start()
        for aid, a in self.accounts.items():
            self.mock.put_account(aid, email=a["email"], account_id=a["account_id"], plan=a.get("plan", "plus"),
                                  priority=a["priority"], disabled=bool(a.get("disabled", False)),
                                  status="disabled" if a.get("disabled") else "active",
                                  short=a.get("short", 80.0), long=a.get("long", 80.0),
                                  short_hours=a.get("short_hours", 4.0), long_hours=a.get("long_hours", 10.0))
        self.sync_mock_indexes()
        self.mock.roster_ready = True
        wait_for(lambda: self.state()[0] == 200, timeout=8, message="plugin state after startup")
        self.wait_accounts(len(self.accounts), timeout=8)
        self.put_settings(refreshMinutes=10080, idleMinutes=10080, ttlMinutes=120, startupRefresh=False,
                          concurrency=1, protect=True, threshold=10.0, minimumHours=0.5, tiePercent=2.0,
                          retentionDays=30, samplePercent=100, maxRecords=5000)
        if do_refresh:
            self.refresh_all_and_wait()

    def refresh_all_and_wait(self, delta=1):
        before = len(self.mock.api_calls)
        self.refresh([])
        self.wait_refresh_count(before + delta * len(self.accounts))
        return before

    def account(self, key):
        for a in self.state()[1].get("accounts", []):
            if a.get("key") == key:
                return a
        return None

    def account_by_name(self, name):
        for a in self.state()[1].get("accounts", []):
            if a.get("name") == name:
                return a
        return None

    def keys_for(self, *aids):
        st = self.state()[1]
        out = []
        for aid in aids:
            # Match by stable account identity: account state order follows name.
            prefix = aid.split(".")[0] + "***@"
            for acc in st.get("accounts", []):
                if str(acc.get("name", "")).startswith(prefix):
                    out.append(acc["key"])
                    break
        return out


def account_by_prefix(cpa: CPA, aid: str):
    first = aid.split(".")[0][0]
    for acc in cpa.state()[1].get("accounts", []):
        if str(acc.get("name", "")).startswith(first + "***@"):
            return acc
    return None


def key_for(cpa: CPA, aid: str) -> str:
    acc = account_by_prefix(cpa, aid)
    if not acc:
        raise AssertionError(f"account row missing for {aid}: {cpa.state()[1].get('accounts')}")
    return acc["key"]


def served_tail(proxy: TLSProxy, since: int) -> list[str]:
    return proxy.served(since)


def requests_now(cpa: CPA, prefix: str, count: int) -> tuple[list[str], int]:
    since = cpa.proxy.count()
    for i in range(count):
        cpa.request(f"{prefix}-{i}-{time.time_ns()}")
    return served_tail(cpa.proxy, since), since


def test_management(cpa: CPA):
    for label, auth in [("missing", None), ("wrong", "definitely-wrong")]:
        st, data, _ = cpa.mgmt(f"/plugins/{PLUGIN_ID}/state", auth=auth)
        check(f"management rejects {label} key", st in (401, 403), f"status={st} data={str(data)[:120]}")
    st, data, headers = cpa.state()
    check("management accepts CPA key", st == 200 and isinstance(data, dict), f"status={st} data={str(data)[:200]}")
    check("scheduler role registered", data.get("role") == "scheduler", f"role={data.get('role')}")
    check("state reports default observe mode", data.get("config", {}).get("mode") == "observe",
          f"mode={data.get('config', {}).get('mode')}")
    st, plugins, _ = cpa.mgmt("/plugins")
    entry = next((p for p in plugins.get("plugins", []) if p.get("id") == PLUGIN_ID), None) if isinstance(plugins, dict) else None
    check("plugin visible and registered in CPA plugin list",
          st == 200 and entry is not None and entry.get("registered") is True and entry.get("effective_enabled") is True,
          f"status={st} entry={entry}")
    st, raw, headers = cpa.raw(RESOURCE)
    body = raw if isinstance(raw, str) else json.dumps(raw)
    ct = {k.lower(): v for k, v in headers.items()}.get("content-type", "")
    check("public CPAMC resource loads without management key", st == 200 and "text/html" in ct and "<html" in body.lower(),
          f"status={st} ct={ct}")
    check("embedded resource has no external script or stylesheet dependency",
          "<script src=\"http" not in body and "<script src='http" not in body
          and "<link rel=\"stylesheet\" href=\"http" not in body, "external asset reference found")
    # Full settings document with an invalid enum must be rejected and not persisted.
    cfg = copy.deepcopy(cpa.settings())
    bad = copy.deepcopy(cfg)
    bad["mode"] = "bogus"
    st, data, _ = cpa.mgmt(f"/plugins/{PLUGIN_ID}/settings", "PUT", bad)
    check("settings reject invalid mode", st == 400, f"status={st} data={data}")
    bad = copy.deepcopy(cfg)
    bad["threshold"] = 101
    st, data, _ = cpa.mgmt(f"/plugins/{PLUGIN_ID}/settings", "PUT", bad)
    check("settings reject out-of-range threshold", st == 400, f"status={st} data={data}")
    check("invalid settings were not persisted", cpa.settings().get("mode") == "observe", f"settings={cpa.settings()}")


def test_observe_and_pace(cpa: CPA):
    st, data, _ = cpa.state()
    rows = data.get("accounts", [])
    check("all four auth files appear in account queue", len(rows) == 4, f"count={len(rows)}")
    by_first = {r["name"][0]: r for r in rows}
    check("negative priority retained for display", by_first["d"]["priority"] == -100, f"d={by_first.get('d')}")
    check("long quota parsed from mock wham/usage", by_first["b"].get("long", {}).get("remaining") == 30.0,
          f"b_long={by_first.get('b', {}).get('long')}")
    check("short quota parsed from mock wham/usage", by_first["a"].get("short", {}).get("remaining") == 80.0,
          f"a_short={by_first.get('a', {}).get('short')}")
    state_text = json.dumps(data)
    for private in ("a@example.test", "fake-refresh", "synthetic-signature"):
        check(f"state omits private value {private}", private not in state_text, "private value found in state")
    b_key = key_for(cpa, "b.json")
    st, hist, _ = cpa.mgmt(f"/plugins/{PLUGIN_ID}/history?key={b_key}")
    check("history endpoint returns persisted points", st == 200 and isinstance(hist.get("points"), list),
          f"status={st} data={str(hist)[:160]}")
    # Native mode: plugin steps aside completely and does not write schedule events.
    cpa.set_mode("native")
    served, _ = requests_now(cpa, "native", 4)
    check("native mode leaves CPA round-robin in charge", set(served) == {"a.json", "b.json"} and len(served) == 4,
          f"served={served}")
    check("native mode writes no scheduler events",
          not any(e.get("mode") == "native" for e in cpa.state()[1].get("events", [])), "found native event")
    # Observe mode: never handle selection; native round-robin serves the top tier.
    cpa.set_mode("observe")
    before_calls = len(cpa.mock.api_calls)
    served, _ = requests_now(cpa, "observe", 6)
    check("observe mode leaves native routing in charge", set(served) <= {"a.json", "b.json"} and len(set(served)) == 2,
          f"served={served}")
    b_name = account_by_prefix(cpa, "b.json")["name"]
    try:
        wait_for(lambda: any(e.get("mode") == "observe" and e.get("recommended") == b_name and e.get("actual") == ""
                             for e in cpa.state()[1].get("events", [])), timeout=3, message="observe event")
        check("observe records recommendation separately from actual", True)
    except TimeoutError as exc:
        check("observe records recommendation separately from actual", False, str(exc))
    # Pace mode: B has 30% / 2h = 15, A 80% / 10h = 8, C 1.25, D 100 (but priority -100).
    cpa.set_mode("pace")
    served, _ = requests_now(cpa, "pace", 6)
    check("pace chooses highest pace within highest priority tier", served == ["b.json"] * 6, f"served={served}")
    try:
        wait_for(lambda: any(e.get("mode") == "pace" and e.get("recommended") == b_name and e.get("actual") == b_name
                             and not e.get("fallback") for e in cpa.state()[1].get("events", [])),
                 timeout=4, message="pace actual event")
        check("handled pace selection links recommended and actual accounts", True)
    except TimeoutError as exc:
        check("handled pace selection links recommended and actual accounts", False, str(exc))
    # Clear history API must not erase current quota snapshots.
    st, data, _ = cpa.mgmt(f"/plugins/{PLUGIN_ID}/clear", "POST", {})
    check("clear schedule history succeeds", st == 200, f"status={st} data={data}")
    wait_for(lambda: cpa.state()[1].get("events") == [], timeout=3, message="events cleared")
    still = account_by_prefix(cpa, "b.json")
    check("clearing history retains current quota cache", still and still.get("long", {}).get("remaining") == 30.0,
          f"b={still}")


def test_strict_priority_and_sentinel(cpa: CPA):
    cpa.set_mode("pace")
    # D's pace is 100/hour, larger than every other account. It must still not
    # cross the priority tiers for fresh (unbound) sessions.
    wait_for(lambda: account_by_prefix(cpa, "d.json").get("score", 0) >= 90, timeout=5,
             message=f"D high pace rows={[(x.get('name'), x.get('score'), x.get('long', {}).get('remaining')) for x in cpa.state()[1].get('accounts', [])]}")
    served, _ = requests_now(cpa, "tier-d", 4)
    check("high-pace negative-priority account cannot cross tiers", served == ["b.json"] * 4, f"served={served}")

    # Sentinel-style native priority changes in auth files, observed by CPA and plugin.
    cpa.write_auth_priority("b.json", -100)
    cpa.wait_priority("b.json", -100)
    served, _ = requests_now(cpa, "lower-b", 4)
    check("lowering B selects the remaining account in the top tier A", served == ["a.json"] * 4, f"served={served}")

    cpa.write_auth_priority("b.json", 100)
    cpa.wait_priority("b.json", 100)
    cpa.write_auth_priority("a.json", -100)
    cpa.wait_priority("a.json", -100)
    served, _ = requests_now(cpa, "lower-a", 4)
    check("lowering A selects B even while A existed before", served == ["b.json"] * 4, f"served={served}")

    cpa.write_auth_priority("a.json", 100)
    cpa.wait_priority("a.json", 100)
    time.sleep(1.2)
    served, _ = requests_now(cpa, "restored-a", 4)
    check("restoring A returns it to shared top-tier Pace ordering",
          len(served) == 4 and set(served) <= {"a.json", "b.json"} and "b.json" in served, f"served={served}")

    # Both top-tier accounts disabled: native eligibility now exposes C and D;
    # Pace must stay inside the new highest tier (C, priority 50), not pick D.
    cpa.write_auth_priority("a.json", disabled=True)
    cpa.write_auth_priority("b.json", disabled=True)
    cpa.wait_disabled("a.json", True)
    cpa.wait_disabled("b.json", True)
    served, _ = requests_now(cpa, "fallback-c", 3)
    check("disabled higher tier allows lower priority tier C", served == ["c.json"] * 3, f"served={served}")

    # Only one eligible candidate left: the plugin must not second-guess it.
    cpa.write_auth_priority("c.json", disabled=True)
    cpa.wait_disabled("c.json", True)
    served, _ = requests_now(cpa, "only-d", 2)
    check("single remaining candidate D is selected unchanged", served == ["d.json"] * 2, f"served={served}")

    # No eligible candidates: host behavior is preserved, no plugin error page/hang.
    cpa.write_auth_priority("d.json", disabled=True)
    cpa.wait_disabled("d.json", True)
    st, data = cpa.request("no-candidate", expect=None)
    check("zero candidates yields CPA's own error response", st >= 400 and isinstance(data, dict), f"status={st} data={data}")
    for aid in ("a.json", "b.json", "c.json", "d.json"):
        cpa.write_auth_priority(aid, disabled=False)
        cpa.wait_disabled(aid, False)
    time.sleep(1.2)
    served, _ = requests_now(cpa, "restored-all", 2)
    check("service remains healthy after zero-candidate request",
          len(served) == 2 and set(served) <= {"a.json", "b.json"}, f"served={served}")


def test_pinned_targeted_request(cpa: CPA):
    cpa.set_mode("pace")
    since = cpa.proxy.count()
    url = f"/v8/management/credentials/verify?name=c.json&model={MODEL}"
    st, data, _ = cpa.raw(url, "POST", {"name": "c.json", "model": MODEL},
                          {"Authorization": f"Bearer {MGMT_SECRET}"})
    served = cpa.proxy.served(since)
    check("targeted pinned credential is not rerouted by Pace", st == 200 and served == ["c.json"],
          f"status={st} served={served} data={str(data)[:220]}")


def test_refresh_failure_and_exhaustion(cpa: CPA):
    cpa.set_mode("pace")
    b = account_by_prefix(cpa, "b.json")
    b_key = b["key"]
    before_remaining = b["long"]["remaining"]
    cpa.mock.put_account("b.json", refresh_fail="bad_json")
    before = sum(1 for c in cpa.mock.api_calls if c["id"] == "b.json")
    cpa.refresh([b_key])
    wait_for(lambda: sum(1 for c in cpa.mock.api_calls if c["id"] == "b.json") > before, timeout=5, message="failed refresh call")
    wait_for(lambda: bool(account_by_prefix(cpa, "b.json").get("failure")), timeout=5, message="refresh failure surfaced")
    b_after = account_by_prefix(cpa, "b.json")
    check("malformed refresh JSON keeps last valid quota snapshot",
          b_after.get("long", {}).get("remaining") == before_remaining and b_after.get("failure"),
          f"before={before_remaining} after={b_after}")
    check("refresh failure reported as refresh_failed status", b_after.get("status") == "refresh_failed", f"status={b_after.get('status')}")
    cpa.mock.put_account("b.json", refresh_fail="")
    cpa.refresh([b_key])
    wait_for(lambda: not account_by_prefix(cpa, "b.json").get("failure") and account_by_prefix(cpa, "b.json").get("status") in ("fresh", "aging"),
             timeout=5, message="refresh recovery")
    check("manual refresh recovers after transient invalid JSON", True)

    # Confirmed long-window exhaustion excludes B until reset; A takes over the tier.
    cpa.mock.put_account("b.json", long=0.0)
    cpa.refresh([b_key])
    wait_for(lambda: account_by_prefix(cpa, "b.json").get("status") == "exhausted_long", timeout=5, message="B exhausted_long")
    served, _ = requests_now(cpa, "exhaust-long", 3)
    check("confirmed weekly exhaustion excludes account within its tier", served == ["a.json"] * 3, f"served={served}")
    cpa.mock.put_account("b.json", long=30.0, long_hours=2.2)
    time.sleep(1.1)  # a distinct, later reset proves a new window, not transport jitter
    cpa.refresh([b_key])
    wait_for(lambda: account_by_prefix(cpa, "b.json").get("score", 0) > 10, timeout=5,
             message=f"B quota restored row={account_by_prefix(cpa, 'b.json')}")
    time.sleep(1.2)
    served, _ = requests_now(cpa, "recover-long", 2)
    check("recovered weekly quota re-enters Pace selection", served == ["b.json"] * 2, f"served={served}")

    # Confirmed short-window exhaustion excludes A; with B lowered, C is the next tier.
    cpa.mock.put_account("a.json", short=0.0)
    cpa.refresh([key_for(cpa, "a.json")])
    wait_for(lambda: account_by_prefix(cpa, "a.json").get("status") == "exhausted_short", timeout=5, message="A exhausted_short")
    cpa.write_auth_priority("b.json", -100)
    cpa.wait_priority("b.json", -100)
    served, _ = requests_now(cpa, "exhaust-short", 3)
    check("confirmed 5h exhaustion excludes A and permits next tier C", served == ["c.json"] * 3, f"served={served}")
    cpa.write_auth_priority("b.json", 100)
    cpa.wait_priority("b.json", 100)
    cpa.mock.put_account("a.json", short=80.0, short_hours=4.2)
    time.sleep(1.1)
    cpa.refresh([key_for(cpa, "a.json")])
    wait_for(lambda: account_by_prefix(cpa, "a.json").get("status") in ("fresh", "aging"), timeout=5, message="A short recovered")
    time.sleep(1.2)
    served, _ = requests_now(cpa, "recover-short", 2)
    check("recovered short-window quota re-enters selection", served == ["b.json"] * 2, f"served={served}")


def test_concurrency_and_reload(cpa: CPA):
    cpa.set_mode("pace")
    since = cpa.proxy.count()
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as pool:
        futs = [pool.submit(cpa.request, f"burst-{i}-{time.time_ns()}") for i in range(24)]
        results = [f.result(timeout=15) for f in futs]
    check("24 concurrent requests all succeed", all(st == 200 for st, _ in results), f"statuses={[st for st,_ in results]}")
    served = cpa.proxy.served(since)
    check("high-concurrency new sessions stay within top tier", set(served) <= {"a.json", "b.json"} and len(served) == 24,
          f"served={served}")
    check("high-concurrency pressure does not concentrate every pick on one account",
          "a.json" in served and "b.json" in served, f"counts={{a:{served.count('a.json')}, b:{served.count('b.json')}}}")

    # Hot-disable through CPA Management API; native scheduler takes over; then reload.
    cpa.set_mode("pace")
    cpa.enable_plugin(False)
    check("plugin state route removed while disabled", cpa.state()[0] in (404, 503), f"status={cpa.state()[0]}")
    served, _ = requests_now(cpa, "disabled", 4)
    check("disabling plugin restores native top-tier routing", set(served) == {"a.json", "b.json"} and len(served) == 4,
          f"served={served}")
    cpa.enable_plugin(True)
    cpa.wait_accounts(4)
    st, data, _ = cpa.state()
    check("re-enabling plugin restores persisted pace mode", st == 200 and data["config"]["mode"] == "pace",
          f"status={st} mode={data.get('config', {}).get('mode')}")
    before = len(cpa.mock.api_calls)
    cpa.refresh([])
    cpa.wait_refresh_count(before + 4)
    time.sleep(0.5)
    delta = len(cpa.mock.api_calls) - before
    check("hot reload does not start duplicate refresh workers", delta == 4, f"delta={delta}")
    served, _ = requests_now(cpa, "reloaded-pace", 3)
    check("reloaded plugin resumes Pace decisions", served == ["b.json"] * 3, f"served={served}")


def run_scheduler_suite(root: Path, proxy: TLSProxy, mock: ManagementMock, ctx: ssl.SSLContext):
    accounts = {
        "a.json": {"email": "a@example.test", "account_id": "acc-a", "priority": 100, "short": 80.0,
                   "long": 80.0, "short_hours": 4.0, "long_hours": 10.0},
        "b.json": {"email": "b@example.test", "account_id": "acc-b", "priority": 100, "short": 80.0,
                   "long": 30.0, "short_hours": 4.0, "long_hours": 2.0},
        "c.json": {"email": "c@example.test", "account_id": "acc-c", "priority": 50, "short": 80.0,
                   "long": 90.0, "short_hours": 4.0, "long_hours": 72.0},
        "d.json": {"email": "d@example.test", "account_id": "acc-d", "priority": -100, "short": 100.0,
                   "long": 100.0, "short_hours": 4.0, "long_hours": 1.0},
    }
    cpa = CPA(root, proxy, mock, role="scheduler", affinity=False, accounts=accounts)
    data_dir = cpa.data_dir
    try:
        cpa.login()
        test_management(cpa)
        test_observe_and_pace(cpa)
        test_strict_priority_and_sentinel(cpa)
        test_pinned_targeted_request(cpa)
        test_refresh_failure_and_exhaustion(cpa)
        test_concurrency_and_reload(cpa)
    finally:
        cpa.stop()
    return accounts, data_dir


def run_affinity_and_cache_suite(root: Path, proxy: TLSProxy, mock: ManagementMock, ctx: ssl.SSLContext,
                                prior_accounts, data_dir: Path):
    # Start a fresh account dict with the original priorities and quota targets.
    accounts = json.loads(json.dumps(prior_accounts))
    for a in accounts.values():
        a["priority"] = 100 if a["account_id"] in ("acc-a", "acc-b") else (50 if a["account_id"] == "acc-c" else -100)
        a["disabled"] = False
    cpa = CPA(root, proxy, mock, role="scheduler", affinity=True, accounts=accounts, data_dir=data_dir)
    try:
        # login(do_refresh=False) clears quota refresh calls: any state must come from SQLite.
        cpa.login(do_refresh=False)
        b = account_by_prefix(cpa, "b.json")
        check("restart restores valid quota cache before refresh",
              b and b.get("long", {}).get("remaining") == 30.0 and b.get("score", 0) > 10, f"b={b}")
        check("restart restores settings mode and fresh roster", cpa.state()[1].get("rosterFresh") is True,
              f"state={cpa.state()[1].get('rosterFresh')}")
        cpa.set_mode("pace")
        cpa.refresh_all_and_wait()
        # First new session binds natively; repeated turns must remain bound even
        # after its native priority is lowered below another account.
        since = cpa.proxy.count()
        cpa.request("sticky-affinity-session")
        bound = cpa.proxy.served(since)[-1]
        check("fresh affinity session initially uses a top-tier account", bound in ("a.json", "b.json"), f"bound={bound}")
        # Native Codex child sessions inherit the parent binding (CPA selector.go/ExtractSessionInfo).
        since = cpa.proxy.count()
        cpa.request(extra_headers={"Session-Id": "root-child-001", "Thread-Id": "root-child-001"})
        parent_bound = cpa.proxy.served(since)[-1]
        child_headers = {
            "Session-Id": "root-child-001", "Thread-Id": "root-child-002",
            "X-Openai-Subagent": "collab_spawn",
            "X-Codex-Turn-Metadata": json.dumps({"session_id": "root-child-001", "thread_id": "root-child-002",
                                                  "agent_name": "/root/worker", "parent_thread_id": "root-child-001",
                                                  "subagent_kind": "thread_spawn"}),
        }
        since = cpa.proxy.count()
        cpa.request(extra_headers=child_headers)
        check("child session inherits parent native affinity binding", cpa.proxy.served(since) == [parent_bound],
              f"child_served={cpa.proxy.served(since)} parent={parent_bound}")
        same = []
        for _ in range(3):
            since = cpa.proxy.count()
            cpa.request("sticky-affinity-session")
            same.extend(cpa.proxy.served(since))
        check("established native session binding keeps one credential", same == [bound] * 3, f"same={same} bound={bound}")
        other = "b.json" if bound == "a.json" else "a.json"
        cpa.write_auth_priority(bound, -100)
        cpa.wait_priority(bound, -100)
        same = []
        for _ in range(2):
            since = cpa.proxy.count()
            cpa.request("sticky-affinity-session")
            same.extend(cpa.proxy.served(since))
        check("lowering bound account priority does not migrate existing session", same == [bound] * 2, f"same={same}")
        fresh = []
        for i in range(4):
            since = cpa.proxy.count()
            cpa.request(f"fresh-affinity-{i}-{time.time_ns()}")
            fresh.extend(cpa.proxy.served(since))
        check("new affinity sessions use the surviving higher-priority account", fresh == [other] * 4,
              f"fresh={fresh} expected={other}")
        try:
            wait_for(lambda: any(e.get("fallback") == "session_affinity" and e.get("affinity") is True
                                 for e in cpa.state()[1].get("events", [])), timeout=3, message="affinity fallback event")
            check("Pace records yielding to native session affinity", True)
        except TimeoutError as exc:
            events = cpa.state()[1].get("events", [])[:3]
            check("Pace records yielding to native session affinity", False, f"{exc} events={events}")
        cpa.write_auth_priority(bound, 100)
        cpa.wait_priority(bound, 100)
    finally:
        cpa.stop()


def run_advisor_suite(root: Path, proxy: TLSProxy, mock: ManagementMock, ctx: ssl.SSLContext, prior_accounts):
    accounts = json.loads(json.dumps(prior_accounts))
    for a in accounts.values():
        a["priority"] = 100 if a["account_id"] in ("acc-a", "acc-b") else (50 if a["account_id"] == "acc-c" else -100)
        a["disabled"] = False
    cpa = CPA(root, proxy, mock, role="advisor", affinity=True, accounts=accounts)
    try:
        cpa.login()
        st, data, _ = cpa.state()
        check("advisor config registers advisor role", st == 200 and data.get("role") == "advisor", f"role={data.get('role')}")
        cpa.set_mode("pace")
        cpa.refresh_all_and_wait()
        b_name = account_by_prefix(cpa, "b.json")["name"]
        served, _ = requests_now(cpa, "advisor-new", 6)
        check("advisor guides new native affinity bindings to Pace choice B", served == ["b.json"] * 6, f"served={served}")
        check("advisor reports observed native session affinity on", cpa.state()[1].get("affinity") == "on",
              f"affinity={cpa.state()[1].get('affinity')}")
        since = cpa.proxy.count()
        cpa.request("advisor-sticky")
        bound = cpa.proxy.served(since)[-1]
        check("advisor-created binding lands on recommended B", bound == "b.json", f"bound={bound}")
        since = cpa.proxy.count()
        cpa.request("advisor-sticky")
        check("existing advisor-created binding remains unchanged", cpa.proxy.served(since) == [bound], f"served={cpa.proxy.served(since)}")
        # Lower B: new bindings recompute within the new top tier (A only).
        cpa.write_auth_priority("b.json", -100)
        cpa.wait_priority("b.json", -100)
        time.sleep(0.3)
        served, _ = requests_now(cpa, "advisor-lowered", 3)
        check("advisor respects native priority after B is lowered", served == ["a.json"] * 3, f"served={served}")
        cpa.write_auth_priority("b.json", 100)
        cpa.wait_priority("b.json", 100)
    finally:
        cpa.stop()
    # Advisor role with session-affinity off must not alter native scheduling.
    accounts2 = json.loads(json.dumps(accounts))
    for a in accounts2.values():
        a["priority"] = 100 if a["account_id"] in ("acc-a", "acc-b") else (50 if a["account_id"] == "acc-c" else -100)
        a["disabled"] = False
    cpa2 = CPA(root, proxy, mock, role="advisor", affinity=False, accounts=accounts2)
    try:
        cpa2.login()
        cpa2.set_mode("pace")
        cpa2.refresh_all_and_wait()
        served, _ = requests_now(cpa2, "advisor-affinity-off", 6)
        check("advisor role with affinity off preserves native routing", set(served) == {"a.json", "b.json"} and len(served) == 6,
              f"served={served}")
    finally:
        cpa2.stop()


def real_gateways(root, proxy, mock):
    for source, strategy in [("local", "fill-first"), ("passive", "weighted-round-robin")]:
        accounts = {f"{k}.json":{"email":k+"@example.test","account_id":"acc-"+k,"priority":100} for k in "ab"}
        cpa = CPA(root,proxy,mock,accounts=accounts,source=source,strategy=strategy)
        try:
            cpa.start()
            cpa.wait_accounts(2,timeout=20)
            if source=="local":
                cpa.refresh([])
                wait_for(lambda: all(a.get("score",0)>0 for a in cpa.state()[1]["accounts"]),message="CPA /api-call quota")
                check("real auth-files + api-call inject synthetic auth and honor credential proxy",
                      all(a["long"]["remaining"]==55 for a in cpa.state()[1]["accounts"]))
                check("real strategy readback",cpa.state()[1]["strategy"]==strategy)
            else:
                check("passive host.auth.list works without management key",not cpa.state()[1]["refreshEnabled"])
            proxy.quota_headers=(b"X-Codex-Primary-Used-Percent: 25\r\nX-Codex-Primary-Window-Minutes: 10080\r\n"
                                 b"X-Codex-Primary-Reset-After-Seconds: 54000\r\n")
            served,_=requests_now(cpa,source,4)
            check(strategy+" native fallback", (served==["a.json"]*4 if source=="local" else set(served)==set(accounts)),str(served))
            wait_for(lambda:any(a.get("long",{}).get("remaining")==75 for a in cpa.state()[1]["accounts"]), message="passive usage")
            check(source+" real business response updates quota",True)
            if source=="passive":
                proxy.quota_headers=proxy.quota_headers.replace(b"Percent: 25",b"Percent: 100")
                requests_now(cpa,"drain",4)
                wait_for(lambda:all(a["status"]=="exhausted_long" for a in cpa.state()[1]["accounts"]),message="exhaustion evidence")
                cpa.set_mode("pace")
                served,_=requests_now(cpa,"defer",1)
                wait_for(lambda:any(e["mode"]=="pace" and e["fallback"]=="all_exhausted" for e in cpa.state()[1]["events"]),message="all exhausted event")
                check("all exhausted yields; CPA may still choose a credential",len(served)==1 and served[0] in accounts)
        finally:
            proxy.quota_headers=b""
            cpa.stop()


def rebind_matrix(root,proxy,mock):
    for rebind in ["any","quota","never"]:
        accounts = {f"{k}.json":{"email":k+"@example.test","account_id":"acc-"+k,"priority":100} for k in "ab"}
        cpa = CPA(root,proxy,mock,accounts=accounts,role="advisor",affinity=True,rebind=rebind,source="local")
        try:
            cpa.start()
            cpa.wait_accounts(2,timeout=20)
            cpa.refresh([])
            wait_for(lambda:all(a["score"]>0 for a in cpa.state()[1]["accounts"]), message="active quota")
            cpa.set_mode("pace")
            session="rebind-"+rebind
            start=proxy.count()
            cpa.request(session)
            bound=proxy.served(start)[0]
            other=next(k for k in accounts if k!=bound)
            proxy.fail_id=bound
            start=proxy.count()
            status,_=cpa.request(session,expect=None)
            attempts=proxy.served(start)
            check(rebind+": failure starts at bound credential",attempts and attempts[0]==bound,str(attempts))
            if rebind!="never":
                check(rebind+": native 429 retry excludes tried ID",status==200 and attempts==[bound,other],str((status,attempts)))
                start=proxy.count()
                cpa.request(session)
                check(rebind+": retry binding retained",proxy.served(start)==[other])
            else:
                check("never: no cross-account retry after quota failure",status!=200 and set(attempts)=={bound},str((status,attempts)))
        finally:
            proxy.fail_id=""
            cpa.stop()


def pinned_callback_suite(root,proxy,mock):
    # This separate, test-only native plugin knows only CPA's public callbacks.
    subprocess.run(["go", "build", "-buildvcs=false", "-buildmode=c-shared", "-o",
                    str(root / "pace-test-probe.so"), "./integration/probe"],
                   cwd=ROOT,check=True,env=dict(os.environ,CGO_ENABLED="1"))
    accounts={k+".json":{"email":k+"@example.test","account_id":"acc-"+k,"priority":p}
              for k,p in [("a",100),("b",100),("c",-100)]}
    accounts["b.json"]["excluded_models"]=[MODEL]
    cpa=CPA(root,proxy,mock,accounts=accounts,source="local")
    try:
        cpa.start()
        cpa.wait_accounts(3)
        cpa.refresh([])
        wait_for(lambda:all(a["score"]>0 for a in cpa.state()[1]["accounts"]), message="callback quota")
        cpa.set_mode("pace")
        served,_=requests_now(cpa,"excluded",3)
        check("excluded_models removes B before scheduler",served==["a.json"]*3,str(served))
        start=proxy.count()
        status,_,_=cpa.mgmt("/plugins/pace-test-probe/run","POST",{})
        check("host.model.execute AuthID=C never rerouted",status==200 and proxy.served(start)==["c.json"],str((status,proxy.served(start))))
    finally:
        cpa.stop()


def panel_suite(root,proxy,mock):
    accounts={k+".json":{"email":k+"@example.test","account_id":"acc-"+k,"priority":p}
              for k,p in [("a",100),("b",100),("c",50),("d",-100)]}
    cpa=CPA(root,proxy,mock,accounts=accounts,source="local")
    try:
        cpa.start()
        cpa.wait_accounts(4)
        cpa.refresh([])
        wait_for(lambda:all(a['score']>0 for a in cpa.state()[1]['accounts']))
        requests_now(cpa,"panel",3)
        subprocess.run(["node",str(ROOT/"integration/panel.cjs"),cpa.base],check=True,timeout=60)
        check("CPAMC login, menu, themes, queue, drawer, history and settings",cpa.settings()["threshold"]==12)
    finally:
        cpa.stop()


def main() -> int:
    if not CPA_BIN.is_file() or not os.access(CPA_BIN, os.X_OK):
        print(f"CPA_BIN not executable: {CPA_BIN}", file=sys.stderr)
        return 2
    if not PACE_SO.is_file():
        print(f"PACE_SO not found: {PACE_SO} (run make build first)", file=sys.stderr)
        return 2
    if not shutil.which("openssl"):
        print("openssl is required to create temporary test certificates", file=sys.stderr)
        return 2
    keep = bool(os.environ.get("PACE_KEEP"))
    tmp = tempfile.mkdtemp(prefix="cpa-pace-integration-") if keep else None
    ctx_mgr = None if keep else tempfile.TemporaryDirectory(prefix="cpa-pace-integration-")
    try:
        root = Path(tmp if keep else ctx_mgr.name)
        print(f"workdir={root}", flush=True)
        ctx = make_certificates(root)
        proxy = TLSProxy(ctx)
        threading.Thread(target=proxy.serve_forever, daemon=True).start()
        mock = ManagementMock()
        threading.Thread(target=mock.serve_forever, daemon=True).start()
        try:
            if os.getenv("CPAMC_HTML"):
                panel_suite(root,proxy,mock)
                if os.getenv("PACE_PANEL_ONLY"):
                    return 1 if FAILED else 0
            accounts, data_dir = run_scheduler_suite(root, proxy, mock, ctx)
            run_affinity_and_cache_suite(root, proxy, mock, ctx, accounts, data_dir)
            run_advisor_suite(root, proxy, mock, ctx, accounts)
            real_gateways(root,proxy,mock)
            rebind_matrix(root,proxy,mock)
            pinned_callback_suite(root,proxy,mock)
        finally:
            proxy.shutdown()
            mock.shutdown()
        print(f"\nRESULT passed={len(PASSED)} failed={len(FAILED)}", flush=True)
        for name, detail in FAILED:
            print(f"  FAILED: {name} :: {detail}", flush=True)
        return 1 if FAILED else 0
    finally:
        if ctx_mgr is not None:
            ctx_mgr.cleanup()


if __name__ == "__main__":
    raise SystemExit(main())
