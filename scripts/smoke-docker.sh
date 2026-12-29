#!/usr/bin/env bash
# Exercise glibc loading and restart with no network and no real auth files.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
host=${CPA_BIN:-$root/.cache/CLIProxyAPI/CLIProxyAPI}
so=${PACE_SO:-$root/dist/linux_amd64/cpa-codex-pace.so}
tmp=$(mktemp -d)
name="codex-pace-test-${tmp##*.}"
image=${CPA_IMAGE:-debian:bookworm-slim}
mount=(-v "$host:/cpa:ro")
binary=/cpa
if [[ -n ${CPA_IMAGE:-} ]]; then mount=(); binary=/CLIProxyAPI/CLIProxyAPI; fi
trap 'docker rm -f "$name" >/dev/null 2>&1 || :; rm -rf "$tmp"' EXIT
mkdir "$tmp/data" "$tmp/auth"
printf '%s\n' 'server: {host: "127.0.0.1", port: 8317}' 'auth-dir: /work/auth' \
  'management: {disable-control-panel: true}' 'plugins:' '  dir: /plugins' \
  '  enabled: true' '  configs:' '    cpa-codex-pace: {enabled: true, role: scheduler}' >"$tmp/config.yaml"
for iteration in 1 2; do
  docker run -d --name "$name" --network none --user "$(id -u):$(id -g)" -w /work \
    -v "$tmp:/work" "${mount[@]}" -v "$so:/plugins/cpa-codex-pace.so:ro" \
    -e PACE_DATA_DIR=/work/data "$image" "$binary" -config /work/config.yaml -local-model >/dev/null
  for i in {1..50}; do
    if docker logs "$name" 2>&1 | grep -q 'plugin registered.*plugin_id=cpa-codex-pace'; then break; fi
    sleep .2
  done
  docker logs "$name" 2>&1 | grep 'plugin registered.*plugin_id=cpa-codex-pace'
  docker stop -t 8 "$name" >/dev/null
  docker rm "$name" >/dev/null
  python3 - "$tmp/data/pace.db" "$iteration" <<'PY'
import sqlite3,sys
with sqlite3.connect('file:'+sys.argv[1]+'?mode=rw',uri=True) as db:
    assert db.execute('pragma user_version').fetchone()==(1,)
    if sys.argv[2]=='1':
        db.execute("insert into settings values(1,?)", ('{"mode":"native"}',))
    assert db.execute('select body from settings').fetchone()==('{"mode":"native"}',)
PY
done
