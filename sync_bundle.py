#!/usr/bin/env python3
"""Modular asset verifier & Gate G3 syntax/contract checker for myPortfolioPro v1.4.3."""
import re
import subprocess
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
html = (ROOT / "index.html").read_text(encoding="utf-8")

# 1. Verify all 15 <script data-module="..." src="..."> exist in flat root
modules = re.findall(r'<script\s+data-module="([^"]+)"\s+src="([^"?]+)\?v=[^"]+"\s+defer>', html)
assert len(modules) == 15, f"Expected 15 ordered <script defer> modules, got {len(modules)}"
for mod, src in modules:
    assert mod == src and (ROOT / mod).is_file(), f"Missing external module: {mod}"

# 2. Verify node --check on all 16 JS files (15 deferred + sw.js)
js_files = sorted(ROOT.glob("*.js"))
assert len(js_files) == 16, f"Expected 16 JS files, got {len(js_files)}"
for jf in js_files:
    res = subprocess.run(["node", "--check", str(jf)], capture_output=True, text=True)
    assert res.returncode == 0, f"Syntax error in {jf.name}: {res.stderr}"

# 3. Verify 0 OWASP sinks and 0 read-only .childNodes.length = across ALL JS/HTML files
for p in sorted(ROOT.iterdir()):
    if p.is_file() and p.suffix in (".js", ".html"):
        t = p.read_text(encoding="utf-8")
        for sink in [".innerHTML", ".outerHTML", "document.write(", "eval(", "Math.random("]:
            assert sink not in t, f"Forbidden sink {sink} in {p.name}"
        assert not re.search(r"\.childNodes\.length\s*=(?!=)", t), f"Read-only .childNodes.length assignment in {p.name}"

# 4. Verify mppSafeSetDom table/select wrapper parity across JS files
for fname in ["app.js", "charts.js", "portfolio.js", "api.js", "logger.js"]:
    t = (ROOT / fname).read_text(encoding="utf-8")
    assert "<table><tbody>" in t and "<select>" in t, f"mppSafeSetDom missing table/select wrappers in {fname}"

# 5. Verify DOM structure & 47/47 data-mpp-act control wiring parity
class Verifier(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_main = False
        self.in_ss = False
        self.submenu_ok = False
        self.subtabs = []
        self.btn_depth = 0
        self.nested = 0
        self.inline_ons = 0
        self.ids = []
        self.mpp_acts = []
    def handle_starttag(self, tag, attrs):
        d = dict(attrs)
        if "id" in d: self.ids.append(d["id"])
        if "data-mpp-act" in d: self.mpp_acts.append(d["data-mpp-act"])
        if not self.in_ss:
            for k in d:
                if k.lower().startswith("on"): self.inline_ons += 1
        if tag in ("style", "script"): self.in_ss = True
        if tag == "main" and d.get("id") == "app-main-container": self.in_main = True
        if d.get("id") == "mpp-mobile-portfolio-submenu":
            assert self.in_main and not self.in_ss
            self.submenu_ok = True
        if tag == "button":
            if self.btn_depth > 0: self.nested += 1
            self.btn_depth += 1
            if self.in_main and "data-subtab" in d: self.subtabs.append(d["data-subtab"])
    def handle_endtag(self, tag):
        if tag in ("style", "script"): self.in_ss = False
        if tag == "main": self.in_main = False
        if tag == "button" and self.btn_depth > 0: self.btn_depth -= 1

v = Verifier()
v.feed(html)
assert v.submenu_ok and len(v.subtabs) == 6 and v.nested == 0 and v.inline_ons == 0
assert len(v.mpp_acts) == 47, f"Expected 47 data-mpp-act controls, got {len(v.mpp_acts)}"
pw_text = (ROOT / "pro_wiring.js").read_text(encoding="utf-8")
for act in set(v.mpp_acts):
    assert f"case '{act}':" in pw_text, f"Unwired data-mpp-act in pro_wiring.js: {act}"

print(
    f"sync_bundle.py PASS: {len(modules)} deferred modules, {len(js_files)}/16 node --check, "
    f"0 nested buttons, 0 inline on*, 0 OWASP sinks, 0 .childNodes.length=, "
    f"{len(v.mpp_acts)}/47 data-mpp-act wired, {len(set(v.ids))} unique IDs"
)
