/* meaning_page.test.js - the meaning model in the page, working with the word readers (Dec 5). Real browser.
 * Run: node tests/meaning_page.test.js [folder]      (default ai-after)
 * Made-up CV lines. Fails on a page without the meaning model.
 *   M1 it loads from this site only (no request to another server), and reports how long
 *   M2 it reads a line like the same small model in Python (tests/meaning_ref.json, made by tools/meaning_ref.py)
 *   M3 once ready, the CV is read by both, with the rules from meaning/meanings.json, and the box says so
 *   M4 junk lines (dates, headings, an employer) give nothing
 *   M5 if the model cannot load, the page works with the word readers alone, as before, without errors
 */
const fs = require("fs"), path = require("path");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const PORT = 8000 + (process.pid % 900);
const REF = JSON.parse(fs.readFileSync(path.join(__dirname, "meaning_ref.json"), "utf8"));
const CV = `Jordan Placeholder
jordan@example.com

EXPERIENCE
Operations Assistant    January 2023 - Present
Placeholder Logistics Inc., Montreal
• Scheduled inbound trucks and kept the dock calendar up to date for three warehouses.
• Reconciled supplier invoices against purchase orders and chased the differences.
• Built a weekly report of late deliveries for the operations manager.

Present
EXPÉRIENCE PROFESSIONNELLE
Placeholder Logistics Inc.
`;
let pass = 0, fail = 0;
const ok = (w, c, g) => { if (c) { pass++; console.log("  ok   " + w); } else { fail++; console.log("  FAIL " + w + (g !== undefined ? "   got: " + JSON.stringify(g).slice(0, 700) : "")); } };

async function open(browser, block) {
  const page = await browser.newPage();
  const errors = [], outside = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("**/*", (r) => {
    const u = r.request().url();
    if (!u.startsWith(`http://127.0.0.1:${PORT}/`)) { outside.push(u); return r.abort(); }
    if (block && u.includes("/meaning/")) return r.abort();
    return r.continue();
  });
  await page.goto(`http://127.0.0.1:${PORT}/index.html`);
  await page.waitForFunction(() => typeof DICT !== "undefined" && DICT && AI.strict && AI.bold, null, { timeout: 120000 });
  return { page, errors, outside };
}

(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();
  try {
    const { page, errors, outside } = await open(browser, false);
    ok("the page has the meaning model", await page.evaluate(() => typeof meanLoad === "function"));
    const word = await page.evaluate((t) => { showPage("details"); $("paste").value = t; $("go").click(); return true; }, CV);
    await page.waitForFunction(() => typeof MEAN !== "undefined" && (MEAN.state === "ready" || MEAN.state === "failed"), null, { timeout: 300000 });
    console.log("M1. Loads from this site only");
    const st = await page.evaluate(() => ({ state: MEAN.state, err: MEAN.err, ms: MEAN.loadMs }));
    ok("the meaning model is ready", st.state === "ready", st);
    /* the page already loaded fonts and the PDF/Word readers from outside before; the meaning model must add none */
    ok("the meaning model asks no other server", outside.filter((u) => !/fonts\.(googleapis|gstatic)\.com|cdnjs\.cloudflare\.com\/ajax\/libs\/(pdf\.js|mammoth)/.test(u)).length === 0, outside);
    console.log(`       (load time here: ${st.ms} ms)`);
    console.log("M2. Reads like the same small model in Python");
    const cos = await page.evaluate(async (ref) => {
      const V = await meanEmbed(ref.map((r) => r.line));
      return V.map((v, i) => v.reduce((s, x, k) => s + x * ref[i].v[k], 0));
    }, REF);
    /* 8-bit arithmetic differs a little between engines (Python's own settings differ by up to 0.01, Dec 5); on the
       200 hand-checked lines the browser and Python made the same decisions on 190 (count) and 192 (confirm) */
    ok("cosine with Python's reading >= 0.95 on every reference line, >= 0.97 on average", cos.every((c) => c >= 0.95) && cos.reduce((a, b) => a + b, 0) / cos.length >= 0.97, cos);
    console.log("M3. Read by both");
    await page.waitForFunction(() => CV && MEAN.cache.size > 0 && meanReadyFor(aiLines(CV.base)), null, { timeout: 120000 });
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const L = aiLines(CV.base);
      return { lines: L.length, comb: L.map((l) => [l.slice(0, 40), aiCombine(l).map((x) => x.n + ":" + x.level + ":" + x.meaning)]),
               found: Object.keys(CV.ai || {}), ask: Object.keys(CV.aiAsk || {}), rules: MEAN.conf.count, ms: MEAN.lastMs };
    });
    ok("every CV sentence was read by meaning", r.lines >= 3, r);
    ok("the counting rule came from meanings.json", r.rules && typeof r.rules.strict_a === "number", r.rules);
    const findsOk = r.found.every((n) => r.comb.some(([, xs]) => xs.some((x) => x.startsWith(n + ":count"))));
    ok("every counted AI skill passed the combined counting rule", findsOk, r);
    const panel = await page.evaluate(() => ($("aipanel") || {}).innerText || "");
    ok("the box says the CV was read by words and by meaning", /Read twice: by words and by meaning/.test(panel), panel.slice(0, 300));
    console.log(`       (reading ${r.lines} lines here: ${r.ms} ms)`);
    console.log("M4. Junk lines give nothing");
    const jr = await page.evaluate(async () => {
      const L = ["Present", "EXPÉRIENCE PROFESSIONNELLE", "Placeholder Logistics Inc.", "January 2023 - Present"];
      const V = await meanEmbed(L);
      const inCv = aiLines(CV.base);
      return L.map((l, i) => [l, Math.max(0, ...Object.values(meanVote(V[i]))), inCv.includes(l)]);
    });
    const dAlone = await page.evaluate(() => MEAN.conf.count.meaning_alone_d);
    ok("the page does not read them as sentences", jr.every(([, , inCv]) => !inCv), jr);
    ok("and the meaning model alone would never count one", jr.every(([, m]) => m < dAlone), [jr, dAlone]);
    ok("no page errors", errors.length === 0, errors);
    await page.close();

    console.log("M5. Without the model, the word readers alone, as before");
    const b = await open(browser, true);
    await b.page.evaluate((t) => { showPage("details"); $("paste").value = t; $("go").click(); }, CV);
    await b.page.waitForFunction(() => MEAN.state === "failed", null, { timeout: 60000 });
    await b.page.waitForTimeout(500);
    const w = await b.page.evaluate(() => ({ found: Object.keys(CV.ai || {}), box: ($("aipanel") || {}).innerText || "" }));
    ok("the CV is still read (word readers)", Array.isArray(w.found));
    ok("the box says the word reader works alone", /word reader works alone/.test(w.box), w.box.slice(0, 300));
    ok("no page errors", b.errors.length === 0, b.errors);
  } finally { await browser.close(); srv.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
