/* meaning_postings.test.js - postings read by words AND meaning (Dec 5, "do 1"). Real browser + Node.
 * Run: node tests/meaning_postings.test.js [folder]      (default ai-after)
 * Fails on a copy without meaning/posting_reads.json or without postRead in the page.
 *   Q1 the page and the Node tools give a sentence the same fingerprint (accents, extra spaces)
 *   Q2 a sentence on the list gets the list's skills (added or vetoed); any other sentence, the strict word reader's
 *   Q3 a posting's stored skills (jobs.json) are what the page reads from its text: score and table agree
 */
const fs = require("fs"), path = require("path");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const PORT = 8000 + (process.pid % 900);
let pass = 0, fail = 0;
const ok = (w, c, g) => { if (c) { pass++; console.log("  ok   " + w); } else { fail++; console.log("  FAIL " + w + (g !== undefined ? "   got: " + JSON.stringify(g).slice(0, 600) : "")); } };
const fnv = (s, h) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const nodeHash = (s) => { const t = String(s).replace(/\s+/g, " ").trim(); return fnv(t, 2166136261) + "." + fnv(t, 2166136261 ^ 0x5bd1e995); };
const SAMPLES = ["Coordonner la réception des marchandises  et   l'inventaire.", "Experience with SAP MM.", "  Lead weekly S&OP meetings  "];

(async () => {
  const reads = JSON.parse(fs.readFileSync(path.join(dir, "meaning", "posting_reads.json"), "utf8")).reads;
  ok("the site has the list of sentences read by words + meaning", Object.keys(reads).length > 1000, Object.keys(reads).length);
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    await page.goto(`http://127.0.0.1:${PORT}/index.html`);
    await page.waitForFunction(() => typeof DICT !== "undefined" && DICT && AI.strict && JOBS.length > 1000 && POST_READS, null, { timeout: 300000 });
    console.log("Q1. Same fingerprint in the page and in Node");
    const ph = await page.evaluate((S) => S.map(meanHash), SAMPLES);
    ok("identical for accents, extra spaces, symbols", ph.every((h, i) => h === nodeHash(SAMPLES[i])), [ph, SAMPLES.map(nodeHash)]);
    console.log("Q2. The list decides the sentences on it; the word reader the rest");
    const [h0, v0] = Object.entries(reads).find(([, v]) => v.length) || [];
    const veto = Object.entries(reads).find(([, v]) => !v.length);
    const r = await page.evaluate(([h0, hv]) => {
      const fake = "A sentence nobody wrote about pallet jacks and forklifts in the warehouse.";
      const known = Object.keys(POST_READS).length;
      return { add: POST_READS[h0], veto: hv ? POST_READS[hv] : null, unknown: postRead(fake), strict: AI.strict.read(fake).map((x) => x.n), known };
    }, [h0, veto && veto[0]]);
    ok("a listed sentence gets the listed skills", JSON.stringify(r.add) === JSON.stringify(v0), r);
    ok("a vetoed sentence gets none", !veto || (Array.isArray(r.veto) && r.veto.length === 0), r);
    ok("an unlisted sentence gets the strict word reader's skills", JSON.stringify(r.unknown) === JSON.stringify(r.strict), r);
    console.log("Q3. Stored skills = what the page reads from the text");
    const J = JSON.parse(fs.readFileSync(path.join(dir, "jobs.json"), "utf8")).jobs;
    const TEXT = {};
    for (const f of fs.readdirSync(path.join(dir, "d"))) Object.assign(TEXT, JSON.parse(fs.readFileSync(path.join(dir, "d", f), "utf8")));
    const sample = J.filter((j) => TEXT[j.id]).filter((_, i) => i % 400 === 0).slice(0, 40).map((j) => ({ id: j.id, title: j.title || "", text: TEXT[j.id], kw: j.kw, ck: j.ck || null }));
    const res = await page.evaluate((S) => S.map((j) => {
      const kw = DICT.profile(j.title, j.text, 40, j.ck).kw;
      const a = JSON.stringify([...kw].sort()), b = JSON.stringify([...j.kw].sort());
      return [j.id, a === b];
    }), sample);
    const same = res.filter((x) => x[1]).length;
    ok(`all ${res.length} sampled postings: stored skills = the page's reading`, same === res.length, res.filter((x) => !x[1]));
    ok("no page errors", errors.length === 0, errors);
  } finally { await browser.close(); srv.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
