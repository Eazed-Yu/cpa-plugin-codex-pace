#!/usr/bin/env bash
# Build the exact CLIProxyAPI host used for black-box integration tests.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
GO=${GO:-go}
CPA_DIR=${CPA_DIR:-"$ROOT/.cache/CLIProxyAPI"}
CPA_BIN=${CPA_BIN:-"$CPA_DIR/CLIProxyAPI"}
CPA_REPOSITORY=${CPA_REPOSITORY:-https://github.com/router-for-me/CLIProxyAPI.git}
CPA_COMMIT=${CPA_COMMIT:-d7cf8b619c3f817540e4b9ec5761bf1eec1cf7b2}
CPA_VERSION=${CPA_VERSION:-v8.1.40}

command -v git >/dev/null 2>&1 || { echo 'git is required to fetch the CPA host' >&2; exit 2; }
command -v "$GO" >/dev/null 2>&1 || { echo "Go toolchain not found: $GO" >&2; exit 2; }

if [[ ! -f "$CPA_DIR/sdk/cliproxy/auth/conductor_selection.go" ]]; then
  mkdir -p "$CPA_DIR"
  if [[ ! -d "$CPA_DIR/.git" ]]; then
    git -C "$CPA_DIR" init -q
    git -C "$CPA_DIR" remote add origin "$CPA_REPOSITORY"
  fi
  git -C "$CPA_DIR" fetch --depth=1 origin "$CPA_COMMIT"
  git -C "$CPA_DIR" checkout --detach --force FETCH_HEAD
fi

actual=$(git -C "$CPA_DIR" rev-parse HEAD)
if [[ "$actual" != "$CPA_COMMIT" ]]; then
  echo "CPA checkout is $actual, expected $CPA_COMMIT ($CPA_VERSION); use a fresh CPA_DIR" >&2
  exit 2
fi

mkdir -p "$(dirname "$CPA_BIN")"
cd "$CPA_DIR"
CGO_ENABLED=1 GOOS=linux "$GO" build -buildvcs=false -trimpath -o "$CPA_BIN" ./cmd/server
echo "built CPA $CPA_VERSION ($CPA_COMMIT) at $CPA_BIN"
