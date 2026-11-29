"""posting_ai.py - B: the AI reads the postings too, so both sides speak the same skill names. Called by add_ai_reader.py.

Why (sample CV 4, Nov 29): the AI turned a CV sentence about shipping with suppliers into "Logistics
coordination", but the PPG posting says "Generate tracking information and provide shipment status updates", which
the dictionary reads as loose phrases only. The CV's find earned nothing. Read by the same AI, that posting gives
"Logistics coordination" too.

How: the matcher reads a posting with the dictionary as before; then each sentence of 5 words or more goes through
the STRICT reader, and a skill the dictionary did not find in the posting is added, marked ai: true, with the
sentence as its evidence. Because this happens inside find(), everything that reads a posting sees the same thing:
the stored keywords (tools/ai_postings.cjs runs profile() on every posting), the score, the card, and the table.
A CV is never read this way here (the CV side has its own block, with proof and the "please confirm" level).
"""
from pathlib import Path

HOOK_DECL = r"""    /* posting_ai.py: the AI skill reader, for postings only (setReader). fn(sentence) -> [skill names] */
    let READER = null;
    function setReader(fn) { READER = typeof fn === "function" ? fn : null; }
    const AI_SENT = /[^.!?;•]+[.!?;]*/g;
    /* what the employer offers, or how to apply, is not a skill the job asks for ("discounts on insurance",
       "no recruiters or agencies", "un logement le temps de vous installer"): the reader was never taught on these */
    /* a sentence that says what is NOT needed, or what will be given ("does not manage portfolios", "no sales
       experience, no problem", "full training will be provided") asks for no skill */
    const AI_NOT = /\b(?:does not|do not|is not|are not|not required|not necessary|no (?:prior |previous )?(?:experience|problem)|will be provided|is provided|are provided|willing to work|availability|disponibilite|reporting (?:directly )?to|reports (?:directly )?to|opportunit(?:y|ies) for|opportunites de|career growth|hours per week|heures par semaine|per week|par semaine|sera fournie?|n est pas|ne sont pas|aucune experience)\b/;
    /* skills whose name means something else in the dictionary, or that fire on slogans ("Your influence makes a
       difference", "The secret to our success?"), found in a 40-posting sample on Nov 29: never read from a posting */
    const AI_POST_NEVER = new Set(["Networking", "Customer success", "Persuasion and influence"]);
    const AI_OFFER = /\b(?:insurance|benefits?|compensation|salary|salaire|wages?|pay(?:ed)?|vacation|pto|paid time|pension|rrsp|rpp|dental|discounts?|perks|bonus(?:es)?|housing|logement|assurances?|avantages?|remuneration|conges?|vacances|recruit(?:er|ers|ing|ment)|agenc(?:y|ies)|equal opportunity|accommodations?|accommodement|apply|postuler|candidature|we offer|nous offrons|join us|joignez|why join|what we offer)\b/i;
    function readSentences(raw, lineStart, out, lineNames) {
      AI_SENT.lastIndex = 0;
      let m;
      while ((m = AI_SENT.exec(raw))) {
        const lead = m[0].length - m[0].replace(/^\s+/, "").length;
        const s = m[0].trim();
        if (s.split(/\s+/).length < 5 || /:\s*$/.test(s)) continue;   /* a heading ("Ventes et coordination interne :") */
        const clean = s.replace(WEB_ADDR, " ");
        if (AI_OFFER.test(fold(clean)) || AI_NOT.test(fold(clean))) continue;
        for (const n of READER(clean)) {
          if (out[n] || lineNames.includes(n) || AI_POST_NEVER.has(n)) continue;
          /* never an echo of the dictionary: a name that holds a skill of two words or more read in the same line */
          const flat = (x) => fold(x).replace(/[^a-z0-9+#]+/g, " ").trim(), fn = " " + flat(n) + " ";
          if (lineNames.some((k) => flat(k).includes(" ") && fn.includes(" " + flat(k) + " "))) continue;
          /* nor the same idea under another name: every word stem of the AI's name is already in a dictionary skill read in
             the same line ("Work organization" next to "Organizational skills"); "Workflow automation" next to "Automation"
             adds an idea and stays */
          const stems = (x) => flat(x).split(" ").filter((w) => w.length >= 6).map((w) => w.slice(0, 6));
          const mine = stems(n);
          if (mine.length && lineNames.some((k) => { const ks = stems(k); return mine.every((s) => ks.includes(s)); })) continue;
          const a = lineStart + m.index + lead, b = a + s.length;
          out[n] = { first: a, count: 1, spans: [[a, b]], line: fold(raw), ai: true,
            evidence: s.length > 160 ? s.slice(0, 157) + "…" : s };
        }
      }
    }
    function find(text, cv) {"""

HOOK_CALL_OLD = """          entry.count += own.length;
          entry.spans.push(...real);
        }
      }
      return out;
    }"""
HOOK_CALL_NEW = """          entry.count += own.length;
          entry.spans.push(...real);
        }
        if (READER && !cv) readSentences(raw, lineStart, out, Object.keys(spans));
      }
      return out;
    }"""


PROFILE_OLD = """      for (const n in job) {
        const e = job[n];
        const t = TAGCODE[e.first < tl ? "Title" : tagOf(e, secs)];
        kt++;"""
PROFILE_NEW = """      for (const n in job) {
        const e = job[n];
        const t = TAGCODE[e.first < tl ? "Title" : tagOf(e, secs)];
        /* posting_ai.py: an AI find counts only in the parts a posting asks for (requirements, tasks, preferred) */
        if (e.ai && t !== "R" && t !== "K" && t !== "P") continue;
        kt++;"""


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
        ("    function find(text, cv) {", HOOK_DECL),
        (HOOK_CALL_OLD, HOOK_CALL_NEW),
        ("    return { profile, cleanTitle,", "    return { setReader, profile, cleanTitle,"),
        (PROFILE_OLD, PROFILE_NEW),
    ])
    patch(site / "index.html", [
        # the strict reader reads postings as soon as it is loaded; the cards already read are read again
        ('if(rs.ok&&typeof Reader!=="undefined"){AI.strict=Reader.load(await rs.json());',
         'if(rs.ok&&typeof Reader!=="undefined"){AI.strict=Reader.load(await rs.json());'
         'DICT.setReader(s=>AI.strict.read(s).map(x=>x.n));JOBS.forEach(j=>{delete j._map;});'),
        # the table shows the same AI finds the score counts, and no other
        ('const rows=Object.keys(job).map(n=>{',
         'const rows=Object.keys(job).filter(n=>!job[n].ai||(job[n].first>=tl&&["Required","Task","Preferred"].includes(DICT.tagOf(job[n],secs)))).map(n=>{'),
        # the table says which posting keywords the AI read
        ('const inPost=snip(m.text,x.e.spans[0])+(x.e.count>1?` <i class="note">×${x.e.count}</i>`:"");',
         'const inPost=snip(m.text,x.e.spans[0])+(x.e.count>1?` <i class="note">×${x.e.count}</i>`:"")'
         '+(x.e.ai?` <i class="note">· read by our AI</i>`:"");'),
    ])
