"""checks_patch.py - uses Gemini's checks of the postings (posting-check/checks.jsonl) on the page. Called by add_ai_reader.py.
A posting's checks travel with it in jobs.json: ck = {"d": [skills removed], "a": [[skill added, words that prove it]]}
(written by tools/posting_check_apply.cjs, which also reads the stored keywords again). The score reads the stored keywords and the card's
table reads the text: both go through applyCheck() in matcher.js, so they always agree. A posting without ck is read as before."""
from pathlib import Path

EDITS = {
"matcher.js": [
    ("    function profile(title, body, max) {", """    /* Gemini's check of a posting (checks_patch.py): wrong skills out, missing ones in, each with the words that prove it */
    function applyCheck(job, text, ck) {
      if (!ck) return job;
      const nl = text.indexOf("\\n"), body = nl < 0 ? "" : text.slice(nl);      /* the proof must be in the text: quoting the title proves nothing */
      for (const n of ck.d || []) delete job[n];
      for (const [n, q] of ck.a || []) {
        if (job[n]) continue;
        const words = String(q).split(/[^\\p{L}\\p{N}+#]+/u).filter(Boolean);
        if (!words.length) continue;
        const m = new RegExp(words.map((w) => w.replace(/[+]/g, "\\\\+")).join("[^\\\\p{L}\\\\p{N}\\\\n]+"), "iu").exec(body);
        if (!m) continue;
        const a = nl + m.index, b = a + m[0].length, ls = text.lastIndexOf("\\n", a) + 1, e = text.indexOf("\\n", b), le = e < 0 ? text.length : e;
        job[n] = { first: a, count: 1, spans: [[a, b]], line: fold(text.slice(ls, le)), ai: true, gem: true };
      }
      return job;
    }
    function profile(title, body, max, ck) {"""),
    ("      const job = find(text), secs = sections(text), rows = [];", "      const job = applyCheck(find(text), text, ck), secs = sections(text), rows = [];"),
    ("    return { setReader, profile,", "    return { setReader, applyCheck, profile,"),
],
"index.html": [
    ("  const p=DICT.profile(j.title,bodyOf(j),40);", "  const p=DICT.profile(j.title,bodyOf(j),40,j.ck);"),
    ("  const job=DICT.find(text),r=DICT.report(text,cvf,job)", "  const job=DICT.applyCheck(DICT.find(text),text,j.ck),r=DICT.report(text,cvf,job)"),
    ('(x.e.ai?` <i class="note">· read by our AI</i>`:"")', '(x.e.gem?` <i class="note">· added by Gemini\\u2019s check</i>`:x.e.ai?` <i class="note">· read by our AI</i>`:"")'),
    ("mh:x.mh||null,", "mh:x.mh||null,ck:x.ck||null,"),
],
}


def apply(site):
    for name, edits in EDITS.items():
        p = Path(site) / name; t = p.read_text(encoding="utf-8")
        for old, new in edits:
            assert t.count(old) == 1, f"checks: {t.count(old)} matches in {name} for {old[:80]}"
            t = t.replace(old, new)
        p.write_text(t, encoding="utf-8")


if __name__ == "__main__":
    import sys
    apply(sys.argv[1])
