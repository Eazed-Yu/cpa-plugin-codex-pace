#!/usr/bin/env bash
# Package the two Store-compatible Linux plugins. Inputs must already be built.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
DIST_DIR=${DIST_DIR:-"$ROOT/dist"}
VERSION=${VERSION:-0.1.2}
VERSION=${VERSION#v}
PYTHON=${PYTHON:-python3}

if [[ ! "$VERSION" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  echo "VERSION must be a dotted numeric version such as 0.1.0 (got '$VERSION')" >&2
  exit 2
fi
command -v "$PYTHON" >/dev/null 2>&1 || { echo 'python3 is required for packaging' >&2; exit 2; }

"$PYTHON" - "$DIST_DIR" "$VERSION" <<'PY'
from __future__ import annotations

import hashlib
import os
import pathlib
import re
import struct
import sys
import zipfile

plugin_id = "cpa-codex-pace"
dist = pathlib.Path(sys.argv[1])
version = sys.argv[2]
# Keep the artifact list closed: extra files must not silently enter a release.
platforms = {"amd64": 0x3E, "arm64": 0xB7}

if dist.is_dir():
    for path in dist.glob(f"{plugin_id}_*_linux_*.zip"):
        path.unlink()

for arch, machine in platforms.items():
    source = dist / f"linux_{arch}" / f"{plugin_id}.so"
    if not source.is_file():
        raise SystemExit(f"missing plugin for linux/{arch}: {source}")
    data = source.read_bytes()
    if len(data) < 64 or data[:4] != b"\x7fELF":
        raise SystemExit(f"not an ELF shared library: {source}")
    if data[4] != 2 or data[5] != 1:
        raise SystemExit(f"expected a 64-bit little-endian ELF: {source}")
    e_type, actual_machine = struct.unpack_from("<HH", data, 16)
    if e_type != 3:
        raise SystemExit(f"expected ET_DYN (c-shared library): {source}")
    if actual_machine != machine:
        raise SystemExit(
            f"wrong ELF architecture for linux/{arch}: machine=0x{actual_machine:x}"
        )

    archive = dist / f"{plugin_id}_{version}_linux_{arch}.zip"
    # A fixed timestamp and mode makes the archive independent of checkout time.
    info = zipfile.ZipInfo(f"{plugin_id}.so", date_time=(1980, 1, 1, 0, 0, 0))
    info.create_system = 3
    info.external_attr = (0o100755 & 0xFFFF) << 16
    info.compress_type = zipfile.ZIP_DEFLATED
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)

names = sorted(
    f"{plugin_id}_{version}_linux_{arch}.zip" for arch in platforms
)
checksums = []
for name in names:
    digest = hashlib.sha256((dist / name).read_bytes()).hexdigest()
    checksums.append(f"{digest}  {name}\n")
(dist / "checksums.txt").write_text("".join(checksums), encoding="utf-8", newline="\n")
for name in names:
    print(f"packaged {dist / name}")
print(f"wrote {dist / 'checksums.txt'}")
PY
