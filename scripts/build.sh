#!/usr/bin/env bash
# Build one Linux c-shared plugin artifact with a pinned compiler baseline.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
PLATFORM=${1:-linux_amd64}
VERSION=${VERSION:-0.1.0}
VERSION=${VERSION#v}
GO=${GO:-go}
DIST_DIR=${DIST_DIR:-"$ROOT/dist"}
PLUGIN_ID=cpa-codex-pace

case "$PLATFORM" in
  linux_amd64)
    GOARCH_VALUE=amd64
    CFLAGS_DEFAULT='-O2 -march=x86-64'
    DEFAULT_CC=gcc
    ;;
  linux_arm64)
    GOARCH_VALUE=arm64
    CFLAGS_DEFAULT='-O2 -march=armv8-a'
    DEFAULT_CC=aarch64-linux-gnu-gcc
    ;;
  *)
    echo "usage: $0 linux_amd64|linux_arm64" >&2
    exit 2
    ;;
esac

CC_COMMAND=${CC:-$DEFAULT_CC}
if ! command -v "$CC_COMMAND" >/dev/null 2>&1; then
  echo "C compiler not found: $CC_COMMAND (install it or set CC)" >&2
  exit 2
fi
if ! command -v "$GO" >/dev/null 2>&1; then
  echo "Go toolchain not found: $GO" >&2
  exit 2
fi

OUT_DIR=${OUT_DIR:-"$DIST_DIR/$PLATFORM"}
mkdir -p "$OUT_DIR"

# Use a conservative instruction baseline: release binaries may run on cloud
# instances and virtualized CPUs without AVX2 or ARMv8.2 extensions.
export CGO_ENABLED=1
export GOOS=linux
export GOARCH="$GOARCH_VALUE"
export GOAMD64=v1
export GOARM64=v8.0
export CC="$CC_COMMAND"
export CGO_CFLAGS=${CGO_CFLAGS:-"$CFLAGS_DEFAULT"}
export GOTOOLCHAIN=${GOTOOLCHAIN:-auto}

if ! "$GO" env GOROOT >/dev/null 2>&1; then
  echo "Go toolchain '$GO' is unavailable" >&2
  exit 2
fi

cd "$ROOT"
"$GO" build \
  -buildmode=c-shared \
  -trimpath \
  -buildvcs=false \
  -ldflags "-s -w -X main.version=$VERSION${GITHUB_REPOSITORY:+ -X main.repository=https://github.com/$GITHUB_REPOSITORY}" \
  -o "$OUT_DIR/$PLUGIN_ID.so" \
  .

# The C header emitted by c-shared is a build by-product, never a package asset.

echo "built $OUT_DIR/$PLUGIN_ID.so (version $VERSION, $PLATFORM)"
