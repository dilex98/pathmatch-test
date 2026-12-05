"""meaning_ensemble.py - the word readers and the fine-tuned meaning model, working TOGETHER (Dilex, Dec 5: "can both
work and be integrated?").

They make different mistakes: the word readers know specific terms but are fooled by words with two senses ("fixtures",
"parking meter") and by junk lines; the meaning model reads the whole sentence (it never fired on a date or a heading)
but misses specific terms. Rules tried, all of this form, for each skill in a line:
    count it if   word_strict >= a                      (the strict word reader is sure)
                     and meaning >= v                   (...unless the meaning model disagrees: second opinion)
              or  word_bold >= b and meaning >= c       (both suspect it: agreement)
              or  meaning >= d                          (the meaning model alone is very sure)
a, b, c, d, v are picked on the VALIDATION employers (the best recall at a target precision: 83% for counting on its
own, 70% for "please confirm"), then scored once on the TEST employers, next to each engine alone. Same lines and
yardsticks as meaning_engine.py / meaning_finetune.py. Two meaning versions: "knn" (every labelled meaning: the upper
bound) and "proto" (a few typical meanings per skill: phone-sized).
Uses the model fine-tuned by meaning_finetune.py (downloaded from that run's artifact). Nothing is sent anywhere.
Run: python3 tools/meaning_ensemble.py --model meaning-finetune/model --out meaning-ensemble
"""
import argparse
import hashlib
import itertools
import json
import sys
import time
from collections import defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_reader import agreed, side, VOTES_TARGETED, prf  # noqa: E402
from eval_reader import load as load_reader  # noqa: E402
from meaning_engine import families, close_prf, kmeans, EXCLUDE  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=".")
    ap.add_argument("--model", default="meaning-finetune/model")
    ap.add_argument("--out", default="meaning-ensemble")
    ap.add_argument("--fake", action="store_true", help="code check: small data, random readings, no model")
    ap.add_argument("--onnx", help="read with the small browser model (tools/meaning_export.py output folder) instead")
    ap.add_argument("--only", choices=["knn", "proto"], help="test one meaning version only")
    ap.add_argument("--site-out", help="write the phone-sized meanings and the chosen rules here, for the page")
    a = ap.parse_args()
    t0 = time.time()
    root, out = Path(a.root), Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    data = agreed(root)
    for d in data:
        d["side"] = side(d["emp"])
    seen = {d["id"] for d in data}
    extra = [d for d in agreed(root, VOTES_TARGETED, targeted=True) if d["id"] not in seen and side(d["emp"]) == "train"]
    train = [d for d in data if d["side"] == "train"] + extra
    valid = [d for d in data if d["side"] == "valid"]
    test = [d for d in data if d["side"] == "test"]
    negs = [json.loads(l)["text"] for l in open(root / "hard_negatives" / "lines.jsonl", encoding="utf-8")]
    h = lambda t: int(hashlib.md5(t.encode()).hexdigest(), 16) % 10
    neg_train = [t for t in negs if h(t) >= 2]; neg_valid = [t for t in negs if h(t) == 1]; neg_test = [t for t in negs if h(t) == 0]
    if a.fake:
        train, valid, test, neg_train, neg_valid, neg_test = train[:2000], valid[:300], test[:300], neg_train[:200], neg_valid[:40], neg_test[:40]
    names = [s["n"] for s in json.load(open(root / "gaps-after" / "skills.json", encoding="utf-8"))["skills"]]
    fam = families(names)

    if a.fake:
        def enc(T):
            V = np.stack([np.random.default_rng(int(hashlib.md5(t.encode()).hexdigest()[:8], 16)).standard_normal(384) for t in T]) if T else np.zeros((0, 384))
            return (V / np.linalg.norm(V, axis=1, keepdims=True)).astype(np.float32) if len(T) else V.astype(np.float32)
    elif a.onnx:
        import onnxruntime as ort
        from tokenizers import Tokenizer
        sess = ort.InferenceSession(str(Path(a.onnx) / "onnx" / "model_quantized.onnx"), providers=["CPUExecutionProvider"])
        tk = Tokenizer.from_file(str(Path(a.onnx) / "tokenizer.json"))
        tk.enable_truncation(64); tk.enable_padding(pad_id=1, pad_token="<pad>")

        def enc(T):
            outv = []
            for i in range(0, len(T), 64):
                e = tk.encode_batch(["query: " + x for x in T[i:i + 64]])
                I = np.array([x.ids for x in e], dtype=np.int64); Mk = np.array([x.attention_mask for x in e], dtype=np.int64)
                H = sess.run(None, {"input_ids": I, "attention_mask": Mk})[0]
                v = (H * Mk[..., None]).sum(1) / Mk.sum(1, keepdims=True)
                outv.append(v / np.linalg.norm(v, axis=1, keepdims=True))
            return np.concatenate(outv).astype(np.float32) if outv else np.zeros((0, 384), np.float32)
    else:
        from sentence_transformers import SentenceTransformer
        model = SentenceTransformer(a.model, device="cpu")
        model.max_seq_length = 64
        enc = lambda T: model.encode(["query: " + t for t in T], batch_size=128, normalize_embeddings=True,
                                     show_progress_bar=False, convert_to_numpy=True).astype(np.float32)

    # the meaning memory: every labelled training sentence (and its CV-style rewrites), plus the no-skill lines
    mem_t, mem_l = [], []
    for d in train:
        for t in [d["text"]] + d["cvs"]:
            mem_t.append(t); mem_l.append(set(d["skills"]) - EXCLUDE)
    mem_t += neg_train; mem_l += [set()] * len(neg_train)
    M = enc(mem_t)
    print(f"memory {len(M)} meanings ({time.time() - t0:.0f} s)", flush=True)
    # phone-sized: up to 6 typical meanings per skill, 400 for "no skill"
    by = defaultdict(list)
    for i, L in enumerate(mem_l):
        for s in L:
            by[s].append(i)
    P, PL = [], []
    for s, idx in by.items():
        V = M[idx]; k = min(6, max(1, len(V) // 8))
        for c in (V if len(V) <= k else kmeans(V, k)):
            P.append(c / (np.linalg.norm(c) + 1e-9)); PL.append({s})
    none = [i for i, L in enumerate(mem_l) if not L]
    for c in kmeans(M[none], min(400, len(none))):
        P.append(c); PL.append(set())
    P = np.stack(P).astype(np.float32)
    print(f"prototypes {len(P)}", flush=True)

    def vote(Q, Mx, Lx, k, p=8.0):
        res = []
        for i in range(0, len(Q), 1024):
            sims = Q[i:i + 1024] @ Mx.T
            idx = np.argpartition(-sims, k, axis=1)[:, :k]
            for r in range(len(idx)):
                sc = defaultdict(float); tot = 0.0
                for j in idx[r]:
                    w = max(float(sims[r, j]), 0.0) ** p; tot += w
                    for s in Lx[j]:
                        sc[s] += w
                res.append({s: v / tot for s, v in sc.items()} if tot else {})
        return res

    strict, _ = load_reader(str(root / "reader-strict" / "skill_reader.json"))
    bold, _ = load_reader(str(root / "reader-bold" / "skill_reader.json"))

    def lines(rows, neg):
        sent = [d["text"] for d in rows] + neg
        gold = [set(d["skills"]) for d in rows] + [set()] * len(neg)
        cvd = [d for d in rows if d["cvs"]]
        cv = [d["cvs"][0] for d in cvd] + neg
        gcv = [set(d["skills"]) for d in cvd] + [set()] * len(neg)
        return sent, gold, cv, gcv

    def features(T, meaning):
        """per line: {skill: (strict p, bold p, meaning score)} for every skill any engine gives some weight"""
        Q = enc(T)
        mk = vote(Q, M, mem_l, 12) if meaning == "knn" else vote(Q, P, PL, 6)
        F = []
        for t, m in zip(T, mk):
            ps, pb = strict.probs(t), bold.probs(t)
            cand = {s for s, v in ps.items() if v >= 0.3} | {s for s, v in pb.items() if v >= 0.3} | {s for s, v in m.items() if v >= 0.1}
            F.append({s: (ps.get(s, 0.0), pb.get(s, 0.0), m.get(s, 0.0)) for s in cand if s not in EXCLUDE})
        return F

    def apply(F, r):
        a_, v_, b_, c_, d_ = r
        return [{s for s, (ps, pb, m) in f.items() if (ps >= a_ and m >= v_) or (pb >= b_ and m >= c_) or m >= d_} for f in F]

    grid = list(itertools.product([0.525, 0.6, 0.7, 0.8, 9], [0.0, 0.02, 0.05, 0.1, 0.2],
                                  [0.5, 0.6, 0.7, 0.8, 0.9, 9], [0.0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5], [0.6, 0.75, 0.85, 0.95, 9]))
    draft = json.load(open(root / "answer_key" / "draft.json", encoding="utf-8"))
    vs, vg, vc, vgc = lines(valid, neg_valid)
    ts, tg, tc, tgc = lines(test, neg_test)
    report = {"built": time.strftime("%Y-%m-%d"), "memory": int(len(M)), "prototypes": int(len(P)),
              "test": {"sentences": len(ts), "cv_lines": len(tc)}, "results": {}}
    preds = {}

    def score(name, rule, Ft, Fc, Fd):
        pt, pc = apply(Ft, rule), apply(Fc, rule)
        report["results"][name] = {"rule": dict(zip(["strict_a", "veto_v", "bold_b", "meaning_c", "meaning_alone_d"], rule)),
                                   "sentences_exact": prf(pt, tg), "sentences_close": close_prf(pt, tg, fam),
                                   "cv_exact": prf(pc, tgc), "cv_close": close_prf(pc, tgc, fam),
                                   "no_skill_lines_with_a_find": sum(1 for p in pc[-len(neg_test):] if p)}
        preds[name] = {str(r["n"]): sorted(p) for r, p in zip(draft, apply(Fd, rule))}
        print(name, json.dumps(report["results"][name]), flush=True)

    chosen = {}
    for meaning in ([a.only] if a.only else ["knn", "proto"]):
        Fv = features(vs + vc, meaning); gv = vg + vgc
        Ft, Fc, Fd = features(ts, meaning), features(tc, meaning), features([r["line"] for r in draft], meaning)
        print(f"{meaning}: features ready ({time.time() - t0:.0f} s)", flush=True)
        for target in (0.83, 0.70):
            best = None
            for rule in grid:
                r = prf(apply(Fv, rule), gv)
                if r["precision"] >= target and (best is None or r["recall"] > best[0]):
                    best = (r["recall"], rule)
            if best:
                score(f"together-{meaning}@{target}", best[1], Ft, Fc, Fd)
                chosen[f"{meaning}@{target}"] = best[1]
        if meaning == (a.only or "knn"):
            # each engine alone, through the same code, for a fair side-by-side
            score("strict alone (site)", (strict.cut, 0.0, 9, 9, 9), Ft, Fc, Fd)
            score("bold alone (site)", (9, 0.0, bold.cut, 0.0, 9), Ft, Fc, Fd)
    if a.site_out:
        so = Path(a.site_out); so.mkdir(parents=True, exist_ok=True)
        q = np.clip(np.round(P * 127), -127, 127).astype(np.int8)
        (so / "meanings.bin").write_bytes(q.tobytes())
        keys = ["strict_a", "veto_v", "bold_b", "meaning_c", "meaning_alone_d"]
        (so / "meanings.json").write_text(json.dumps({
            "_": "Typical meanings of each skill (rows of meanings.bin: 384 signed bytes each, divide by 127) and the rules "
                 "that combine them with the word readers. Built by tools/meaning_ensemble.py --onnx --site-out with the "
                 "same small model the page runs; rules picked on validation employers (see meaning-site/report.json).",
            "dim": int(P.shape[1]), "rows": int(len(P)), "k": 6, "p": 8.0, "prefix": "query: ", "max_tokens": 64,
            "skill": [sorted(x)[0] if x else "" for x in PL],
            "count": dict(zip(keys, chosen.get("proto@0.83", ()))), "confirm": dict(zip(keys, chosen.get("proto@0.7", ())))},
            ensure_ascii=False), encoding="utf-8")
        print(f"site files: {len(P)} meanings, rules {chosen}", flush=True)
    report["minutes"] = round((time.time() - t0) / 60, 1)
    (out / "report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    (out / "answer_key_predictions.json").write_text(json.dumps(preds, ensure_ascii=False), encoding="utf-8")
    print(f"done in {report['minutes']} min", flush=True)


if __name__ == "__main__":
    main()
