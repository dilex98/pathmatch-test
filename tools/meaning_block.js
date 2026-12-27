/* ---- meaning_patch.py: the meaning model joins the word readers (Dilex, Dec 5: "can both work together?" "build it") ----
   The word readers know specific terms but are fooled by words with two senses and by junk lines; the meaning model
   (multilingual-e5-small, fine-tuned on our Gemini labels, made small: meaning/model) reads the whole sentence. For each
   skill in a CV sentence the page now asks both, with the rules picked and tested on held-out employers
   (meaning/meanings.json; meaning-site/report.json in the repo):
     counts on its own  if  strict word reader >= a  and meaning >= v    (second opinion: meaning may veto)
                        or  bold word reader >= b   and meaning >= c    (both lean the same way)
                        or  meaning >= d                                (meaning alone, nearly certain)
     "please confirm"   the same form with the looser rule
   The model downloads only when a CV is read, once (then the browser keeps it), and runs on this device: the CV never
   leaves it. Until it is ready, or if it cannot run, the word readers work alone exactly as before. */
const MEAN = { state: "off", cache: new Map(), conf: null, P: null, tok: null, model: null, err: "", pending: new Set() };
const MEAN_DIR = "meaning/";
/* Dec 27: on an iPhone it stayed on "loading" with no sign of life. The status line now shows the step, the MB
   received and the seconds, and after MEAN_GIVE_UP_S it stops waiting and says at which step it was stuck. */
const MEAN_GIVE_UP_S = 180;
function meanTick() {
  const el = document.getElementById("meanstatus");
  if (!el || MEAN.state !== "loading") return;
  const s = Math.round((performance.now() - MEAN.t0) / 1000);
  const mb = MEAN.got ? ` \u00b7 ${(MEAN.got / 1e6).toFixed(0)} of ${((MEAN.total || 0) / 1e6).toFixed(0) || "?"} MB` : "";
  el.textContent = `Our meaning model is loading (first time only, about 45 MB). Until then the word reader works alone. (${MEAN.step || "starting"}${mb} \u00b7 ${s} s)`;
}
function meanLoad() {
  if (MEAN.ready) return MEAN.ready;
  MEAN.state = "loading";
  MEAN.t0 = performance.now();
  MEAN.tick = setInterval(meanTick, 1000);
  const giveUp = new Promise((_, no) => setTimeout(() => no(new Error(`no answer after ${MEAN_GIVE_UP_S} s`)), MEAN_GIVE_UP_S * 1000));
  MEAN.ready = Promise.race([meanLoadSteps(), giveUp]).then(() => { clearInterval(MEAN.tick); return true; }, (e) => {
    clearInterval(MEAN.tick);
    MEAN.state = "failed"; MEAN.err = String((e && (e.name ? e.name + ": " : "") + (e.message || "")) || e).slice(0, 200);
    console.warn("meaning model unavailable; the word readers work alone:", e);
    if (typeof paintAiPanel === "function") try { paintAiPanel(); } catch (_) {}
    return false;
  });
  return MEAN.ready;
}
/* Dec 27: on an iPhone the model step failed with "TypeError: Load failed": Safari's word for a download that broke
   off. So the two big files (the model, 38 MB, and the engine, 11 MB) are fetched here, in 4 MB pieces, each piece
   tried up to 5 times, and kept on the phone afterwards (Cache API; if the phone refuses to keep them, they are simply
   downloaded again next time). The engine is the same onnxruntime-web, so the readings are the same. */
