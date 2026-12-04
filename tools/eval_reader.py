"""eval_reader.py - compare trained readers fairly: all of them on the SAME held-out employers (the test 10% of the
current labels), whatever data each was trained on. A reader trained on the 20,000-sentence labels is scored on the
40,000-sentence test set too, so old and new numbers mean the same thing.

Usage: python3 tools/eval_reader.py [--target=0.83] name=path/skill_reader.json [name=path ...]
  --target: re-pick each reader's cut on the VALIDATION employers for that precision (never on the test), so readers
  are compared at the same accuracy.
Prints, per reader: posting sentences (precision / recall), CV-style lines, and skills the dictionary misses.
Note: a reader trained on the 20,000 labels may have seen some test sentences in its own training only if the employer
split changed; it does not (the split is by employer hash), so the comparison is fair.
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_reader import agreed, pieces, prf, side  # noqa: E402


def load(path, cut=None):
    m = json.load(open(path, encoding="utf-8"))
    sk = [(s["n"], s["b"], s["w"]) for s in m["skills"]]

    def probs(text):
        v = {p: m["clues"][p] for p in pieces(text) if p in m["clues"]}
        n = math.sqrt(sum(x * x for x in v.values())) or 1.0
        return {name: 1 / (1 + math.exp(-(b + sum(wt * v[c] / n for c, wt in w.items() if c in v)))) for name, b, w in sk}

    c0 = m["cut"] if cut is None else cut

    def read(text, c=None):
        c = c0 if c is None else c
        return {k for k, p in probs(text).items() if p >= c}
    read.probs = probs
    read.cut = c0
    return read, len(sk)


def cut_for(read, rows, target):
    """the lowest cut whose precision on these rows (VALIDATION employers) reaches the target"""
    P = [read.probs(d["text"]) for d in rows]
    gold = [set(d["skills"]) for d in rows]
    for c in [x / 1000 for x in range(300, 996, 5)]:
        m = prf([{k for k, p in q.items() if p >= c} for q in P], gold)
        if m["said"] >= 30 and m["precision"] >= target:
            return c
    return 0.995


def main():
    data = agreed(Path("."))
    test = [d for d in data if side(d["emp"]) == "test"]
    valid = [d for d in data if side(d["emp"]) == "valid"]
    target = None
    args = sys.argv[1:]
    if args and args[0].startswith("--target="):
        target = float(args[0].split("=")[1]); args = args[1:]
    cv = [d for d in test if d["cvs"]]
    print(f"test: {len(test)} posting sentences, {len(cv)} CV-style lines (held-out employers)")
    for arg in args:
        name, path = arg.split("=", 1)
        read, n = load(path)
        if target:
            read, n = load(path, cut_for(read, valid, target))
            name += f" (cut {read.cut})"
        pred = [read(d["text"]) for d in test]
        gold = [set(d["skills"]) for d in test]
        s = prf(pred, gold)
        dic = [set(d["dict"]) for d in test]
        np_ = [p - d for p, d in zip(pred, dic)]
        ng = [g - d for g, d in zip(gold, dic)]
        right = sum(len(p & g) for p, g in zip(np_, ng)); said = sum(map(len, np_))
        c = prf([read(d["cvs"][0]) for d in cv], [set(d["skills"]) for d in cv])
        print(f"{name:22} skills {n:4}  sentences P {s['precision']:.3f} R {s['recall']:.3f}  |  CV lines P {c['precision']:.3f} R {c['recall']:.3f}"
              f"  |  beyond the dictionary: {right} right of {said} ({right / max(1, said):.3f})")


if __name__ == "__main__":
    main()
