"""posting_noise.py - A4: noise on the posting side, found with CV 4 (Nov 29). Called by add_ai_reader.py.

1. An e-mail address or a link is never a skill: "recruiting@ppg.com" was read as "Recruitment". They are blanked
   (same length, so every position stays right) before skills and phrases are looked for, on CVs and postings.
2. Half a sentence is not a skill to have: "safely operate powered", "occasionally lift", "Coordinate domestic",
   "documented according", "transportation environment" were Gaps on CV 4's first posting. A phrase is dropped when
   it ends on a word that cannot end a skill, starts with an adverb, or is a verb plus one word.
3. The posting table counts what the score counts (the I-24 rule): a dictionary skill read in the company / benefits
   part ("Integrity", "Diversity and inclusion") is listed but not counted; the score already left it out.
Each change is an exact replacement that must match once.
"""
from pathlib import Path

WEB_ADDR = r"""    /* e-mail addresses and links, blanked (same length, so every position stays right) before skills are looked for */
    const WEB_ADDR = /[^\s@]+@[^\s@]+\.[a-z]{2,}|https?:\/\/\S+|\bwww\.\S+/gi;
"""

FRAGMENTS = r"""    /* posting_noise.py: half a sentence is not a skill ("documented according", "transportation environment") */
    const FRAGMENT_LAST = new Set(("according accordingly powered rush rated domestic environment environments " +
      "including include includes involving such regarding per within across throughout toward towards upon " +
      "selon notamment incluant concernant").split(/\s+/));
    /* "production environment", "test environment": a place where software runs, a real thing to know */
    const TECH_ENV = new Set("production test testing development dev staging lab laboratory cloud cleanroom clean-room controlled virtual sandbox".split(" "));
    const LY_OK = new Set("supply assembly family early italy anomaly butterfly rally ally poly monopoly".split(" "));
    /* verbs only, never a word that is also a noun ("design reviews", "process control", "manage projects" stay) */
    const ACTION_VERB = new Set(("coordinate generate investigate ensure prioritize prioritise allocate provide perform conduct " +
      "assist operate create deliver organize organise identify implement analyze analyse evaluate assess " +
      "communicate collaborate participate contribute execute establish respond resolve verify validate").split(/\s+/));
"""

FRAGMENT_RULES = r"""      if (FIRST_BAD.has(w[0]) || LAST_BAD.has(w[w.length - 1])) return false;
      if (FRAGMENT_LAST.has(w[w.length - 1]) && !(w.length > 1 && TECH_ENV.has(w[w.length - 2]))) return false;
      /* an adverb first ("safely operate", "occasionally lift"): the rest is half a sentence */
      if (w[0].length > 4 && /ly$/.test(w[0]) && !LY_OK.has(w[0])) return false;
      /* a verb and one more word ("coordinate domestic", "coordinate rush"): what is being done is missing */
      if (w.length === 2 && ACTION_VERB.has(w[0])) return false;"""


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
        ("        const fm = foldMap(raw);\n        let line = fm.s;\n",
         "        const fm = foldMap(raw);\n        let line = fm.s.replace(WEB_ADDR, (x) => \" \".repeat(x.length));\n"),
        ("        const fm = foldMap(raw), line = fm.s;\n        for (const run of runsInLine(line, keptSpans(line))) {",
         "        const fm = foldMap(raw), line = fm.s.replace(WEB_ADDR, (x) => \" \".repeat(x.length));\n        for (const run of runsInLine(line, keptSpans(line))) {"),
        ("    function find(text, cv) {", WEB_ADDR + "    function find(text, cv) {"),
        ("      if (FIRST_BAD.has(w[0]) || LAST_BAD.has(w[w.length - 1])) return false;", FRAGMENT_RULES),
        ("    function usefulKw(code) {", FRAGMENTS + "    function usefulKw(code) {"),
    ])
    patch(site / "index.html", [
        ('counted:!/\\b(degrees|diplomas)\\b/i.test(n)/* I-24: a degree entry is scored under Education */,',
         'counted:!/\\b(degrees|diplomas)\\b/i.test(n)/* I-24: a degree entry is scored under Education */'
         '&&(e.first<tl||DICT.tagOf(e,secs)!=="About")/* posting_noise.py: the score leaves the company part out */,'),
    ])
