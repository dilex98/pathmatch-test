"""meaning_ref.py - reference readings for tests/meaning_page.test.js: the small meaning model (meaning-site/) run in
Python (onnxruntime + tokenizers) on a few made-up lines, so the browser's reading can be checked against it.
Run: python3 tools/meaning_ref.py   -> tests/meaning_ref.json
"""
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parent.parent
LINES = ["Scheduled inbound trucks and kept the dock calendar up to date for three warehouses.",
         "Reconciled supplier invoices against purchase orders and chased the differences.",
         "Préparé les paies et les déclarations de fin d'année pour 40 employés.",
         "Present"]
m = ROOT / "meaning-site"
tk = Tokenizer.from_file(str(m / "tokenizer.json"))
tk.enable_truncation(64)
sess = ort.InferenceSession(str(m / "onnx" / "model_quantized.onnx"), providers=["CPUExecutionProvider"])
out = []
for line in LINES:
    e = tk.encode("query: " + line)
    I = np.array([e.ids], dtype=np.int64); M = np.array([e.attention_mask], dtype=np.int64)
    H = sess.run(None, {"input_ids": I, "attention_mask": M})[0][0]
    v = H.mean(0); v = v / np.linalg.norm(v)
    out.append({"line": line, "v": [round(float(x), 6) for x in v]})
(ROOT / "tests" / "meaning_ref.json").write_text(json.dumps(out), encoding="utf-8")
print(f"{len(out)} reference readings written")
