"""meaning_engine.py - the inference engine by MEANING, tested against our word readers on the same held-out employers.

Why (Dilex, Dec 5: "the purpose was an inference AI engine"): our readers learn words, so "repaired fixtures and leaking
pipes" looks like jig-and-fixture design. A meaning model reads the whole sentence: e5 (multilingual-e5-small, English
and French) turns it into 384 numbers so that sentences meaning the same thing land close together.

How it decides (no per-skill yes/no model this time; the Nov 29 test did that and only matched our reader):
  - every labelled training sentence (2 of 3 Gemini votes, training employers; the targeted round too) keeps its meaning
    and its skills; sentences with NO skill, and the no-skill lines (dates, headings, employers), are kept too, so they
    vote for "nothing";
  - a new sentence looks at its K nearest meanings; a skill's score is its share of their (similarity-weighted) votes;
  - one cut-off for all skills, set on the validation employers to a target precision (never on the test).
  Two versions: "knn" uses every training sentence (the upper bound, too big for a phone); "proto" first squeezes each
  skill's sentences into a few typical meanings (k-means, up to PROTO_MAX each) and the no-skill ones into NONE_PROTOS,
  so it fits on a phone (a few MB).

The yardstick. Two Gemini runs agree on only ~65% of the skills they name (Dec 5), and many skill names overlap, so
besides "exact" we score "close": a found skill counts if it or a broad/specific family member of it was labelled
(the site already gives such pairs half credit, tools/family_links.py), and a labelled skill counts as found the same way.

Also writes predictions for the 200 hand-checked lines (answer_key/draft.json), for tools/answer_key_check.py --pred.
Public posting sentences and the made-up/anonymised answer-key lines only. Nothing is sent anywhere.
Run: python3 tools/meaning_engine.py --out meaning-engine
"""
import argparse
import hashlib
import json
import re
import sys
import time
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_reader import agreed, side, VOTES_TARGETED, prf  # noqa: E402
from eval_reader import load as load_reader  # noqa: E402

PROTO_MAX, NONE_PROTOS, K = 6, 400, 12
EXCLUDE = {"Monitoring", "Evaluation", "Networking"}


# ------------------------------------------------------------------ families (as tools/family_links.py on the site)
SKIP_BROAD = {"management", "planning", "operation", "language", "other language", "monitoring", "evaluation",
              "design system", "coordinating", "administration", "support", "service", "design", "analysi",
              "development", "system"}
SKIP_SPEC = re.compile(r"\b(?:law|legal|certification|certificate|licence|license|bodie|designation|degree|diploma)\b")


