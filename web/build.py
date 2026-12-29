#!/usr/bin/env python3
"""Inline the page stylesheet and script into the single static resource served by the plugin."""
from pathlib import Path
import sys

root = Path(__file__).resolve().parent
template = (root / "src" / "template.html").read_text(encoding="utf-8")
css = (root / "src" / "style.css").read_text(encoding="utf-8")
js = (root / "src" / "app.js").read_text(encoding="utf-8")
if "</script" in js.lower():
    raise SystemExit("app.js must not contain a closing script tag")
out = template.replace("/*__STYLE__*/", css).replace("/*__APP__*/", js)
target = root / "index.html"
if "--check" in sys.argv:
    if not target.exists() or target.read_text(encoding="utf-8") != out:
        raise SystemExit("web/index.html is stale. Run make web")
else:
    target.write_text(out, encoding="utf-8")
    print(f"built web/index.html ({len(out.encode('utf-8'))} bytes)")
