"""years_patch.py - the years of experience a posting asks for (Dec 28). Called by add_ai_reader.py.
Puts tools/years_block.js in place of the old yearsAsked() in <site>/jobmeta.js, hands it the raw text (its line breaks matter), and
lets the years raise a weak title ("Associate", "Assistant", "Clerk"), the rule factsLevel() already used for Job Bank postings.
Then run `node tools/years_build.cjs <site>` after every refresh of jobs.json."""
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent


def apply(site):
    p = Path(site) / "jobmeta.js"; s = p.read_text(encoding="utf-8")
    a, b = "  /* the number of years a posting asks for", "  function jobLevel(title, desc, type)"
    assert s.count(a) == 1 and s.count(b) == 1, "years: jobmeta.js has changed"
    s = s[:s.index(a)] + (ROOT / "tools" / "years_block.js").read_text(encoding="utf-8") + "\n" + s[s.index(b):]
    for old, new in [("const y = yearsAsked(f);", "const y = yearsAsked(text.slice(0, 20000));   /* the raw text: its line breaks matter */"),
                     ("    if (en) {\n", "    if (en) {\n      /* a weak title: the years asked can raise it, the rule already used for Job Bank postings (factsLevel) */\n"
                      "      const yw = desc && /^(associates?|assistants?|assistantes?|clerks?|commis|receptionists?|aides?|helpers?)$/.test(en[0]) ? yearsAsked(String(desc).slice(0, 20000)) : null;\n"
                      "      if (yw && yw.min >= 2) return L(yw.min <= 4 ? 2 : 3, \"years\", \"the posting asks for “\" + yw.text + \"”\");\n")]:
        assert s.count(old) == 1, old
        s = s.replace(old, new)
    p.write_text(s, encoding="utf-8")


if __name__ == "__main__":
    import sys
    apply(sys.argv[1])
