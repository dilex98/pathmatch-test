/* meaning_download.test.js - the meaning model arrives even when the connection breaks (Dec 27: an iPhone failed
 * with "TypeError: Load failed" while downloading the 38 MB model). A server that sends files in pieces (as GitHub
 * Pages does) and BREAKS the connection the first time each of three pieces is asked for. iPhone screen.
 * Run: node tests/meaning_download.test.js [folder]   (default ai-after). Fails on the page before this change.
 *   D1 the model is fetched in pieces (several Range requests), and the broken pieces are asked for again
 *   D2 it then reads a line exactly like the same small model in Python (tests/meaning_ref.json)
 *   D3 the second visit takes the files from the phone's own store, not the network
 */
const fs = require("fs"), path = require("path"), http = require("http");
const { chromium, devices } = require("playwright");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const PORT = 8000 + (process.pid % 900);
const REF = JSON.parse(fs.readFileSync(path.join(__dirname, "meaning_ref.json"), "utf8"));
let pass = 0, fail = 0;
const ok = (w, c, g) => { if (c) { pass++; console.log("  ok   " + w); } else { fail++; console.log("  FAIL " + w + (g !== undefined ? "   got: " + JSON.stringify(g).slice(0, 400) : "")); } };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".wasm": "application/wasm" };
const log = []; const broken = new Set();
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]); const f = path.join(dir, u === "/" ? "index.html" : u);
  if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  const size = fs.statSync(f).size, type = TYPES[path.extname(f)] || "application/octet-stream";
  const m = /bytes=(\d+)-(\d+)?/.exec(req.headers.range || "");
  if (m) {
    const a = +m[1], b = Math.min(m[2] ? +m[2] : size - 1, size - 1);
    log.push([u, a]);
    /* break the 2nd, 4th and 6th piece of the model the first time they are asked for */
    const key = u + ":" + a, n = log.filter(([x]) => x === u).length;
    if (/model_quantized/.test(u) && [2, 4, 6].includes(n) && !broken.has(key)) { broken.add(key); req.socket.destroy(); return; }
    res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${a}-${b}/${size}`, "Content-Length": b - a + 1, "Accept-Ranges": "bytes" });
    return fs.createReadStream(f, { start: a, end: b }).pipe(res);
  }
  /* a whole-file download of the model breaks off half way, the first time (what the iPhone saw) */
  if (/model_quantized/.test(u) && !broken.has(u + ":whole")) {
    broken.add(u + ":whole");
    res.writeHead(200, { "Content-Type": type, "Content-Length": size });
    const s = fs.createReadStream(f, { start: 0, end: Math.floor(size / 2) });
    s.on("data", (c) => res.write(c)); s.on("end", () => req.socket.destroy());
    return;
  }
  res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" });
  fs.createReadStream(f).pipe(res);
}).listen(PORT, "127.0.0.1");
(async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ ...devices["iPhone 14"] });
    const page = await ctx.newPage();
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    await page.goto(`http://127.0.0.1:${PORT}/index.html`);
    await page.waitForFunction(() => typeof meanLoad === "function", null, { timeout: 120000 });
    console.log("D1. Fetched in pieces; broken pieces asked for again");
    const got = await page.evaluate(async () => { const ok = await meanLoad(); return { ok, state: MEAN.state, err: MEAN.err, step: MEAN.step }; });
    ok("the meaning model is ready although three pieces broke off", got.ok && got.state === "ready", got);
    const pieces = log.filter(([u]) => /model_quantized/.test(u)).length;
    ok("the model came in several pieces", pieces >= 8, pieces);
    ok("each broken piece was asked for again", [...broken].filter((k) => !k.endsWith(":whole")).every((k) => log.filter(([u, a]) => u + ":" + a === k).length >= 2), [...broken]);
    console.log("D2. Reads like the same model in Python");
    const cos = await page.evaluate(async (ref) => { const V = await meanEmbed(ref.map((r) => r.line)); return V.map((v, i) => v.reduce((s, x, k) => s + x * ref[i].v[k], 0)); }, REF);
    ok("cosine with Python's reading >= 0.95 on every line, >= 0.97 on average", cos.every((c) => c >= 0.95) && cos.reduce((a, b) => a + b, 0) / cos.length >= 0.97, cos);
    console.log("D3. Second visit: from the phone's own store");
    const before = log.length;
    const p2 = await ctx.newPage();
    await p2.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    await p2.goto(`http://127.0.0.1:${PORT}/index.html`);
    await p2.waitForFunction(() => typeof meanLoad === "function", null, { timeout: 120000 });
    const again = await p2.evaluate(async () => (await meanLoad()) && MEAN.state);
    const net = log.slice(before).filter(([u]) => /model_quantized|ort-wasm-simd-threaded\.wasm/.test(u)).length;
    ok("ready again", again === "ready", again);
    ok("no piece of the model or engine fetched again", net === 0, net);
    await ctx.close();
  } finally { await browser.close(); srv.close(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
