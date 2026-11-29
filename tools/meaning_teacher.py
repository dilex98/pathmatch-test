"""meaning_teacher.py - C: a model that understands meaning teaches our small reader more ways to say each skill.

Why (sample CVs, Nov 29): our reader learned WORDS, not meaning. a sentence about setting stock levels from demand gave
Demand forecasting 0.15; the PPG posting's "shipment status updates" gave nothing. It saw each skill in a few dozen
sentences only, so it knows few of the ways people say it.

What this does, on GitHub's free machines (the model is too big for a phone: ~118 MB, so it never goes on the site):
  1. Reads every labelled sentence and 200,000 more posting sentences with multilingual-e5-small, a public model
     trained on pairs of sentences that mean the same thing (English and French).
  2. Learns each skill on top of that meaning (one small yes/no model per skill), from the same Gemini labels
     (2 of 3 votes) and the same employer split as tools/train_reader.py, and tests it on the employers held out.
     This is the "upper bound": what a meaning model would do if it could run on the site.
  3. Labels the unlabelled posting sentences of TRAINING employers only, keeping a skill only when the meaning model
     is very sure (a stricter cut than the site's, set on the validation employers). These "silver" labels let
     tools/train_reader.py --silver teach the small reader many more wordings.
Public posting sentences only. No CV is read, and nothing is sent anywhere: the model is downloaded and run here.

Run: python3 tools/meaning_teacher.py --pool pool.jsonl --out labels-silver
"""
import argparse
import hashlib
import json
import sys
import time
from collections import Counter
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_reader import agreed, prf, side  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pool", default="pool.jsonl")
    ap.add_argument("--root", default=".")
    ap.add_argument("--out", default="labels-silver")
    ap.add_argument("--model", default="intfloat/multilingual-e5-small")
    ap.add_argument("--pool-max", type=int, default=200000)
    ap.add_argument("--min-examples", type=int, default=8)
    ap.add_argument("--target", type=float, default=0.85, help="precision for the upper-bound test (as the site's reader)")
    ap.add_argument("--silver-target", type=float, default=0.92, help="precision for silver labels (stricter)")
    ap.add_argument("--C", nargs="*", type=float, default=[0.01, 0.02, 0.05], help="tried on the validation employers")
    ap.add_argument("--cache", default="e5_cache.npz")
    ap.add_argument("--exclude", nargs="*", default=["Monitoring", "Evaluation"])
    a = ap.parse_args()
    t0 = time.time()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    from sentence_transformers import SentenceTransformer
    from sklearn.linear_model import LogisticRegression

    data = agreed(Path(a.root))
    for d in data:
        d["side"] = side(d["emp"])
    train = [d for d in data if d["side"] == "train"]
    valid = [d for d in data if d["side"] == "valid"]
    test = [d for d in data if d["side"] == "test"]
    pos = Counter(s for d in train for s in d["skills"])
    skills = sorted(s for s, n in pos.items() if n >= a.min_examples and s not in set(a.exclude))
    print(f"labelled sentences {len(data)} (train {len(train)}, valid {len(valid)}, test {len(test)}); skills {len(skills)}", flush=True)

    model = SentenceTransformer(a.model, device="cpu")
    # e5 needs a prefix; both sides of this task are statements, so every text is a "query".
    # The readings are kept in a cache file between runs (reading 200,000 sentences is most of the time).
    cache_path = Path(a.cache)
    cache = {}
    if cache_path.exists():
        z = np.load(cache_path, allow_pickle=False)
        cache = dict(zip(z["keys"].tolist(), z["vecs"]))
        print(f"{len(cache)} readings from the cache", flush=True)
    key = lambda t: hashlib.sha1(t.encode("utf-8")).hexdigest()[:16]

    def enc(texts):
        todo = [t for t in dict.fromkeys(texts) if key(t) not in cache]
        for i in range(0, len(todo), 2048):
            part = todo[i:i + 2048]
            V = model.encode(["query: " + t for t in part], batch_size=128, normalize_embeddings=True,
                             show_progress_bar=False, convert_to_numpy=True).astype(np.float16)
            for t, v in zip(part, V):
                cache[key(t)] = v
        return np.stack([cache[key(t)] for t in texts]).astype(np.float32)

    docs, labels = [], []
    for d in train:
        for t in [d["text"]] + d["cvs"]:
            docs.append(t); labels.append(set(d["skills"]))
    X = enc(docs)
    print(f"embedded {len(docs)} training texts ({time.time() - t0:.0f} s)", flush=True)
    Xv = enc([d["text"] for d in valid])
    Xt = enc([d["text"] for d in test])
    cvt = [d for d in test if d["cvs"]]
    Xc = enc([d["cvs"][0] for d in cvt])
    print(f"embedded validation and test ({time.time() - t0:.0f} s)", flush=True)

    # The readings are unit-length vectors of small numbers; each is rescaled to mean 0 and spread 1 first (the first
    # run did not, and its models were never confident enough to pass the cut: 3% of skills found).
    mu, sd = X.mean(axis=0), X.std(axis=0) + 1e-6
    Z = lambda A: (A - mu) / sd
    Xs, Xvs = Z(X), Z(Xv)
    gold_v = [set(d["skills"]) for d in valid]

    def fit(C):
        W = np.zeros((X.shape[1], len(skills)), dtype=np.float32)
        b = np.zeros(len(skills), dtype=np.float32)
        for k, s in enumerate(skills):
            y = np.array([s in L for L in labels], dtype=int)
            m = LogisticRegression(C=C, max_iter=1000)
            m.fit(Xs, y)
            W[:, k] = m.coef_.ravel(); b[k] = m.intercept_[0]
        return W, b

    best = None
    for C in a.C:
        W, b = fit(C)
        Sv = 1 / (1 + np.exp(-(Xvs @ W + b)))
        # the most skills found AT the target precision, on the validation employers. A setting that never reaches
        # the target is not chosen (second run, Nov 29: C=1.0 was chosen for finding more at 74% right; wrong).
        hit = None
        for c in np.arange(0.30, 0.995, 0.005):
            pred = [{skills[j] for j in np.where(Sv[r] >= c)[0]} for r in range(len(valid))]
            m = prf(pred, [g & set(skills) for g in gold_v])
            if m["said"] >= 30 and m["precision"] >= a.target:
                hit = m
                break
        print(f"C={C}: validation at the target {hit} (cut {c:.3f}) ({time.time() - t0:.0f} s)", flush=True)
        if hit and (best is None or hit["right"] > best[0]["right"]):
            best = (hit, C, W, b)
    if best is None:
        raise SystemExit("no setting reaches the target precision on the validation employers")
    _, C, W, b = best
    print(f"chosen C={C}", flush=True)
    Xt, Xc = Z(Xt), Z(Xc)
    Xv = Xvs
    sig = lambda Z: 1 / (1 + np.exp(-(Z @ W + b)))
    sk = set(skills)

    def cut_for(target):
        Sv = sig(Xv)
        gold = [set(d["skills"]) & sk for d in valid]
        for c in np.arange(0.30, 0.995, 0.005):
            pred = [{skills[j] for j in np.where(Sv[r] >= c)[0]} for r in range(len(valid))]
            m = prf(pred, gold)
            if m["said"] >= 30 and m["precision"] >= target:
                return float(round(c, 3)), m
        return 0.995, None

    cut, vbest = cut_for(a.target)
    scut, sbest = cut_for(a.silver_target)
    if sbest is None:
        scut, sbest = cut, vbest
    print(f"cut {cut} (valid {vbest}); silver cut {scut} (valid {sbest})", flush=True)

    def evaluate(rows, Xr, texts_dict):
        S = sig(Xr)
        pred = [{skills[j] for j in np.where(S[r] >= cut)[0]} for r in range(len(rows))]
        gold = [set(d["skills"]) for d in rows]
        res = {"lines": len(rows), "model": prf(pred, gold), "model_on_skills_it_knows": prf(pred, [g & sk for g in gold])}
        if texts_dict:
            dic = [set(d["dict"]) for d in rows]
            new_gold = [g - d for g, d in zip(gold, dic)]
            new_pred = [p - d for p, d in zip(pred, dic)]
            right = sum(len(p & g) for p, g in zip(new_pred, new_gold))
            said = sum(map(len, new_pred)); true = sum(map(len, new_gold))
            res["skills_the_dictionary_misses"] = {"true": true, "found_by_model": right, "model_said_new": said,
                                                   "share_found": round(right / true, 3) if true else 0,
                                                   "precision_of_new": round(right / said, 3) if said else 0}
        return res

    report = {"model": a.model, "skills": len(skills), "C": C, "cut": cut, "validation": vbest,
              "silver_cut": scut, "silver_validation": sbest,
              "test_posting_sentences": evaluate(test, Xt, True),
              "test_cv_style_lines": evaluate(cvt, Xc, False)}
    print(json.dumps(report, indent=1), flush=True)

    # silver labels: unlabelled sentences of TRAINING employers only, so validation and test stay untouched
    seen = {d["id"] for d in data}
    pool = []
    with open(a.pool, encoding="utf-8") as f:
        for line in f:
            p = json.loads(line)
            if p["id"] in seen or side(p.get("emp", p["id"])) != "train":
                continue
            pool.append(p)
    pool.sort(key=lambda p: hashlib.sha1(p["id"].encode()).hexdigest())
    pool = pool[: a.pool_max]
    print(f"pool sentences to label: {len(pool)} ({time.time() - t0:.0f} s)", flush=True)
    n_out, n_sk, per = 0, 0, Counter()
    with (out / "silver.jsonl").open("w", encoding="utf-8") as fo:
        for i in range(0, len(pool), 4096):
            chunk = pool[i:i + 4096]
            S = sig(Z(enc([p["text"] for p in chunk])))
            for r, p in enumerate(chunk):
                got = {skills[j]: round(float(S[r, j]), 3) for j in np.where(S[r] >= scut)[0]}
                if not got:
                    continue
                fo.write(json.dumps({"id": p["id"], "text": p["text"], "lang": p.get("lang", "en"), "emp": p.get("emp", ""),
                                     "dict": p.get("dict", []), "skills": sorted(got), "p": got}, ensure_ascii=False) + "\n")
                n_out += 1; n_sk += len(got); per.update({k: 1 for k in got})
            print(f"  silver {min(i + 4096, len(pool))}/{len(pool)} ({time.time() - t0:.0f} s)", flush=True)
    report["silver"] = {"pool_read": len(pool), "sentences_with_a_skill": n_out, "skills_given": n_sk,
                        "top": [[k, round(v)] for k, v in per.most_common(30)], "minutes": round((time.time() - t0) / 60, 1)}
    keys = list(cache)
    np.savez(cache_path, keys=np.array(keys), vecs=np.stack([cache[k] for k in keys]))
    (out / "report.json").write_text(json.dumps(report, indent=1, ensure_ascii=False))
    print(f"done in {(time.time() - t0) / 60:.1f} min; {n_out} silver sentences, {n_sk} skills given", flush=True)


if __name__ == "__main__":
    main()