const MEAN_PIECE = 4 * 1024 * 1024;
const meanSleep = (ms) => new Promise((r) => setTimeout(r, ms));
function meanCount(name, got, total) {
  MEAN.files = MEAN.files || {};
  MEAN.files[name] = [got, total];
  const v = Object.values(MEAN.files);
  MEAN.got = v.reduce((a, x) => a + x[0], 0); MEAN.total = v.reduce((a, x) => a + x[1], 0);
}
async function meanFetchTry(url, opts, tries = 5) {
  for (let k = 0; ; k++) {
    try { const r = await fetch(url, opts); if (r.ok || r.status === 206) return r; throw new Error("HTTP " + r.status); }
    catch (e) { if (k >= tries - 1) throw e; await meanSleep(800 * (k + 1)); }
  }
}
async function meanGet(url, name) {
  let cache = null;
  try { cache = await caches.open("pathmatch-meaning-v1"); const hit = await cache.match(url); if (hit) { const b = await hit.arrayBuffer(); meanCount(name, b.byteLength, b.byteLength); return b; } } catch (_) { cache = null; }
  let buf;
  const first = await meanFetchTry(url, { headers: { Range: `bytes=0-${MEAN_PIECE - 1}` } });
  const cr = first.headers.get("Content-Range");
  const total = cr ? Number(cr.split("/")[1]) : 0;
  if (first.status === 206 && total) {
    const out = new Uint8Array(total);
    const head = new Uint8Array(await first.arrayBuffer());
    out.set(head, 0);
    let at = head.length;
    meanCount(name, at, total);
    while (at < total) {
      const end = Math.min(at + MEAN_PIECE, total) - 1;
      let piece = null;
      for (let k = 0; k < 5 && !piece; k++) {
        try {
          const r = await meanFetchTry(url, { headers: { Range: `bytes=${at}-${end}` } }, 1);
          const b = new Uint8Array(await r.arrayBuffer());
          if (r.status === 206 && b.length === end - at + 1) piece = b; else throw new Error("short piece");
        } catch (e) { if (k === 4) throw e; await meanSleep(1000 * (k + 1)); }
      }
      out.set(piece, at); at += piece.length; meanCount(name, at, total);
    }
    buf = out.buffer;
  } else {
    /* the server sent the whole file at once (no pieces) */
    buf = await first.arrayBuffer(); meanCount(name, buf.byteLength, buf.byteLength);
  }
  if (cache) try { await cache.put(url, new Response(buf, { headers: { "Content-Type": "application/octet-stream" } })); } catch (_) {}
  return buf;
}
function meanLoadSteps() {
  return (async () => {
    try {
      const base = new URL(MEAN_DIR, location.href).href;
      MEAN.step = "skill meanings";
      const [conf, bin] = await Promise.all([fetch(base + "meanings.json").then((r) => r.json()),
                                             fetch(base + "meanings.bin").then((r) => r.arrayBuffer())]);
      MEAN.step = "the AI library";
      const T = await import(base + "lib/transformers.web.min.js");
      T.env.allowRemoteModels = false; T.env.allowLocalModels = true; T.env.localModelPath = base;
      T.env.useBrowserCache = true;
      T.env.backends.onnx.wasm.wasmPaths = base + "lib/";
      T.env.backends.onnx.wasm.numThreads = 1;
      MEAN.step = "the word cutter";
      MEAN.tok = await T.AutoTokenizer.from_pretrained("model");
      MEAN.step = "the model";
      const model = await meanGet(base + "model/onnx/model_quantized.onnx", "model");
      MEAN.step = "the AI engine";
      const wasm = await meanGet(base + "lib/ort-wasm-simd-threaded.wasm", "engine");
      const ort = await import(base + "lib/ort.wasm.min.mjs");
      ort.env.wasm.wasmBinary = wasm; ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = base + "lib/";
      MEAN.step = "starting the model";
      MEAN.ort = ort;
      MEAN.session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ["wasm"] });
      const q = new Int8Array(bin); const P = new Float32Array(q.length);
      for (let i = 0; i < q.length; i++) P[i] = q[i] / 127;
      MEAN.step = "a first test sentence";
      MEAN.conf = conf; MEAN.P = P;
      await meanEmbed(["Planned the weekly production schedule."]);
      MEAN.state = "ready"; MEAN.loadMs = Math.round(performance.now() - MEAN.t0);
      return true;
    } catch (e) {
      throw e;
    }
  })();
}
/* one reading (384 numbers, length 1) per line: mean of the model's output over the line's pieces, as in training */
async function meanEmbed(lines) {
  const out = [], c = MEAN.conf;
  for (let i = 0; i < lines.length; i += 8) {
    const part = lines.slice(i, i + 8).map((t) => c.prefix + t);
    const inp = MEAN.tok(part, { padding: true, truncation: true, max_length: c.max_tokens });
    const ort = MEAN.ort;
    const o = await MEAN.session.run({ input_ids: new ort.Tensor("int64", inp.input_ids.data, inp.input_ids.dims),
                                       attention_mask: new ort.Tensor("int64", inp.attention_mask.data, inp.attention_mask.dims) });
    const H = o.last_hidden_state, [b, s, d] = H.dims, X = H.data, M = inp.attention_mask.data;
    for (let r = 0; r < b; r++) {
      const v = new Float32Array(d); let n = 0;
      for (let t = 0; t < s; t++) if (Number(M[r * s + t])) { n++; const off = (r * s + t) * d; for (let k = 0; k < d; k++) v[k] += X[off + k]; }
      let z = 0; for (let k = 0; k < d; k++) { v[k] /= n || 1; z += v[k] * v[k]; }
      z = Math.sqrt(z) || 1; for (let k = 0; k < d; k++) v[k] /= z;
      out.push(v);
    }
  }
  return out;
}
/* the K nearest typical meanings vote, weighted by similarity^p: a skill's share of the votes (0..1) */
function meanVote(v) {
  const { k, p, dim, rows, skill } = MEAN.conf, P = MEAN.P;
  const sims = new Float32Array(rows);
  for (let r = 0; r < rows; r++) { let s = 0; const o = r * dim; for (let j = 0; j < dim; j++) s += v[j] * P[o + j]; sims[r] = s; }
  const top = Array.from(sims.keys()).sort((x, y) => sims[y] - sims[x]).slice(0, k);
  const sc = {}; let tot = 0;
  for (const r of top) { const w = Math.pow(Math.max(sims[r], 0), p); tot += w; if (skill[r]) sc[skill[r]] = (sc[skill[r]] || 0) + w; }
  for (const n in sc) sc[n] = tot ? sc[n] / tot : 0;
  return sc;
}
/* read a CV's lines by meaning (once each), then read the CV again so the combined rules apply */
/* Dec 27 (a phone showed "could not reach the server"): on a phone, the meaning model (~40 MB and its engine) must not
   load while the 25 MB job list is still being read: together they can be more memory than the phone gives a page.
   So it waits until the postings are in (or two minutes, whichever comes first). */
