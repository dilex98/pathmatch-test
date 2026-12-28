"""posting_check_gemini.py - Gemini checks what the PathMatch AI inference agent found in each public career-page posting (Dec 28).

The prompt, the model and one posting per request are those of the Dec 28 test (tools/posting_test_gemini.py --check), where this took right
skills from 65% to 82%. Sends public postings only, contact lines removed (tools/posting_check_build.cjs). Never a CV.
Resumable: a posting whose text was already checked is never sent again. Stops cleanly when the free daily allowance is used up.
Answers: posting-check/checks.jsonl, one line per posting text: {"k": text key, "ids": [...], "drop": [...], "add": [[skill, level, quote]]}
"""
import argparse, json, os, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import label_sentences as L
import posting_test_gemini as G


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pool", default="pool.jsonl"); ap.add_argument("--out", default="posting-check/checks.jsonl")
    ap.add_argument("--model", default="gemini-3.1-flash-lite"); ap.add_argument("--pause", type=float, default=2.5)
    ap.add_argument("--max-minutes", type=float, default=80)
    a = ap.parse_args(); out = Path(a.out)
    d = json.loads(Path("ai-after/skills.json").read_text(encoding="utf-8"))
    names = {s["n"] for s in L.teachable(d)}; look = L.dictionary_lookup(d)
    done = {json.loads(x)["k"] for x in out.open(encoding="utf-8")} if out.exists() else set()
    rows = [json.loads(x) for x in open(a.pool, encoding="utf-8")]; todo = [r for r in rows if r["key"] not in done]
    print(f"{len(rows)} postings; {len(rows) - len(todo)} already checked", flush=True)
    key = os.environ.get("GEMINI_LABEL_KEY", "").strip()
    if not key: print("no key"); return 1
    head = G.CHECK + "\n\nSKILLS:\n" + " | ".join(sorted(names)) + "\n\nPOSTINGS:\n"
    t0, n, bad, tok, stop = time.time(), 0, 0, 0, Path("quota.flag")
    if stop.exists(): print("allowance already used up in this run"); return 0
    for r in todo:
        if time.time() - t0 > a.max_minutes * 60: print("time is up for this step"); break
        mine = [s["n"] for s in r["skills"]]
        p = head + f"id: {r['id']}\ntitle: {r['title']}\nFOUND: " + " | ".join(mine) + "\n" + "\n".join(f"[{i}] {l}" for i, l in enumerate(r["lines"]))
        try:
            _, ans, u = L.ask(key, [a.model], p, lambda m: print(m, flush=True))
        except L.Quota as e: print("stopped:", e); stop.write_text("1"); break
        except (L.Unreadable, RuntimeError) as e:
            bad += 1; print("  not checked:", r["id"], str(e)[:120], flush=True)
            if bad > 25 and bad > n: print("too many failures, stopping"); break
            continue
        items = ans.get("items") if isinstance(ans, dict) else ans
        x = next((y for y in items or [] if isinstance(y, dict)), None)
        if not x: bad += 1; continue
        v = {str(y.get("n")): y.get("keep") for y in x.get("found") or [] if isinstance(y, dict)}
        if mine and sum(m in v for m in mine) < 0.8 * len(mine): bad += 1; continue            # an incomplete answer is asked again another day
        add, _ = G.check(r, {"skills": x.get("add")}, names, look)
        with out.open("a", encoding="utf-8") as f:
            f.write(json.dumps({"k": r["key"], "ids": [r["id"]] + r["same"], "drop": [m for m in mine if v.get(m) is False],
                                "add": [[z["n"], str(z.get("level") or "").strip(), str(z["quote"])[:80]] for z in add if z["n"] not in mine]}, ensure_ascii=False, separators=(",", ":")) + "\n")
        n += 1; tok += u.get("promptTokenCount", 0)
        if n % 100 == 0: print(f"  {n} checked, {time.time() - t0:.0f} s, {tok} tokens", flush=True)
        time.sleep(a.pause)
    print(f"{n} checked in this step, {bad} not; {tok} tokens; {time.time() - t0:.0f} s"); return 0


if __name__ == "__main__": sys.exit(main())
