"""posting_test_gemini.py - test: Gemini reads the WHOLE posting (Dec 28).

Sends only posting-test/sample.jsonl: public postings from employer career pages, contact lines removed. Never a CV.
Every skill must be a name of our list and quote words that are really on the line it cites; anything else is dropped and counted.
Usage: python3 tools/posting_test_gemini.py --model gemini-3.5-flash-lite --out posting-test/g35lite.jsonl   (key: GEMINI_LABEL_KEY)
"""
import argparse, json, os, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import label_sentences as L
L.MAX_OUT = 32768

RULES = """You read whole public Canadian job postings (English or French) for a job-matching tool.
FIRST read the entire posting to understand what kind of job it is. THEN list what the person hired does or must have.
Use the whole posting to decide what a word means: "vendor" in a shop posting is a salesperson's world, in an IT posting a supplier.
For each posting give:
- "job": the kind of job in 3 to 8 English words.
- "skills": 5 to 25 hard skills or know-how the person USES or MUST HAVE, most important first. "n" must be a name from SKILLS, spelled
  exactly as listed. If two names mean the same thing, give only the closest one. Leave out: company description, benefits, equal-opportunity
  text, how to apply, tools of the hiring process, general traits (communication, teamwork, motivation), and anything only loosely related.
  When unsure, leave it out: a missing skill costs less than a wrong one.
  "line": the number of the line that proves it. "quote": 1 to 8 words copied exactly from that line.
  "level": "required" (asked for as a condition), "task" (part of the work) or "asset" (preferred, nice to have).
- "years": the minimum years of experience required, as a number, or null when none is stated. "years_line": its line number or null.
- "education": the LOWEST level that is required: "none", "high school", "college", "bachelor", "master" or "doctorate"; "none" when only preferred or not
  stated. "fields": the fields of study named for it, in English. "education_line": its line number or null.
- "licences": certificates, licences or memberships that are mandatory, as written, each {"n","line"}. Only mandatory ones.
Answer with JSON only: {"items":[{"id","job","skills":[{"n","line","quote","level"}],"years","years_line","education","fields","education_line","licences"}]}, one item per posting."""


CHECK = """You check the skills a program found in public Canadian job postings (English or French) for a job-matching tool.
FIRST read the whole posting to understand what kind of job it is. THEN judge every skill of its FOUND list, one by one, using the whole posting:
- keep = true when the person hired really uses this skill or must have it (or it is a stated asset);
- keep = false when the word is used in another sense, belongs to the company description, benefits, another team, a degree list or how to apply,
  is only loosely related, or is a personal trait.
Do not remove a skill only because it is minor or because another one is close to it: a real one stays.
THEN go through the posting line by line and add the hard skills that are clearly asked for or used and are missing from FOUND. "n" must be a name
from SKILLS, spelled exactly as listed, with "line" (the line number), "quote" (1 to 8 words copied exactly from that line). When unsure, do not add.
For kept and added skills give "level": "required", "task" or "asset".
Answer with JSON only: {"items":[{"id","job":"kind of job in 3 to 8 English words","found":[{"n","keep":true,"level"}],"add":[{"n","line","quote","level"}]}]}.
"found" must hold every name of FOUND exactly once."""