function jobsReady() {
  return new Promise((res) => {
    const t0 = Date.now();
    (function wait() {
      /* the MAIN list (jobs.json), read AND prepared (LIST_READY); the smaller Job Bank list can arrive first */
      const inList = typeof LIST_READY !== "undefined" && LIST_READY;
      const gaveUp = /could not/i.test((document.getElementById("liveNote") || {}).textContent || "");
      if (inList || gaveUp || Date.now() - t0 > 120000) return res();
      setTimeout(wait, 500);
    })();
  });
}
async function meanScan(base) {
  if (MEAN.pending.has(base)) return;
  MEAN.pending.add(base);
  await jobsReady();
  const ok = await meanLoad();
  if (!ok) { if (typeof paintAiPanel === "function") paintAiPanel(); return; }
  const lines = [...new Set(aiLines(base))].filter((l) => !MEAN.cache.has(l));
  const t0 = performance.now();
  const V = await meanEmbed(lines);
  lines.forEach((l, i) => MEAN.cache.set(l, meanVote(V[i])));
  MEAN.lastMs = Math.round(performance.now() - t0); MEAN.lastLines = lines.length;
  AI_CACHE.delete(base);
  if (CV && CV.base === base && typeof applyExtras === "function") applyExtras();
  else if (typeof paintAiPanel === "function") paintAiPanel();
}
/* every line read by meaning? then the combined rules apply to this CV */
function meanReadyFor(lines) { return MEAN.state === "ready" && lines.every((l) => MEAN.cache.has(l)); }
/* both engines on one line: [{n, p, clues, level: "count"|"confirm", meaning}] */
function aiCombine(line) {
  const m = MEAN.cache.get(line) || {}, R = MEAN.conf.count, C = MEAN.conf.confirm;
  const S = new Map(AI.strict.scores(line).map((x) => [x.n, x]));
  const B = AI.bold ? new Map(AI.bold.scores(line).map((x) => [x.n, x])) : new Map();
  const cand = new Set();
  for (const [n, x] of S) if (x.p >= 0.3) cand.add(n);
  for (const [n, x] of B) if (x.p >= 0.3) cand.add(n);
  for (const n in m) if (m[n] >= 0.1) cand.add(n);
  const pass = (r, ps, pb, mm) => (ps >= r.strict_a && mm >= r.veto_v) || (pb >= r.bold_b && mm >= r.meaning_c) || mm >= r.meaning_alone_d;
  const out = [];
  for (const n of cand) {
    const ps = (S.get(n) || {}).p || 0, pb = (B.get(n) || {}).p || 0, mm = m[n] || 0;
    const level = pass(R, ps, pb, mm) ? "count" : pass(C, ps, pb, mm) ? "confirm" : null;
    if (!level) continue;
    const why = ((ps >= pb ? S.get(n) : B.get(n)) || { why: [] }).why || [];
    const clues = why.slice().sort((a, b) => b[0] - a[0]).map((x) => x[1]).filter((x) => !x.startsWith("c:")).slice(0, 3).map((x) => x.slice(2).replace(/_/g, " "));
    out.push({ n, p: Math.round(Math.max(ps, pb) * 1000) / 1000, clues, level, meaning: Math.round(mm * 100) / 100 });
  }
  return out.sort((a, b) => (a.level === b.level ? b.p - a.p : a.level === "count" ? -1 : 1));
}
function meanStatus() {
  if (MEAN.state === "ready") return `<p class="note" id="meanstatus">✓ Read twice: by words and by meaning (our meaning model, on your device).</p>`;
  if (MEAN.state === "loading") return `<p class="note" id="meanstatus">Our meaning model is loading (first time only, about 45 MB). Until then the word reader works alone.</p>`;
  /* Dec 27: on an iPhone it failed with no reason shown; now the step and the browser's own error are shown */
  if (MEAN.state === "failed") return `<p class="note" id="meanstatus">The meaning model could not run in this browser; the word reader works alone. <span class="meanwhy">(Step: ${esc(MEAN.step || "start")}. ${esc(MEAN.err || "no reason given")}. ${esc(navigator.userAgent.replace(/^Mozilla\/5\.0 /, "").slice(0, 120))})</span></p>`;
  return "";
}

