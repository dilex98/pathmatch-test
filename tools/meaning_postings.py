"""meaning_postings.py - postings read by words AND meaning (Dec 5, "do 1").

Every sentence the postings reader hands to the AI (tools/posting_sentences.cjs) is read by the small meaning model
(meaning-site/, the same one the page runs), voted on by the typical meanings (meanings.bin, exactly as meanVote() in
the page: rows divided by 127, K nearest, similarity^p) and combined with the two word readers by the COUNTING rule
(meanings.json "count"). Only sentences where the result differs from the strict word reader alone are written
(skills added, or a word find vetoed): meaning-site/posting_reads.json {fingerprint: [skills]}. The stored posting
keywords (tools/ai_postings.cjs) and the page's posting table both look sentences up there, so they agree.
Public posting text only. Run: python3 tools/meaning_postings.py posting_sentences.jsonl meaning-site
"""
import json
import sys
import time
from collections import Counter
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_reader import pieces  # noqa: E402


def fast_reader(path):
    """the word reader as in the page (reader.js): only the skills a sentence's clues point to are summed; the same
    probabilities as eval_reader.load, ~50x faster on 317,000 sentences"""
    m = json.load(open(path, encoding="utf-8"))
    names = [s["n"] for s in m["skills"]]
    b0 = np.array([s["b"] for s in m["skills"]], dtype=np.float64)
    idx = {}
    for k, s in enumerate(m["skills"]):
        for c, w in s["w"].items():
            idx.setdefault(c, []).append((k, w))
    clues = m["clues"]

    def probs(text):
        v = {p: clues[p] for p in pieces(text) if p in clues}
        n = float(np.sqrt(sum(x * x for x in v.values()))) or 1.0
        z = b0.copy()
        for c, x in v.items():
            for k, w in idx.get(c, ()):
                z[k] += w * x / n
        pr = 1 / (1 + np.exp(-z))
        return {names[k]: float(pr[k]) for k in np.nonzero(pr >= 0.05)[0]}
    probs.cut = m["cut"]
    return probs

EXCLUDE = {"Monitoring", "Evaluation", "Networking", "Customer success", "Persuasion and influence"}


def main():
    src, site = Path(sys.argv[1]), Path(sys.argv[2])
    t0 = time.time()
    rows = [json.loads(l) for l in open(src, encoding="utf-8") if l.strip()]
    conf = json.load(open(site / "meanings.json", encoding="utf-8"))
    P = np.frombuffer((site / "meanings.bin").read_bytes(), dtype=np.int8).reshape(conf["rows"], conf["dim"]).astype(np.float32) / 127
    skill = conf["skill"]; K, p = conf["k"], conf["p"]; R = conf["count"]
    tk = Tokenizer.from_file(str(site / "tokenizer.json"))
    tk.enable_truncation(conf["max_tokens"]); tk.enable_padding(pad_id=1, pad_token="<pad>")
    sess = ort.InferenceSession(str(site / "onnx" / "model_quantized.onnx"), providers=["CPUExecutionProvider"])
    strict = fast_reader("reader-strict/skill_reader.json")
    bold = fast_reader("reader-bold/skill_reader.json")
    out, changed, added, vetoed = {}, 0, Counter(), Counter()
    for i in range(0, len(rows), 64):
        part = rows[i:i + 64]
        e = tk.encode_batch([conf["prefix"] + r["s"] for r in part])
        I = np.array([x.ids for x in e], dtype=np.int64); Mk = np.array([x.attention_mask for x in e], dtype=np.int64)
        H = sess.run(None, {"input_ids": I, "attention_mask": Mk})[0]
        V = (H * Mk[..., None]).sum(1) / Mk.sum(1, keepdims=True)
        V = V / np.linalg.norm(V, axis=1, keepdims=True)
        S = V @ P.T
        for r, sims in zip(part, S):
            top = np.argpartition(-sims, K)[:K]
            sc, tot = Counter(), 0.0
            for j in top:
                w = max(float(sims[j]), 0.0) ** p; tot += w
                if skill[j]:
                    sc[skill[j]] += w
            m = {k: v / tot for k, v in sc.items()} if tot else {}
            ps, pb = strict(r["s"]), bold(r["s"])
            cand = {k for k, v in ps.items() if v >= 0.3} | {k for k, v in pb.items() if v >= 0.3} | {k for k, v in m.items() if v >= 0.1}
            both = sorted(k for k in cand if k not in EXCLUDE and (
                (ps.get(k, 0) >= R["strict_a"] and m.get(k, 0) >= R["veto_v"]) or
                (pb.get(k, 0) >= R["bold_b"] and m.get(k, 0) >= R["meaning_c"]) or m.get(k, 0) >= R["meaning_alone_d"]))
            alone = sorted(k for k, v in ps.items() if v >= strict.cut and k not in EXCLUDE)
            if both != alone:
                out[r["h"]] = both; changed += 1
                added.update(set(both) - set(alone)); vetoed.update(set(alone) - set(both))
        if i % 20000 == 0:
            print(f"  {i} sentences ({time.time() - t0:.0f} s)", flush=True)
    (site / "posting_reads.json").write_text(json.dumps({
        "_": "Posting sentences where words+meaning (counting rule) differ from the strict word reader alone: "
             "fingerprint -> the skills to use. Built by tools/meaning_postings.py.", "rule": R, "reads": out},
        ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    rep = {"sentences": len(rows), "changed": changed, "skills_added": sum(added.values()), "finds_vetoed": sum(vetoed.values()),
           "most_added": added.most_common(25), "most_vetoed": vetoed.most_common(25), "minutes": round((time.time() - t0) / 60, 1)}
    (site / "postings_report.json").write_text(json.dumps(rep, indent=1, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(rep)[:2000], flush=True)


if __name__ == "__main__":
    main()
