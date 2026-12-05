"""implied_patch.py - puts tools/implied.js (skills that go with a job title) into a TEST copy. Called by add_ai_reader.py."""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def apply(site):
    site = Path(site)
    shutil.copy(ROOT / "tools" / "implied.js", site / "implied.js")
    p = site / "index.html"
    t = p.read_text(encoding="utf-8")
    old = '<script src="reader.js"></script>'
    assert t.count(old) == 1, "implied_patch: reader.js script tag not found once"
    t = t.replace(old, old + '\n<script src="implied.js"></script>')
    p.write_text(t, encoding="utf-8")
