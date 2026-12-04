"""credential_drafts.py - puts the draft credential entries (tools/credential_drafts.json) into a TEST copy. Called by
add_ai_reader.py.

The credentials map only uses signed entries (a person read the entry against its official source). The drafts are used
here, in the test copy, so they can be tried and reviewed; wherever one of their skills shows, it says "draft, not yet
reviewed". To make one count on the live site: a person checks it against its source, adds "checked" (name) and
"checked_on", and removes "draft".
Checks before writing: every skill an entry gives exists in the dictionary, and no id repeats an existing one.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def apply(site):
    site = Path(site)
    drafts = json.loads((ROOT / "tools" / "credential_drafts.json").read_text(encoding="utf-8"))["entries"]
    names = {s["n"] for s in json.loads((site / "skills.json").read_text(encoding="utf-8"))["skills"]}
    cp = site / "credentials.json"
    c = json.loads(cp.read_text(encoding="utf-8"))
    ids = {e["id"] for e in c["entries"]}
    for e in drafts:
        assert e["id"] not in ids, f"credential_drafts: id {e['id']} already exists"
        bad = [x["skill"] for x in e["covers"] if x["skill"] not in names]
        assert not bad, f"credential_drafts: {e['id']} gives skills the dictionary does not have: {bad}"
        assert "checked" not in e, f"credential_drafts: {e['id']} is a draft and must not carry a signature"
        e = dict(e, checked=False)   # plainly waiting to be signed, like any other unsigned entry
        c["entries"].append(e)
    c["_drafts"] = ("Entries with draft: true were added by tools/credential_drafts.py for the test copy only. They are not "
                    "signed; each skill they give says 'draft, not yet reviewed'.")
    cp.write_text(json.dumps(c, ensure_ascii=False, indent=1), encoding="utf-8")

    p = site / "index.html"
    t = p.read_text(encoding="utf-8")
    pairs = [
        # a draft is used in the test copy (signed entries as before)
        ("    if(!CREDS.draft_mode&&!e.checked)continue;            /* unsigned entries are not used */",
         "    if(!CREDS.draft_mode&&!e.checked&&!e.draft)continue;            /* unsigned entries are not used; drafts only in the test copy */"),
        ("    if(hit)out.push({id:e.id,name:e.name,kind:e.kind,said:hit,covers:e.covers||[],source:e.source});",
         "    if(hit)out.push({id:e.id,name:e.name,kind:e.kind,said:hit,covers:e.covers||[],source:e.source,draft:!e.checked});"),
        # and says so wherever its skills show
        ('evidence:c.name+" covers this ("+cov.from+")",',
         'evidence:c.name+" covers this ("+cov.from+")"+(c.draft?" \\u00b7 draft, not yet reviewed":""),draft:!!c.draft,'),
    ]
    for old, new in pairs:
        n = t.count(old)
        assert n == 1, f"credential_drafts: {n} matches for: {old[:80]}"
        t = t.replace(old, new)
    p.write_text(t, encoding="utf-8")
