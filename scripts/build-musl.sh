#!/usr/bin/env bash
# Build an Alpine/musl c-shared plugin. Not part of the default glibc Store zip.
# Requires Zig (`zig cc`) or an arch-matched musl cross compiler.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
ARCH=${1:-amd64}
VERSION=${VERSION:-0.1.4}
VERSION=${VERSION#v}
DIST_DIR=${DIST_DIR:-"$ROOT/dist"}
ZIG=${ZIG:-}
GO=${GO:-go}
case "$ARCH" in
  amd64)
    ZIG_TARGET=x86_64-linux-musl
    CROSS=x86_64-linux-musl-gcc
    ;;
  arm64)
    ZIG_TARGET=aarch64-linux-musl
    CROSS=aarch64-linux-musl-gcc
    ;;
  *)
    echo "usage: $0 amd64|arm64" >&2
    exit 2
    ;;
esac

wrapper=''
cleanup() {
  if [[ -n "$wrapper" ]]; then rm -f "$wrapper"; fi
}
trap cleanup EXIT

if [[ -z "$ZIG" ]]; then ZIG=$(command -v zig || true); fi
if [[ -n "$ZIG" ]]; then
  command -v "$ZIG" >/dev/null 2>&1 || { echo "Zig not executable: $ZIG" >&2; exit 2; }
  wrapper=$(mktemp "${TMPDIR:-/tmp}/codex-pace-zig-cc.XXXXXX")
  printf '#!/usr/bin/env bash\nexec %q cc -target %q "$@"\n' "$ZIG" "$ZIG_TARGET" >"$wrapper"
  chmod +x "$wrapper"
  export CC="$wrapper"
elif command -v "$CROSS" >/dev/null 2>&1; then
  export CC="$CROSS"
elif [[ "$ARCH" == "$(go env GOARCH 2>/dev/null || true)" ]] && command -v musl-gcc >/dev/null 2>&1; then
  export CC=musl-gcc
else
  echo "No musl C compiler for $ARCH. Install Zig (set ZIG=/path/to/zig) or $CROSS, or use scripts/build-musl-docker.sh." >&2
  exit 2
fi

out="$DIST_DIR/linux_${ARCH}_musl"
# An explicit OUT_DIR keeps the glibc artifacts under dist/linux_<arch> intact.
OUT_DIR="$out" VERSION="$VERSION" GO="$GO" DIST_DIR="$DIST_DIR" CC="$CC" \
  "$ROOT/scripts/build.sh" "linux_${ARCH}"
echo "built musl plugin $out/cpa-codex-pace.so"
