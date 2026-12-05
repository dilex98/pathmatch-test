"""meaning_finetune.py - teach the meaning model what each SKILL means, then test it against our word readers.

Why (Dec 5): used as is, e5 groups sentences by topic ("about warehouses"), not by skill ("shows forklift operation"):
on the same held-out employers it found 9.4% of skills at 84% right, against 15.1% for our strict word reader
(meaning-engine/report.json). The standard fix is to fine-tune it on our own labels: each training sentence is pulled
towards the names of the skills Gemini confirmed in it (2 of 3 votes) and pushed away from the other skills in the same
batch (contrastive learning; e5's own recipe, "query:" for the sentence, "passage:" for the skill).
After that, a sentence's skills are found two ways, both scored here:
  - "name":    the skills whose name (with up to 3 of its dictionary words) is closest in meaning; works even for skills
               with few examples, since every skill has a name;
  - "knn":     votes of the nearest labelled training sentences, read by the fine-tuned model.
One cut-off for all skills, set on the validation employers for a target precision; tested on the test employers,
exactly as tools/meaning_engine.py, next to our two word readers. Same split, same lines, same yardsticks.
Public posting sentences and the answer-key lines only. Nothing is sent anywhere. The fine-tuned model is kept as a
workflow artifact (not committed: ~470 MB), for a browser version if it wins.
Run: python3 tools/meaning_finetune.py --out meaning-finetune [--epochs 1]
"""
import argparse
import hashlib
import json
import random
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_reader import agreed, side, VOTES_TARGETED, prf  # noqa: E402
from eval_reader import load as load_reader  # noqa: E402
from meaning_engine import families, close_prf, EXCLUDE  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=".")
    ap.add_argument("--out", default="meaning-finetune")
    ap.add_argument("--model", default="intfloat/multilingual-e5-small")
    ap.add_argument("--epochs", type=float, default=1.0)
    ap.add_argument("--batch", type=int, default=64)
    ap.add_argument("--max-pairs", type=int, default=90000)
    ap.add_argument("--min-examples", type=int, default=1)
    ap.add_argument("--fake", action="store_true", help="code check only: tiny data, 20 steps")
    a = ap.parse_args()
    t0 = time.time()
    root, out = Path(a.root), Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    from sentence_transformers import SentenceTransformer, SentenceTransformerTrainer, SentenceTransformerTrainingArguments, losses
    from sentence_transformers.training_args import BatchSamplers
    from datasets import Dataset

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
    neg_valid = [t for t in negs if h(t) == 1]; neg_test = [t for t in negs if h(t) == 0]
    if a.fake:
        train, valid, test, neg_valid, neg_test = train[:400], valid[:150], test[:150], neg_valid[:30], neg_test[:30]

    dic = json.load(open(root / "gaps-after" / "skills.json", encoding="utf-8"))
    names = [s["n"] for s in dic["skills"]]
    words = {s["n"]: [w for w in s.get("a", []) if w.lower() != s["n"].lower()][:3] for s in dic["skills"]}
    pos = Counter(s for d in train for s in d["skills"])
    skills = sorted(s for s, n in pos.items() if n >= a.min_examples and s not in EXCLUDE and s in words)
    S = set(skills)
    stext = {s: "passage: " + s + (" (" + ", ".join(words[s]) + ")" if words[s] else "") for s in skills}
    fam = families(names)
    print(f"train {len(train)} (targeted {len(extra)}), valid {len(valid)}, test {len(test)}; skills {len(skills)}", flush=True)

    # ---------------------------------------------------------------- fine-tuning pairs: (sentence, one of its skills)
    pairs = []
    for d in train:
        for t in [d["text"]] + d["cvs"]:
            for s in d["skills"]:
                if s in S:
                    pairs.append(("query: " + t, stext[s]))
    random.Random(7).shuffle(pairs)
    pairs = pairs[: (400 if a.fake else a.max_pairs)]
    print(f"training pairs {len(pairs)}", flush=True)
    model = SentenceTransformer(a.model, device="cpu")
    model.max_seq_length = 64
    ds = Dataset.from_dict({"anchor": [p[0] for p in pairs], "positive": [p[1] for p in pairs]})
    args = SentenceTransformerTrainingArguments(
        output_dir=str(out / "ckpt"), num_train_epochs=a.epochs, per_device_train_batch_size=a.batch,
        learning_rate=3e-5, warmup_ratio=0.1, batch_sampler=BatchSamplers.NO_DUPLICATES,
        logging_steps=100, save_strategy="no", report_to=[], max_steps=(20 if a.fake else -1), use_cpu=True)
    trainer = SentenceTransformerTrainer(model=model, args=args, train_dataset=ds,
                                         loss=losses.MultipleNegativesRankingLoss(model))
    trainer.train()
    print(f"fine-tuned ({time.time() - t0:.0f} s)", flush=True)
    model.save(str(out / "model"))

    enc = lambda T, pre="query: ": model.encode([pre + t for t in T], batch_size=128, normalize_embeddings=True,
                                                show_progress_bar=False, convert_to_numpy=True).astype(np.float32)
    SK = model.encode([stext[s] for s in skills], batch_size=128, normalize_embeddings=True, convert_to_numpy=True)

    def evalset(rows, neg):
        sent = [d["text"] for d in rows] + neg
        gold = [set(d["skills"]) for d in rows] + [set()] * len(neg)
        cvd = [d for d in rows if d["cvs"]]
        return sent, gold, [d["cvs"][0] for d in cvd] + neg, [set(d["skills"]) for d in cvd] + [set()] * len(neg), \
            [set(d["dict"]) for d in rows] + [set()] * len(neg)

    vs, vg, _, _, _ = evalset(valid, neg_valid)
    ts, tg, tc, tgc, tdic = evalset(test, neg_test)
    draft = json.load(open(root / "answer_key" / "draft.json", encoding="utf-8"))
    Vv, Vt, Vc, Vd = enc(vs), enc(ts), enc(tc), enc([r["line"] for r in draft])
    print(f"encoded evaluation lines ({time.time() - t0:.0f} s)", flush=True)

    # "name": similarity to each skill's name; a skill is kept if close enough AND among the sentence's top 3
    def by_name(Q):
        sims = Q @ SK.T
        top = np.argsort(-sims, axis=1)[:, :3]
        return [{skills[j]: float(sims[i, j]) for j in top[i]} for i in range(len(Q))]

    # "knn": votes of the nearest training sentences, read by the fine-tuned model
    mem_t, mem_l = [], []
    for d in train:
        for t in [d["text"]] + d["cvs"]:
            mem_t.append(t); mem_l.append(set(d["skills"]) & S)
    mem_t += [t for t in negs if h(t) >= 2]; mem_l += [set()] * (len(mem_t) - len(mem_l))
    M = enc(mem_t)
    print(f"encoded the training memory ({time.time() - t0:.0f} s)", flush=True)

    def knn(Q, k=12, p=8.0):
        res = []
        for i in range(0, len(Q), 1024):
            sims = Q[i:i + 1024] @ M.T
            idx = np.argpartition(-sims, k, axis=1)[:, :k]
            for r in range(len(idx)):
                sc = defaultdict(float); tot = 0.0
                for j in idx[r]:
                    w = max(float(sims[r, j]), 0.0) ** p; tot += w
                    for s in mem_l[j]:
                        sc[s] += w
                res.append({s: v / tot for s, v in sc.items()} if tot else {})
        return res

    pick = lambda sc, cut: [{s for s, v in d.items() if v >= cut} for d in sc]

    def cut_for(scores, gold, target, grid):
        for cut in grid:
            r = prf(pick(scores, cut), gold)
            if r["precision"] >= target and r["said"] >= 20:
                return float(cut)
        return float(grid[-1])

    report = {"built": time.strftime("%Y-%m-%d"), "model": a.model, "epochs": a.epochs, "pairs": len(pairs),
              "skills": len(skills), "test": {"sentences": len(ts), "cv_lines": len(tc)}, "results": {}}
    preds_key = {}
    for name, fn, grid in [("name", by_name, np.arange(0.5, 0.96, 0.01)), ("knn", knn, np.arange(0.1, 0.96, 0.025))]:
        sv, st, sc, sd = fn(Vv), fn(Vt), fn(Vc), fn(Vd)
        for target in (0.83, 0.70):
            cut = cut_for(sv, vg, target, grid)
            pt, pc = pick(st, cut), pick(sc, cut)
            report["results"][f"tuned-{name}@{target}"] = {
                "cut": round(cut, 3), "sentences_exact": prf(pt, tg), "sentences_close": close_prf(pt, tg, fam),
                "cv_exact": prf(pc, tgc), "cv_close": close_prf(pc, tgc, fam),
                "beyond_dictionary": prf([p - d for p, d in zip(pt, tdic)], [g - d for g, d in zip(tg, tdic)]),
                "no_skill_lines_with_a_find": sum(1 for p in pc[-len(neg_test):] if p)}
            preds_key[f"tuned-{name}@{target}"] = {str(r["n"]): sorted(p) for r, p in zip(draft, pick(sd, cut))}
            print(name, target, json.dumps(report["results"][f"tuned-{name}@{target}"]), flush=True)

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
    print(f"done in {report['minutes']} min", flush=True)


if __name__ == "__main__":
    main()
