#!/usr/bin/env bash
# Optional Linux/amd64 -> arm64 smoke test using an unmodified cross-built CPA.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
so=${PACE_SO:-$root/dist/linux_arm64/cpa-codex-pace.so}
bin=${CPA_ARM_BIN:-$root/.cache/CLIProxyAPI/CLIProxyAPI-arm64}
if [[ ! -x "$bin" ]]; then
  (cd "${CPA_DIR:-$root/.cache/CLIProxyAPI}" && CGO_ENABLED=1 GOOS=linux GOARCH=arm64 CC=aarch64-linux-gnu-gcc go build -o "$bin" ./cmd/server)
fi
work=$(mktemp -d)
trap 'if [[ -n ${pid:-} ]]; then kill "$pid" 2>/dev/null || :; wait "$pid" || :; fi; rm -rf "$work"' EXIT
mkdir "$work/auth" "$work/plugins"
cp "$so" "$work/plugins/cpa-codex-pace.so"
port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
printf '%s\n' "server: {host: '127.0.0.1', port: $port}" "auth-dir: '$work/auth'" \
  'management: {disable-control-panel: true, secret-key: "local-test-only"}' 'plugins:' "  dir: '$work/plugins'" \
  '  enabled: true' '  configs:' '    cpa-codex-pace: {enabled: true, role: scheduler}' >"$work/config.yaml"
cd "$work"
export HTTPS_PROXY=http://127.0.0.1:1 HTTP_PROXY=http://127.0.0.1:1 NO_PROXY=127.0.0.1
export PACE_DATA_DIR=$work/data PACE_MANAGEMENT_KEY='' PACE_MANAGEMENT_KEY_FILE=''
# CPA preflights the library in a child process through binfmt as well.
export QEMU_LD_PREFIX=/usr/aarch64-linux-gnu
qemu-aarch64 -L "$QEMU_LD_PREFIX" "$bin" -config "$work/config.yaml" -local-model >"$work/output" 2>&1 &
pid=$!
for i in {1..90}; do
  if curl -fs --max-time 6 -H 'Authorization: Bearer local-test-only' "http://127.0.0.1:$port/v0/management/plugins/cpa-codex-pace/state" >state.json; then
    python3 -c 'import json; data=json.load(open("state.json")); assert data["storage"]=="ok" and data["role"]=="scheduler" and data["config"]["mode"]=="observe";print("PASS arm64 CPA + Pace + SQLite (QEMU)")'
    exit 0
  fi
  kill -0 "$pid" 2>/dev/null || break
  sleep 0.3
done
grep -E 'pluginhost|management routes|failed to load plugin|plugin.*error|plugin.*unsupported' "$work/output" | head -n 15 >&2 || :
exit 1
