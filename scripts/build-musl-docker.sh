#!/usr/bin/env bash
# Build one Alpine-compatible plugin per architecture with BuildKit.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
VERSION=${VERSION:-0.1.3}
VERSION=${VERSION#v}
DIST_DIR=${DIST_DIR:-"$ROOT/dist"}
DOCKER=${DOCKER:-docker}
arches=("$@")
if [[ ${#arches[@]} -eq 0 ]]; then arches=(amd64 arm64); fi

command -v "$DOCKER" >/dev/null 2>&1 || { echo "docker not found: $DOCKER" >&2; exit 2; }
if ! "$DOCKER" buildx version >/dev/null 2>&1; then
  echo "docker buildx is required for musl builds" >&2
  exit 2
fi

for arch in "${arches[@]}"; do
  case "$arch" in amd64|arm64) ;; *) echo "unsupported arch: $arch" >&2; exit 2 ;; esac
  tmp=$(mktemp -d "${TMPDIR:-/tmp}/codex-pace-musl.XXXXXX")
  if ! "$DOCKER" buildx build \
    --platform "linux/$arch" \
    --file "$ROOT/scripts/Dockerfile.musl" \
    --target artifact \
    --build-arg "VERSION=$VERSION" \
    --output "type=local,dest=$tmp" \
    "$ROOT"; then
    rm -rf "$tmp"
    exit 1
  fi
  if [[ ! -f "$tmp/cpa-codex-pace.so" ]]; then
    echo "Docker build did not export cpa-codex-pace.so for $arch" >&2
    rm -rf "$tmp"
    exit 1
  fi
  out="$DIST_DIR/linux_${arch}_musl"
  mkdir -p "$out"
  cp "$tmp/cpa-codex-pace.so" "$out/cpa-codex-pace.so"
  chmod 0755 "$out/cpa-codex-pace.so"
  rm -rf "$tmp"
  echo "built musl plugin $out/cpa-codex-pace.so"
done
