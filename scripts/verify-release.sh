#!/usr/bin/env bash
# Independently validate zip layout, ELF targets and checksums before publishing.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
DIST_DIR=${1:-"${DIST_DIR:-$ROOT/dist}"}
VERSION=${2:-"${VERSION:-0.1.1}"}
VERSION=${VERSION#v}
PYTHON=${PYTHON:-python3}

if [[ ! "$VERSION" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  echo "invalid version: $VERSION" >&2
  exit 2
fi

"$PYTHON" - "$DIST_DIR" "$VERSION" <<'PY'
from __future__ import annotations

import hashlib
import pathlib
import re
import struct
import sys
import zipfile

plugin_id = "cpa-codex-pace"
dist = pathlib.Path(sys.argv[1])
version = sys.argv[2]
expected = {
    f"{plugin_id}_{version}_linux_amd64.zip": 0x3E,
    f"{plugin_id}_{version}_linux_arm64.zip": 0xB7,
}
checksums_path = dist / "checksums.txt"
if not checksums_path.is_file():
    raise SystemExit("missing checksums.txt")

entries = {}
for line in checksums_path.read_text(encoding="utf-8").splitlines():
    match = re.fullmatch(r"([0-9a-f]{64})  ([^/\\]+)", line)
    if not match:
        raise SystemExit(f"malformed checksums.txt line: {line!r}")
    if match.group(2) in entries:
        raise SystemExit(f"duplicate checksum entry: {match.group(2)}")
    entries[match.group(2)] = match.group(1)
if set(entries) != set(expected):
    raise SystemExit(
        f"checksums.txt entries differ from expected release assets: {sorted(entries)}"
    )

for name, machine in expected.items():
    archive = dist / name
    if not archive.is_file():
        raise SystemExit(f"missing release archive: {name}")
    actual_digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    if actual_digest != entries[name]:
        raise SystemExit(f"checksum mismatch: {name}")
    with zipfile.ZipFile(archive) as zf:
        bad = zf.testzip()
        if bad is not None:
            raise SystemExit(f"CRC failure in {name}: {bad}")
        infos = zf.infolist()
        names = [item.filename for item in infos]
        if names != [f"{plugin_id}.so"]:
            raise SystemExit(f"zip must hold exactly {plugin_id}.so at root: {names}")
        info = infos[0]
        if info.is_dir() or info.filename.startswith("/") or ".." in pathlib.PurePosixPath(info.filename).parts:
            raise SystemExit(f"unsafe zip entry: {info.filename}")
        if info.file_size == 0 or info.compress_type != zipfile.ZIP_DEFLATED:
            raise SystemExit(f"invalid plugin payload in {name}")
        data = zf.read(info)
        if data[:4] != b"\x7fELF" or data[4] != 2 or data[5] != 1:
            raise SystemExit(f"payload is not 64-bit LE ELF: {name}")
        e_type, actual_machine = struct.unpack_from("<HH", data, 16)
        if e_type != 3 or actual_machine != machine:
            raise SystemExit(
                f"wrong ELF target in {name}: type={e_type} machine=0x{actual_machine:x}"
            )
    print(f"verified {name}: ELF machine=0x{machine:x}, sha256={actual_digest}")
print(f"verified {checksums_path}")
PY
