"""heading_fix.py - "ll bring" (Dilex, Dec 4, GitLab "Ecosystem Operations Specialist"). Called by add_ai_reader.py.

1. The phrase cutter split "you'll" at the apostrophe: "you" is a filler word, but the leftover "ll" was kept and glued
   to the next word, making the phrase "ll bring". Now the end of a contraction ("ll", "re", "ve", "s", "t", "d", "m"
   after an apostrophe) never belongs to a phrase.
2. The heading "What you'll bring" was not known (only "What you bring"), so it was read as a sentence and the
   requirements under it kept the tag of the part before ("Task"). And "What You Will Bring" was read as Task, because
   the Task list held "what you will". Now: what you'll bring / need / have, who you are, what we're looking for ->
   Required; "what you will" -> Task only for do / be doing / work on.
3. The card showed the job title as a red cross, though title words earn nothing (weight 0) and the count above the
   chips leaves them out. The chips and the colour bar now show the keywords the score counts, the same as the count.
Each change is an exact replacement that must match once.
"""
from pathlib import Path


def apply(site):
    site = Path(site)

    def patch(path, pairs):
        t = path.read_text(encoding="utf-8")
        for old, new in pairs:
            n = t.count(old)
            assert n == 1, f"{path.name}: {n} matches for: {old[:90]}"
            t = t.replace(old, new)
        path.write_text(t, encoding="utf-8")

    patch(site / "matcher.js", [
        # 2. headings
        ("|ce que vous ferez|what you will|", "|ce que vous ferez|what you will (?:do|be doing|work on)|"),
        ("|what you bring|", "|what you bring|what you.ll bring|what you will bring|what you.ll need|what you will need|"
         "what you.ll have|you.ll have|you will have|who you are|what we.re looking for|what we are looking for|"),
        # 1. the end of a contraction is never part of a phrase
        ("        if (t.length < 2 || stop.has(t) || covered.some(([x, y]) => x <= a && b <= y) ||",
         "        const tail = a > 0 && line[a - 1] === \"'\" && CONTRACTION.test(t);   /* you'll -> \"ll\" (heading_fix.py) */\n"
         "        if (tail || t.length < 2 || stop.has(t) || covered.some(([x, y]) => x <= a && b <= y) ||"),
        ("    function runsInLine(line, covered) {",
         "    const CONTRACTION = /^(?:ll|re|ve|s|t|d|m)$/;\n    function runsInLine(line, covered) {"),
        # and a phrase stored before this fix ("re excited", "ll love") is never a keyword either
        ("      if (FRAGMENT_LAST.has(w[w.length - 1])",
         "      if (/^(?:ll|re|ve|s|t|d|m)$/.test(w[0]) || /^(?:ll|re|ve)$/.test(w[w.length - 1])) return false;   /* heading_fix.py */\n"
         "      if (FRAGMENT_LAST.has(w[w.length - 1])"),
    ])
    patch(site / "index.html", [
        # 3. the chips and the colour bar: the keywords the score counts
        ("  const chips=rows.slice(0,MAX).map(x=>{",
         "  /* heading_fix.py: only what the score counts (a title word earns nothing and is not shown as a Gap) */\n"
         "  const counted=rows.filter(x=>Scoring.weight(x)>0||x.cred);\n"
         "  const chips=counted.slice(0,MAX).map(x=>{"),
        ("  const more=rows.length-MAX;", "  const more=counted.length-MAX;"),
        ('  const cbar=["M","R","G"].map(st=>rows.filter(x=>x.st===st)', '  const cbar=["M","R","G"].map(st=>counted.filter(x=>x.st===st)'),
    ])
