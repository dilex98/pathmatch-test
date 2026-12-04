"""family_links.py - a specific skill and its broad family count as Close (half), in both directions. Called by add_ai_reader.py.

Why (Dilex, Dec 4): the AI finds specific skills on a CV ("Logistics coordination"), while postings mostly ask for the
broad one ("Logistics"); and the other way round, a posting asks "Advanced Excel" from a CV that says "Excel". Before,
both were a Gap. Now the posting's skill is Close, with the link shown: post "Logistics" ~ CV "Logistics coordination"
(same family). Half credit, never a Match: a specific skill is part of the broad one, not all of it, and an AI find can
be wrong.

Family: the broad name, word for word and in order (a plural counts as the singular), sits inside the specific name, and
the specific name has more words: "Logistics" in "Logistics coordination", "Health and safety" in "Environmental, health and
safety software". Left out, from a list of all 592 such pairs in the dictionary (Dec 4): broad names too vague to mean
anything ("Management", 120 pairs; "Planning", 30; "Operations"...), names whose other meaning differs ("Languages" in
"Compilers and languages"), and specific names that are a law or a credential ("Banking and finance law",
"Six Sigma certifications bodies"): knowing the law, or holding the paper, is not doing the work.
The pairs are worked out once per dictionary (they do not depend on the CV), so scoring stays fast.
"""
from pathlib import Path

DECL = r"""    /* ---- family_links.py: a specific skill and its broad family are Close (half), in both directions ---- */
    const FAM_SKIP_BROAD = new Set(["management", "planning", "operation", "language", "other language", "monitoring", "evaluation",
      "design system", "coordinating", "administration", "support", "service", "design", "analysi", "development", "system"]);
    const FAM_SKIP_SPEC = /\b(?:law|legal|certification|certificate|licence|license|bodie|designation|degree|diploma)\b/;
    let FAM = null;
    function famNorm(n) {
      return " " + fold(n).replace(/[^a-z0-9+#]+/g, " ").trim().split(" ")
        .map((w) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w)).join(" ") + " ";
    }
    function families() {
      if (FAM) return FAM;
      FAM = new Map();
      const all = dict.skills.map((s) => [s.n, famNorm(s.n)]);
      for (const [b, nb] of all) {
        if (FAM_SKIP_BROAD.has(nb.trim()) || nb.trim().length < 3) continue;
        for (const [s, ns] of all) {
          if (s === b || ns.length <= nb.length || !ns.includes(nb) || FAM_SKIP_SPEC.test(ns)) continue;
          /* b is the broad one, s the specific one: a posting asking for either may be met, half, by the other */
          if (!FAM.has(b)) FAM.set(b, []);
          if (!FAM.has(s)) FAM.set(s, []);
          FAM.get(b).push([s, "spec"]);   /* the CV holds the specific one */
          FAM.get(s).push([b, "broad"]);  /* the CV holds the broad one */
        }
      }
      return FAM;
    }
    function report(jobText, cvFound, jobFound) {"""

LINKS_OLD = """      const linked = new Set(links.map(l => l.job));
      const total = jobNames.length;"""
LINKS_NEW = """      /* family_links.py: the same family, half, where nothing else links the posting's skill */
      {
        const fam = families(), has = new Set(links.map((l) => l.job));
        for (const m of missing) {
          if (has.has(m)) continue;
          for (const [c, dir] of fam.get(m) || []) {
            if (!cvFound[c]) continue;
            links.push({ job: m, cv: c, kind: "family", label: "same family",
              why: dir === "spec" ? "your CV\\u2019s \\u201c" + c + "\\u201d is a specific kind of \\u201c" + m + "\\u201d"
                                  : "\\u201c" + m + "\\u201d is a specific kind of your CV\\u2019s \\u201c" + c + "\\u201d" });
            break;
          }
        }
      }
      const linked = new Set(links.map(l => l.job));
      const total = jobNames.length;"""


def apply(site):
    p = Path(site) / "matcher.js"
    t = p.read_text(encoding="utf-8")
    for old, new in [("    function report(jobText, cvFound, jobFound) {", DECL), (LINKS_OLD, LINKS_NEW)]:
        n = t.count(old)
        assert n == 1, f"matcher.js: {n} matches for: {old[:80]}"
        t = t.replace(old, new)
    p.write_text(t, encoding="utf-8")
