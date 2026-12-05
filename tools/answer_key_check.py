"""answer_key_check.py - a retrained reader against the 200 lines a person checked by hand (answer_key/).

For each line, what the reader finds now is compared with the person's verdicts on the earlier reader's finds:
  judged right  -> still found? (kept) / no longer found (lost)
  judged wrong  -> still found (mistake kept) / no longer found (mistake gone)
  never judged  -> a new find: listed, so a person can judge it
and the skills the person said were MISSED: found now?
Usage: python3 tools/answer_key_check.py <reader skill_reader.json> [--level auto|confirm] [--list]
"""
import argparse
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_reader import pieces  # noqa: E402


def load(path):
    m = json.load(open(path, encoding="utf-8"))

    def read(text):
        v = {p: m["clues"][p] for p in pieces(text) if p in m["clues"]}
        n = math.sqrt(sum(x * x for x in v.values())) or 1.0
        return {s["n"] for s in m["skills"]
                if 1 / (1 + math.exp(-(s["b"] + sum(w * v[c] / n for c, w in s["w"].items() if c in v)))) >= m["cut"]}
    return read


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("reader", nargs="?", default="")
    ap.add_argument("--level", default="auto", help="auto = the strict reader's judged finds; confirm = the bold reader's")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--pred", help="instead of a reader: predictions per line from tools/meaning_engine.py "
                                   "(answer_key_predictions.json) and the name of the version, e.g. file.json:proto@0.7")
    a = ap.parse_args()
    if a.pred:
        f, ver_name = a.pred.rsplit(":", 1)
        P = json.load(open(f, encoding="utf-8"))[ver_name]
        read = None
    else:
        read = load(a.reader)
    draft = json.load(open("answer_key/draft.json", encoding="utf-8"))
    ver = json.load(open("answer_key/verdicts.json", encoding="utf-8"))
    tags, missed = ver["tags"], ver["missed"]
    kept = lost = wrong_kept = wrong_gone = 0
    new, miss_found, miss_total = [], [], 0
    for r in draft:
        now = set(P.get(str(r["n"]), [])) if a.pred else read(r["line"])
        judged = {s["n"]: tags.get(s["tag"]) for s in r["skills"] if (s["level"] == a.level or a.level == "any")}
        others = {s["n"] for s in r["skills"]}
        for n, v in judged.items():
            if v == "right":
                kept += n in now; lost += n not in now
            elif v == "wrong":
                wrong_kept += n in now; wrong_gone += n not in now
        for n in now - others:
            new.append((r["n"], n, r["line"]))
        for m in missed.get(str(r["n"]), []):
            miss_total += 1
            if any(m.lower() in x.lower() or x.lower() in m.lower() for x in now):
                miss_found.append((r["n"], m, [x for x in now if m.lower() in x.lower() or x.lower() in m.lower()]))
    print(f"judged right: {kept} still found, {lost} no longer found")
    print(f"judged wrong: {wrong_kept} still found, {wrong_gone} gone")
    print(f"new finds, never judged: {len(new)}")
    print(f"skills the person said were missed: {len(miss_found)} of {miss_total} found now (by name)")
    if a.list:
        for n, s, l in new:
            print(f"  NEW {n}: {s}  <=  {l[:110]}")


if __name__ == "__main__":
    main()