/* ---- postings read by words AND meaning (Dec 5, "do 1") ----
   Every posting sentence was read on GitHub by the same small model and combined with the word readers by the
   counting rule (tools/meaning_postings.py). meaning/posting_reads.json lists the sentences whose result differs from
   the strict word reader alone (skills added, or a word find vetoed), by fingerprint. The stored posting keywords
   (tools/ai_postings.cjs) and this reader use that same list, so a posting's score and its table agree. A sentence
   not on the list (or a posting we never read) is read by the strict word reader, as before. */
let POST_READS = null;
function meanFnv(s, h) { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
function meanHash(s) { const t = String(s).replace(/\s+/g, " ").trim(); return meanFnv(t, 2166136261) + "." + meanFnv(t, 2166136261 ^ 0x5bd1e995); }
function postRead(s) {
  const o = POST_READS && POST_READS[meanHash(s)];
  return o !== undefined ? o : AI.strict.read(s).map((x) => x.n);
}
async function loadPostReads() {
  try {
    const r = await fetch(new URL(MEAN_DIR + "posting_reads.json", location.href).href);
    if (!r.ok) return;
    POST_READS = (await r.json()).reads || null;
    if (typeof JOBS !== "undefined") JOBS.forEach((j) => { delete j._map; });
    if (CV && typeof applyExtras === "function") applyExtras();
  } catch (e) { POST_READS = null; }
}
