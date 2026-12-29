#!/usr/bin/env python3
"""Dependency-free checks for the embedded plugin UI and its build."""
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parent
APP = (ROOT / "src" / "app.js").read_text(encoding="utf-8")
TEMPLATE = (ROOT / "src" / "template.html").read_text(encoding="utf-8")
CSS = (ROOT / "src" / "style.css").read_text(encoding="utf-8")
INDEX = (ROOT / "index.html").read_text(encoding="utf-8")


def fail(message: str) -> None:
    print("FAIL:", message)
    sys.exit(1)


# 1. The served resource is a single self-contained file and matches its sources.
subprocess.run([sys.executable, str(ROOT / "build.py"), "--check"], check=True, stdout=subprocess.DEVNULL)
if (ROOT / "index.html").read_text(encoding="utf-8") != INDEX:
    fail("web/index.html is stale; run python3 web/build.py")
if re.search(r"<(?:script|link)[^>]+(?:src|href)=[\"']https?://", INDEX, re.I):
    fail("external script or stylesheet found")
if re.search(r"@import\s+url|url\([\"']?https?://", CSS, re.I):
    fail("external CSS resource found")
if "fetch('http" in APP or 'fetch("http' in APP:
    fail("hard-coded external fetch URL found")
if INDEX.count("<script>") != 1 or INDEX.count("</script>") != 1:
    fail("expected exactly one inline script")

# 2. Every interface string exists in both languages, every literal T() key resolves.
start = APP.index("var I18N = {")
end = APP.index("function T(key, vars)", start)
block = APP[start:end]
zh_block = block[block.index("zh: {"):block.index("    en: {")]
en_block = block[block.index("    en: {"):]
key_pattern = r"([A-Za-z0-9_]+)\s*:\s*(?:'|\")"
zh = set(re.findall(key_pattern, zh_block)) | set(re.findall(r"([A-Za-z0-9_]+)\s*:\s*\[", zh_block))
en = set(re.findall(key_pattern, en_block)) | set(re.findall(r"([A-Za-z0-9_]+)\s*:\s*\[", en_block))
if zh != en:
    fail(f"translation keys differ: zh-only={sorted(zh - en)} en-only={sorted(en - zh)}")
used = set(re.findall(r"\bT\('([A-Za-z0-9_]+)'", APP)) - {"field", "help", "scene"}
missing = sorted(used - zh)
if missing:
    fail(f"missing translation keys: {missing}")
for key in ("fieldRefreshMinutes", "helpRefreshMinutes", "unitMinutes", "fieldStartupRefresh", "helpStartupRefresh",
            "fieldProtect", "helpProtect", "fieldThreshold", "helpThreshold", "fieldMinimumHours", "helpMinimumHours",
            "fieldTiePercent", "helpTiePercent", "fieldRetentionDays", "helpRetentionDays", "fieldSamplePercent",
            "helpSamplePercent", "fieldMaxRecords", "helpMaxRecords"):
    if key not in zh:
        fail(f"dynamic key missing: {key}")

# 3. Required pages and native interaction surfaces exist.
for marker in ('id="page-overview"', 'id="page-accounts"', 'id="page-history"', 'id="page-settings"',
               'id="drawer"', '<dialog id="confirm-dialog"', 'id="history-scroll-hint"'):
    if marker not in TEMPLATE:
        fail(f"missing template marker: {marker}")
if TEMPLATE.count('role="tabpanel"') != 4 or TEMPLATE.count('role="tab"') != 4:
    fail("expected four tabs and four panels")

# 4. The form cannot edit CPA priority, disabled state, or OAuth data; only protocol settings are writable.
configured = set(re.findall(r'data-config="([a-z]+)"', APP))
config_keys = set(re.findall(r"data-config=\"([a-z]+)\"", TEMPLATE))
allowed = {"mode", "refreshMinutes", "idleMinutes", "ttlMinutes", "resetDelaySeconds", "concurrency",
           "activeMinutes", "startupRefresh", "protect", "threshold", "minimumHours", "tiePercent",
           "retentionDays", "samplePercent", "maxRecords"}
if not configured or not configured <= allowed or not config_keys <= allowed:
    fail(f"unexpected editable fields: {sorted((configured | config_keys) - allowed)}")
if set(re.findall(r"'([a-zA-Z]+)'", re.search(r"var CONFIG_KEYS = \[([^\]]+)\]",APP).group(1))) != allowed:
    fail("unexpected settings schema")
if re.search(r"priority\s*[+-]?=(?!=)", APP):
    fail("frontend must not write priority")

# 5. The five protocol calls exist and defaults match the product contract.
for call in ("apiRequest('/state'", "apiRequest('/refresh'", "apiRequest('/settings'", "apiRequest('/clear'", "apiRequest('/history?key='"):
    if call not in APP:
        fail(f"missing API call: {call}")
defaults = {"mode": "observe", "refreshMinutes": 30, "idleMinutes": 120, "ttlMinutes": 120, "resetDelaySeconds": 60,
            "concurrency": 1, "activeMinutes": 30, "startupRefresh": False, "protect": True, "threshold": 10,
            "minimumHours": 0.5, "tiePercent": 2, "retentionDays": 30, "samplePercent": 100, "maxRecords": 5000}
if not re.search(r"mode:\s*'observe'",APP):
    fail("default mode must be observe")
del defaults["mode"]
for key, expected in defaults.items():
    pattern = key + r":\s*(true|false|\d+(?:\.\d+)?)"
    m = re.search(pattern, APP)
    if not m:
        fail(f"default missing for {key}")
    actual = m.group(1)
    parsed = actual == "true" if isinstance(expected, bool) else float(actual)
    if parsed != expected:
        fail(f"default mismatch for {key}: {parsed!r} != {expected!r}")

# 6. Syntax-check the merged script when Node is available.
node = shutil.which("node")
if node:
    script = ROOT / "src" / "app.js"
    result = subprocess.run([node, "--check", str(script)], capture_output=True, text=True)
    if result.returncode != 0:
        fail("node --check failed:\n" + result.stderr)
print(f"OK: {len(zh)} keys in each language, {len(INDEX.encode('utf-8'))} bytes, no external assets")