def fam_norm(n):
    s = unicodedata.normalize("NFD", n.lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    w = [x[:-1] if len(x) > 4 and x.endswith("s") and not x.endswith("ss") else x for x in re.sub(r"[^a-z0-9+#]+", " ", s).split()]
    return " " + " ".join(w) + " "


def families(names):
    fam = defaultdict(set)
    norm = {n: fam_norm(n) for n in names}
    for b, nb in norm.items():
        if nb.strip() in SKIP_BROAD or len(nb.strip()) < 3:
            continue
        for s, ns in norm.items():
            if s != b and len(ns) > len(nb) and nb in ns and not SKIP_SPEC.search(ns):
                fam[b].add(s); fam[s].add(b)
    return fam


def close_prf(pred, gold, fam):
    near = lambda x, S: x in S or bool(fam.get(x, set()) & S)
    tp_p = sum(sum(near(x, g) for x in p) for p, g in zip(pred, gold))
    tp_r = sum(sum(near(x, p) for x in g) for p, g in zip(pred, gold))
    n_p = sum(len(p) for p in pred); n_g = sum(len(g) for g in gold)
    return {"precision": round(tp_p / n_p, 3) if n_p else 0.0, "recall": round(tp_r / n_g, 3) if n_g else 0.0, "said": n_p}


# ------------------------------------------------------------------ k-means (cosine), small and dependency-free
def kmeans(V, k, iters=15, seed=7):
    rng = np.random.default_rng(seed)
    C = V[rng.choice(len(V), k, replace=False)].copy()
    for _ in range(iters):
        a = np.argmax(V @ C.T, axis=1)
        for j in range(k):
            m = V[a == j]
            if len(m):
                c = m.mean(axis=0); C[j] = c / (np.linalg.norm(c) + 1e-9)
    return C


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=".")
    ap.add_argument("--out", default="meaning-engine")
    ap.add_argument("--model", default="intfloat/multilingual-e5-small")
    ap.add_argument("--cache", default="e5_cache.npz")
    ap.add_argument("--min-examples", type=int, default=3)
    ap.add_argument("--fake", action="store_true", help="code check only: random stand-in readings, small data, no model")
    a = ap.parse_args()
    t0 = time.time()
    root, out = Path(a.root), Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    data = agreed(root)
    for d in data:
        d["side"] = side(d["emp"])
    seen = {d["id"] for d in data}
    extra = [d for d in agreed(root, VOTES_TARGETED, targeted=True) if d["id"] not in seen and side(d["emp"]) == "train"]
    for d in extra:
        d["side"] = "train"
    train = [d for d in data if d["side"] == "train"] + extra
    valid = [d for d in data if d["side"] == "valid"]
    test = [d for d in data if d["side"] == "test"]
    negs = [json.loads(l)["text"] for l in open(root / "hard_negatives" / "lines.jsonl", encoding="utf-8")]
    h = lambda t: int(hashlib.md5(t.encode()).hexdigest(), 16) % 10
    neg_train = [t for t in negs if h(t) >= 2]; neg_valid = [t for t in negs if h(t) == 1]; neg_test = [t for t in negs if h(t) == 0]
    pos = Counter(s for d in train for s in d["skills"])
    skills = sorted(s for s, n in pos.items() if n >= a.min_examples and s not in EXCLUDE)
    S = set(skills)
    names = [s["n"] for s in json.load(open(root / "gaps-after" / "skills.json", encoding="utf-8"))["skills"]]
    fam = families(names)
    print(f"train {len(train)} (targeted {len(extra)}), valid {len(valid)}, test {len(test)}; skills {len(skills)}", flush=True)

    if a.fake:
        train, valid, test = train[:3000], valid[:400], test[:400]
        class model:  # noqa: N801
            @staticmethod
            def encode(texts, **kw):
                V = np.stack([np.random.default_rng(int(hashlib.md5(t.encode()).hexdigest()[:8], 16)).standard_normal(384) for t in texts])
                return V / np.linalg.norm(V, axis=1, keepdims=True)
        a.cache = str(out / "fake_cache.npz")
    else:
        from sentence_transformers import SentenceTransformer
        model = SentenceTransformer(a.model, device="cpu")
    cache = {}
    if Path(a.cache).exists():
        z = np.load(a.cache, allow_pickle=False)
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
        return np.stack([cache[key(t)] for t in texts]).astype(np.float32) if texts else np.zeros((0, 384), np.float32)

    # training memory: every sentence and its CV-style rewrites, with their skills (only the learned ones)
    docs, labs = [], []
    for d in train:
        for t in [d["text"]] + d["cvs"]:
            docs.append(t); labs.append(set(d["skills"]) & S)
    docs += neg_train; labs += [set()] * len(neg_train)
    X = enc(docs)
    print(f"embedded {len(docs)} training texts ({time.time() - t0:.0f} s)", flush=True)
    np.savez(a.cache, keys=np.array(list(cache.keys())), vecs=np.stack(list(cache.values())))

    def evalset(rows, neg):
        sent = [d["text"] for d in rows] + neg
        gold = [set(d["skills"]) for d in rows] + [set()] * len(neg)
        cvd = [d for d in rows if d["cvs"]]
        cv = [d["cvs"][0] for d in cvd] + neg
        gcv = [set(d["skills"]) for d in cvd] + [set()] * len(neg)
        dic = [set(d["dict"]) for d in rows] + [set()] * len(neg)
        return sent, gold, cv, gcv, dic

    vs, vg, vc, vgc, _ = evalset(valid, neg_valid)
    ts, tg, tc, tgc, tdic = evalset(test, neg_test)
    draft = json.load(open(root / "answer_key" / "draft.json", encoding="utf-8"))
    dl = [r["line"] for r in draft]
    Vv, Vt, Vc, Vd = enc(vs), enc(ts), enc(tc), enc(dl)
    Vvc = enc(vc)
    np.savez(a.cache, keys=np.array(list(cache.keys())), vecs=np.stack(list(cache.values())))
    print(f"embedded validation, test and answer key ({time.time() - t0:.0f} s)", flush=True)

    # ---------------------------------------------------------------- the two engines
    def vote(Q, M, L, k=K, p=8.0):
        out = []
        for i in range(0, len(Q), 1024):
            sims = Q[i:i + 1024] @ M.T
            idx = np.argpartition(-sims, k, axis=1)[:, :k]
            for r in range(len(idx)):
                sc = defaultdict(float); tot = 0.0
                for j in idx[r]:
                    w = max(float(sims[r, j]), 0.0) ** p
                    tot += w
                    for s in L[j]:
                        sc[s] += w
                out.append({s: v / tot for s, v in sc.items()} if tot else {})
        return out

    # proto: up to PROTO_MAX typical meanings per skill; each prototype carries ONE skill. Plus no-skill prototypes.
    by_skill = defaultdict(list)
    for i, L in enumerate(labs):
        for s in L:
            by_skill[s].append(i)
    P, PL = [], []
    for s in skills:
        V = X[by_skill[s]]
        k = min(PROTO_MAX, max(1, len(V) // 8))
        C = V if len(V) <= k else kmeans(V, k)
        for c in C:
            P.append(c / (np.linalg.norm(c) + 1e-9)); PL.append({s})
    none_idx = [i for i, L in enumerate(labs) if not L]
    for c in kmeans(X[none_idx], min(NONE_PROTOS, len(none_idx))):
        P.append(c); PL.append(set())
    P = np.stack(P).astype(np.float32)
    print(f"prototypes: {len(P)}", flush=True)

    engines = {"knn": (X, labs, K), "proto": (P, PL, 6)}
    report = {"built": time.strftime("%Y-%m-%d"), "model": a.model, "skills": len(skills), "train_texts": len(docs),
              "prototypes": int(len(P)), "test": {"sentences": len(ts), "cv_lines": len(tc)}, "results": {}}
    pick = lambda sc, cut: [{s for s, v in d.items() if v >= cut} for d in sc]

    def cut_for(scores, gold, target):
        best = None
        for cut in np.arange(0.1, 0.96, 0.025):
            r = prf(pick(scores, cut), gold)
            if r["precision"] >= target and r["said"] >= 20:
                best = float(cut); break
        return best if best is not None else 0.95

    preds_key = {}
    for name, (M, L, k) in engines.items():
        sv = vote(Vv, M, L, k); st = vote(Vt, M, L, k); sc = vote(Vc, M, L, k); sd = vote(Vd, M, L, k)
        for target in (0.83, 0.70):
            cut = cut_for(sv, vg, target)
            pt, pc = pick(st, cut), pick(sc, cut)
            beyond = [p - d for p, d in zip(pt, tdic)]
            gb = [g - d for g, d in zip(tg, tdic)]
            report["results"][f"{name}@{target}"] = {
                "cut": round(cut, 3),
                "sentences_exact": prf(pt, tg), "sentences_close": close_prf(pt, tg, fam),
                "cv_exact": prf(pc, tgc), "cv_close": close_prf(pc, tgc, fam),
                "beyond_dictionary": prf(beyond, gb),
                "no_skill_lines_with_a_find": sum(1 for p in pc[-len(neg_test):] if p)}
            preds_key[f"{name}@{target}"] = {str(r["n"]): sorted(p) for r, p in zip(draft, pick(sd, cut))}
            print(name, target, json.dumps(report["results"][f"{name}@{target}"]), flush=True)

    # our word readers, on the very same lines and the same yardsticks
    for rname, path in [("strict (site)", "reader-strict/skill_reader.json"), ("bold (site)", "reader-bold/skill_reader.json")]:
        read, _ = load_reader(str(root / path))
        pt = [read(t) for t in ts]; pc = [read(t) for t in tc]
        report["results"][rname] = {"cut": read.cut, "sentences_exact": prf(pt, tg), "sentences_close": close_prf(pt, tg, fam),
                                    "cv_exact": prf(pc, tgc), "cv_close": close_prf(pc, tgc, fam),
                                    "beyond_dictionary": prf([p - d for p, d in zip(pt, tdic)], [g - d for g, d in zip(tg, tdic)]),
                                    "no_skill_lines_with_a_find": sum(1 for p in pc[-len(neg_test):] if p)}
        print(rname, json.dumps(report["results"][rname]), flush=True)

    report["minutes"] = round((time.time() - t0) / 60, 1)
    (out / "report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    (out / "answer_key_predictions.json").write_text(json.dumps(preds_key, ensure_ascii=False), encoding="utf-8")
    # the phone-sized engine: prototypes as 8-bit numbers (dequantise: v / 127)
    q = np.clip(np.round(P * 127), -127, 127).astype(np.int8)
    np.save(out / "prototypes_int8.npy", q)
    (out / "prototype_skills.json").write_text(json.dumps([sorted(x)[0] if x else "" for x in PL], ensure_ascii=False), encoding="utf-8")
    print(f"done in {report['minutes']} min", flush=True)


if __name__ == "__main__":
    main()
