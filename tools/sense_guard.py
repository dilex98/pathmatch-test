"""sense_guard.py - the dictionary stops reading a word in the sense that is usually wrong (improvement #2).

The list of (skill, word) pairs comes from two checks on public posting text:
  tools/sense_guard_gemini.json   sense_check.cjs: Gemini (2 of 3 votes) agreed with the trigger in <= 10% of >= 6 sentences
  tools/sense_guard_reader.json   sense_reader.cjs: our AI reader saw the skill in <= 5% of >= 15 sentences from >= 4 employers
A pair on the list no longer gives that skill: "dams" no longer gives Heavy civil construction, "defense" (des
interets) no longer gives Defence systems. The word still counts for any other skill, and every other spelling of the
skill still counts ("heavy civil", "tunnels"). KEEP lists pairs a person looked at and wants kept anyway.
Applied to a TEST copy by add_ai_reader.py: the list goes into skills.json ("sense_guard") and matcher.js skips those
spans, on the CV and on postings alike. Postings' stored keywords change only when they are read again
(tools/ai_postings.cjs).
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEEP = set()   # "skill|word" pairs to keep even though a check flagged them (none yet)


def pairs():
    """Gemini's list as it is. A reader-only flag is guarded only when Gemini also disagreed on the same pair (>= 3
    sentences, <= 15% agreement): alone, the reader flags correct words it rarely saw ("espagnol" -> Spanish, "paye"
    -> Payroll). The rest are written to tools/sense_review.json for a person to look at."""
    out, review = {}, []
    gem = json.loads((ROOT / "tools" / "sense_guard_gemini.json").read_text(encoding="utf-8"))
    for r in gem:
        out.setdefault(r["skill"] + "|" + r["word"], r)
    seen = {}
    sp = ROOT / "tools" / "sense_seen_gemini.json"          # every pair Gemini judged (>= 3 sentences)
    if sp.exists():
        seen = {r["skill"] + "|" + r["word"]: r for r in json.loads(sp.read_text(encoding="utf-8"))}
    rp = ROOT / "tools" / "sense_guard_reader.json"
    for r in (json.loads(rp.read_text(encoding="utf-8")) if rp.exists() else []):
        k = r["skill"] + "|" + r["word"]
        g = seen.get(k)
        if g and g["fires"] >= 3 and g["agree"] <= 0.15:
            out.setdefault(k, dict(r, gemini=g["agree"]))
        elif k not in out:
            review.append(dict(r, gemini=(g or {}).get("agree")))
    (ROOT / "tools" / "sense_review.json").write_text(
        json.dumps(review, ensure_ascii=False, separators=(",", ":")).replace("},{", "},\n{"), encoding="utf-8")
    return {k: v for k, v in out.items() if k not in KEEP}


def apply(site):
    site = Path(site)
    sp = site / "skills.json"
    d = json.loads(sp.read_text(encoding="utf-8"))
    names = {s["n"] for s in d["skills"]}
    g = pairs()
    assert all(k.split("|")[0] in names for k in g), "sense_guard: a skill on the list is not in the dictionary"
    d["sense_guard"] = sorted(g)
    sp.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    mp = site / "matcher.js"
    t = mp.read_text(encoding="utf-8")
    pairs_ = [
        ("    const skills = dict.skills.map(s => ({ name: s.n, source: s.s, re: pattern(s.a, noPlural) }));",
         "    const skills = dict.skills.map(s => ({ name: s.n, source: s.s, re: pattern(s.a, noPlural) }));\n"
         "    /* words read in the wrong sense for one skill (tools/sense_guard.py): \"skill|word\", the word folded */\n"
         "    /* the word is compared without accents and without a plural s, so \"restorations\" is \"restoration\" */\n"
         "    const gfold = (x) => String(x).toLowerCase().normalize(\"NFD\").replace(/[\\u0300-\\u036f]/g, \"\").replace(/\\s+/g, \" \").trim().replace(/(?<=[a-z]{3})s$/, \"\");\n"
         "    const SENSE_GUARD = new Set((dict.sense_guard || []).map((k) => { const i = k.indexOf(\"|\"); return k.slice(0, i + 1) + gfold(k.slice(i + 1)); }));"),
        ("            const a = m.index + m[1].length, b = m.index + m[0].length;\n"
         "            (spans[s.name] = spans[s.name] || []).push([a, b]);",
         "            const a = m.index + m[1].length, b = m.index + m[0].length;\n"
         "            if (SENSE_GUARD.size && SENSE_GUARD.has(s.name + \"|\" + gfold(raw.slice(toStart(fm, a), toEnd(fm, b))))) continue;\n"
         "            (spans[s.name] = spans[s.name] || []).push([a, b]);"),
    ]
    for old, new in pairs_:
        n = t.count(old)
        assert n == 1, f"sense_guard: {n} matches for {old[:70]}"
        t = t.replace(old, new)
    mp.write_text(t, encoding="utf-8")
    return len(g)
