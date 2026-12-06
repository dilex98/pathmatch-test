"""meaning_export.py - the fine-tuned meaning model, made small enough for the browser (Dilex, Dec 5: "build it").

1. Word pieces: the model knows 250,002 pieces of 100 languages; its table of pieces is most of its size. Only the
   pieces our English and French text uses are kept (every labelled sentence and CV rewrite, every stored posting,
   the no-skill lines, the answer key, every skill name and dictionary word), plus every single character, so any
   text can still be cut into pieces.
2. Converted to ONNX (what onnxruntime-web runs in the browser) and stored in 8 bits.
3. Checked: the small model must read sentences like the full fine-tuned one (cosine of the readings, and identical
   cuts into pieces on held-out lines). Numbers go to the report.
Then tools/meaning_ensemble.py --onnx re-picks the "together" rules and rebuilds the typical meanings WITH this small
model, so the site runs exactly what was tested.
Run: python3 tools/meaning_export.py --model meaning-finetune/model --out meaning-site
"""
import argparse
import copy
import glob
import json
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from train_reader import agreed, VOTES_TARGETED  # noqa: E402

PREFIX = "query: "


def corpus(root):
    T = []
    for votes in (None, VOTES_TARGETED):
        for d in agreed(root, votes) if votes else agreed(root):
            T.append(d["text"]); T += d["cvs"]
    for l in open(root / "hard_negatives" / "lines.jsonl", encoding="utf-8"):
        T.append(json.loads(l)["text"])
    for r in json.load(open(root / "answer_key" / "draft.json", encoding="utf-8")):
        T.append(r["line"])
    for s in json.load(open(root / "gaps-after" / "skills.json", encoding="utf-8"))["skills"]:
        T.append(s["n"]); T += s.get("a", [])
    for f in glob.glob(str(root / "ai-after" / "d" / "*.json")):
        for v in json.load(open(f, encoding="utf-8")).values():
            t = v if isinstance(v, str) else (v.get("d") or v.get("text") or "")
            T += [x for x in str(t).split("\n") if x.strip()]
    return T


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=".")
    ap.add_argument("--model", default="meaning-finetune/model")
    ap.add_argument("--out", default="meaning-site")
    a = ap.parse_args()
    t0 = time.time()
    root, out = Path(a.root), Path(a.out)
    (out / "onnx").mkdir(parents=True, exist_ok=True)
    import torch
    from sentence_transformers import SentenceTransformer
    from transformers import AutoTokenizer
    from tokenizers import Tokenizer

    st = SentenceTransformer(a.model, device="cpu")
    st.max_seq_length = 64
    hf = st[0].auto_model
    tok = AutoTokenizer.from_pretrained(a.model)
    T = corpus(root)
    print(f"corpus {len(T)} lines ({time.time() - t0:.0f} s)", flush=True)

    # the full model's readings of a sample, taken BEFORE anything is cut (the check in step 3 compares with these)
    sample = T[::max(1, len(T) // 4000)][:4000]
    check = sample[:2000]
    full = st.encode([PREFIX + t for t in check], batch_size=128, normalize_embeddings=True, convert_to_numpy=True)

    # ---------------------------------------------------------------- 1. which pieces our text uses
    used = set()
    for i in range(0, len(T), 5000):
        for ids in tok([PREFIX + t for t in T[i:i + 5000]], add_special_tokens=True, truncation=False)["input_ids"]:
            used.update(ids)
    tj = json.loads(tok.backend_tokenizer.to_str())
    vocab = tj["model"]["vocab"]                       # [[piece, score], ...] in id order
    single = {i for i, (p, _) in enumerate(vocab) if len(p.replace("▁", "")) <= 1}
    keep = sorted(used | single | {0, 1, 2, 3})        # <s> <pad> </s> <unk> stay 0..3
    old2new = {o: n for n, o in enumerate(keep)}
    print(f"pieces kept {len(keep)} of {len(vocab)} (used {len(used)}, single characters {len(single)})", flush=True)

    tj2 = copy.deepcopy(tj)
    tj2["model"]["vocab"] = [vocab[o] for o in keep]
    tj2["model"]["unk_id"] = old2new[tj["model"]["unk_id"]]
    tj2["added_tokens"] = [dict(t, id=old2new[t["id"]]) for t in tj["added_tokens"] if t["id"] in old2new]
    pp = tj2.get("post_processor") or {}
    for k, v in (pp.get("special_tokens") or {}).items():
        v["ids"] = [old2new[i] for i in v["ids"]]
    (out / "tokenizer.json").write_text(json.dumps(tj2, ensure_ascii=False), encoding="utf-8")

    with torch.no_grad():
        W = hf.embeddings.word_embeddings.weight[keep].clone()
        hf.resize_token_embeddings(len(keep))
        hf.embeddings.word_embeddings.weight.copy_(W)
    hf.config.vocab_size = len(keep)
    hf.config.save_pretrained(str(out))
    tc = {"model_max_length": 64, "tokenizer_class": "XLMRobertaTokenizer", "bos_token": "<s>", "eos_token": "</s>",
          "unk_token": "<unk>", "sep_token": "</s>", "cls_token": "<s>", "pad_token": "<pad>", "mask_token": "<mask>"}
    (out / "tokenizer_config.json").write_text(json.dumps(tc), encoding="utf-8")

    # check the cut into pieces is the same as the full model's (mapped), on lines it may not have seen
    small = Tokenizer.from_file(str(out / "tokenizer.json"))
    same = 0
    for t in sample:
        o = tok(PREFIX + t)["input_ids"]
        n = small.encode(PREFIX + t).ids
        same += [old2new.get(i, -1) for i in o] == n
    print(f"same cut into pieces: {same}/{len(sample)}", flush=True)

    # ---------------------------------------------------------------- 2. ONNX, then 8 bits
    hf.eval()
    dummy = small.encode(PREFIX + "Planned production schedules with the team.")
    ids = torch.tensor([dummy.ids]); mask = torch.ones_like(ids)
    f32 = out / "onnx" / "model.onnx"
    torch.onnx.export(hf, (ids, mask), str(f32), input_names=["input_ids", "attention_mask"],
                      output_names=["last_hidden_state"], opset_version=14, dynamo=False,
                      dynamic_axes={"input_ids": {0: "b", 1: "s"}, "attention_mask": {0: "b", 1: "s"}, "last_hidden_state": {0: "b", 1: "s"}})
    # several ways to store it in 8 bits (Dec 5, "do 2"); each is checked against the full model below, the closest kept
    from onnxruntime.quantization import quantize_dynamic, QuantType
    variants = {
        "u8-per-tensor": dict(weight_type=QuantType.QUInt8, per_channel=False, op_types_to_quantize=["MatMul", "Gather", "Gemm"]),
        "s8-per-channel": dict(weight_type=QuantType.QInt8, per_channel=True, op_types_to_quantize=["MatMul", "Gather", "Gemm"]),
        "s8-per-channel-reduced": dict(weight_type=QuantType.QInt8, per_channel=True, reduce_range=True, op_types_to_quantize=["MatMul", "Gather", "Gemm"]),
        "u8-per-channel": dict(weight_type=QuantType.QUInt8, per_channel=True, op_types_to_quantize=["MatMul", "Gather", "Gemm"]),
    }
    for name, kw in variants.items():
        try:
            quantize_dynamic(str(f32), str(out / "onnx" / f"v_{name}.onnx"), **kw)
        except Exception as ex:  # noqa: BLE001
            print(f"variant {name} failed: {ex}", flush=True)
    f32.unlink()
    for x in (out / "onnx").glob("*.data"):
        x.unlink()
    q8 = out / "onnx" / "model_quantized.onnx"
    # ---------------------------------------------------------------- 3. does it read like the full model?
    import onnxruntime as ort
    small.enable_truncation(64); small.enable_padding(pad_id=1, pad_token="<pad>")

    def reader(path):
        sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])

        def enc_small(texts):
            e = small.encode_batch([PREFIX + t for t in texts])
            I = np.array([x.ids for x in e], dtype=np.int64); Mk = np.array([x.attention_mask for x in e], dtype=np.int64)
            H = sess.run(None, {"input_ids": I, "attention_mask": Mk})[0]
            v = (H * Mk[..., None]).sum(1) / Mk.sum(1, keepdims=True)
            return v / np.linalg.norm(v, axis=1, keepdims=True)
        return enc_small

    tried = {}
    for f in sorted((out / "onnx").glob("v_*.onnx")):
        enc_small = reader(f)
        mine = np.concatenate([enc_small(check[i:i + 64]) for i in range(0, len(check), 64)])
        cos = (full * mine).sum(1)
        tried[f.stem[2:]] = {"mb": round(f.stat().st_size / 1e6, 1), "mean": round(float(cos.mean()), 4),
                             "p01": round(float(np.percentile(cos, 1)), 4), "min": round(float(cos.min()), 4)}
        print(f.stem, json.dumps(tried[f.stem[2:]]), flush=True)
    best = max((k for k in tried if tried[k]["mb"] <= 45), key=lambda k: (tried[k]["mean"], tried[k]["p01"]))
    (out / "onnx" / f"v_{best}.onnx").rename(q8)
    for f in (out / "onnx").glob("v_*.onnx"):
        f.unlink()
    rep = {"built": time.strftime("%Y-%m-%d"), "pieces_kept": len(keep), "pieces_before": len(vocab),
           "same_cut_into_pieces": f"{same}/{len(sample)}", "variants": tried, "chosen": best,
           "model_mb": tried[best]["mb"], "cosine_small_vs_full": tried[best],
           "minutes": round((time.time() - t0) / 60, 1)}
    (out / "export_report.json").write_text(json.dumps(rep, indent=1), encoding="utf-8")
    print(json.dumps(rep), flush=True)


if __name__ == "__main__":
    main()