def check(r, a, names, look):
    kept, drop = [], []
    for s in a.get("skills") or []:
        if not isinstance(s, dict): drop.append(["", "not an object"]); continue
        n, q = str(s.get("n", "")).strip(), L.fold(s.get("quote"))
        if n not in names:
            n2 = look.get(L.fold(n))
            if not n2: drop.append([n, "not in our list"]); continue
            n = n2
        try: i = int(s.get("line"))
        except (TypeError, ValueError): i = -1
        hit = [k for k in ([i] if 0 <= i < len(r["lines"]) else []) + list(range(len(r["lines"]))) if q and f" {q} " in f" {L.fold(r['lines'][k])} "]
        if not hit: drop.append([n, "quote not in the posting"]); continue
        if any(k["n"] == n for k in kept): continue
        kept.append({"n": n, "line": hit[0], "quote": s.get("quote"), "level": s.get("level")})
    return kept, drop


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--sample", default="posting-test/sample.jsonl"); ap.add_argument("--batch", type=int, default=4)
    ap.add_argument("--pause", type=float, default=8); ap.add_argument("--limit", type=int, default=0); ap.add_argument("--dry", action="store_true")
    ap.add_argument("--check", default="", help="file with our agent's finds: Gemini judges them and adds what is missing")
    a = ap.parse_args()
    ours = {x["id"]: x for x in map(json.loads, open(a.check, encoding="utf-8"))} if a.check else {}
    d = json.loads(Path("ai-after/skills.json").read_text(encoding="utf-8"))
    names = {s["n"] for s in L.teachable(d)}; look = L.dictionary_lookup(d)
    rows = [json.loads(x) for x in open(a.sample, encoding="utf-8")]
    if a.limit: rows = rows[:a.limit]
    out = Path(a.out); done = {json.loads(x)["id"] for x in out.open(encoding="utf-8")} if out.exists() else set()
    todo = [r for r in rows if r["id"] not in done]
    print(f"{len(names)} skill names; {len(todo)} postings to read with {a.model}", flush=True)
    key = os.environ.get("GEMINI_LABEL_KEY", "").strip(); used = {"in": 0, "out": 0}; t0 = time.time()
    if not a.dry and not key: print("no key"); return 1
    head = (CHECK if a.check else RULES) + "\n\nSKILLS:\n" + " | ".join(sorted(names)) + "\n\nPOSTINGS:\n"
    def run(b):
        p = head + "\n\n".join(f"id: {r['id']}\ntitle: {r['title']}\n" + ("FOUND: " + " | ".join(s["n"] for s in ours[r["id"]]["skills"]) + "\n" if a.check else "") + "\n".join(f"[{i}] {l}" for i, l in enumerate(r["lines"])) for r in b)
        if a.dry: print(len(p), "characters"); return
        try: _, ans, u = L.ask(key, [a.model], p, lambda m: print(m, flush=True))
        except L.Unreadable:
            if len(b) > 1:
                for r in b: run([r])
            else: print("  skipped", b[0]["id"])
            return
        used["in"] += u.get("promptTokenCount", 0); used["out"] += u.get("candidatesTokenCount", 0)
        items = {str(x.get("id")): x for x in (ans.get("items") if isinstance(ans, dict) else ans) or [] if isinstance(x, dict)}
        with out.open("a", encoding="utf-8") as f:
            for r in b:
                x = items.get(r["id"])
                if not x: print("  no answer for", r["id"]); continue
                if a.check:
                    v = {str(y.get("n")): y for y in x.get("found") or [] if isinstance(y, dict)}
                    add, dr = check(r, {"skills": x.get("add")}, names, look); mine = {s["n"] for s in ours[r["id"]]["skills"]}
                    f.write(json.dumps({"id": r["id"], "model": a.model, "job": x.get("job"), "keep": [n for n in mine if n in v and v[n].get("keep") is True], "drop": [n for n in mine if n in v and v[n].get("keep") is False],
                                        "unjudged": [n for n in mine if n not in v], "add": [z for z in add if z["n"] not in mine], "dropped": dr}, ensure_ascii=False) + "\n")
                    continue
                k, dr = check(r, x, names, look)
                f.write(json.dumps({"id": r["id"], "model": a.model, "job": x.get("job"), "skills": k, "dropped": dr, **{q: x.get(q) for q in ("years", "years_line", "education", "fields", "education_line", "licences")}}, ensure_ascii=False) + "\n")
    for i in range(0, len(todo), a.batch):
        try: run(todo[i:i + a.batch])
        except L.Quota as e: print("stopped:", e); break
        except RuntimeError as e: print("  batch failed:", str(e)[:200])
        if a.dry: break
        time.sleep(a.pause)
    print(f"tokens in {used['in']}, out {used['out']}; {time.time()-t0:.0f} s"); return 0


if __name__ == "__main__": sys.exit(main())
