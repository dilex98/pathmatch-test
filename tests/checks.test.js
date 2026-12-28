/* checks.test.js - Gemini's checks of the postings (Dec 28): the stored skills (score) and the card's table must agree.
 * Run: node tests/checks.test.js [folder] (default ai-after). Real browser. The CV is made up. */
const path = require("path"), { spawn } = require("child_process"), dir = path.resolve(__dirname, "..", process.argv[2] || "ai-after");
let pass = 0, fail = 0; const ok = (w, c, g) => { if (c) { pass++; console.log("  ok   " + w); } else { fail++; console.log("  FAIL " + w + "   got: " + JSON.stringify(g || null).slice(0, 500)); } };
(async () => {
  const M = require(path.join(dir, "matcher.js")), eng = M.engine(require(path.join(dir, "skills.json")));
  if (!eng.applyCheck) { ok("applyCheck exists", false); console.log(`\n${pass} passed, ${fail} failed`); process.exit(1); }
  const T = "Requirements:\nUnload trucks and count pallets.\nExcel is required.\nBenefits:\nExtended health care and yearly bonus.", sk = (ck) => eng.profile("Warehouse helper", T, 40, ck).kw.filter((x) => x[1] === "s").map((x) => x.slice(3));
  ok("a removed skill is gone, the others stay", sk(null).includes("Excel") && !sk({ d: ["Excel"], a: [] }).includes("Excel"));
  ok("an added skill counts when its words are in the posting", sk({ d: [], a: [["Shipping and receiving", "Unload trucks"]] }).includes("Shipping and receiving"));
  ok("an added skill without its words is ignored", !sk({ d: [], a: [["Python", "python scripts"]] }).includes("Python"));
  ok("words found only under the benefits do not count", !sk({ d: [], a: [["Healthcare and clinical", "health care"]] }).includes("Healthcare and clinical"));
  ok("words found only in the job title prove nothing", !sk({ d: [], a: [["French", "Warehouse helper"]] }).includes("French"));
  ok("special characters in the words do no harm", Array.isArray(sk({ d: [], a: [["C and C++", "C++ (required)"]] })));
  const { chromium } = require("playwright"), PORT = 8000 + (process.pid % 900), srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800)); const b = await chromium.launch();
  try {
    const p = await b.newPage(), errs = []; p.on("pageerror", (e) => errs.push(String(e))); await p.goto(`http://127.0.0.1:${PORT}/index.html`);
    await p.waitForFunction(() => typeof DICT !== "undefined" && DICT && LIST_READY && CREDS && AI.strict && AI.bold && (typeof POST_READS === "undefined" || POST_READS), null, { timeout: 240000 });
    await p.evaluate((t) => { showPage("details"); $("paste").value = t; $("go").click(); }, "Alex Placeholder\n\nEXPERIENCE\nWarehouse Clerk   May 2023-Present\n• Prepared orders in Excel.\n\nEDUCATION\nBachelor of Commerce, 2022\n");
    await p.waitForFunction(() => CV && CV.base, null, { timeout: 60000 }); await p.waitForTimeout(1500);
    const g = await p.evaluate(async () => {
      let n = 0, bad = [], seen = 0, gem = 0, old = 0;
      const withCk = JOBS.filter((j) => j.ck).slice(0, 200), few = JOBS.filter((j) => j.id && j.dl > 800 && !j.ck).slice(0, 25);
      for (const j of withCk) {
        if (needsText(j)) await ensureText(j); if (!bodyOf(j)) continue; seen++;
        const m = mapData(j), tab = new Set(m.rows.filter((x) => x.kind === "skill").map((x) => x.n));
        if (m.rows.some((x) => x.e.gem)) gem++;
        for (const k of j.kw.filter((x) => x[1] === "s").map((x) => x.slice(3))) { n++; if (!tab.has(k)) { if (j.ck.a.some((x) => x[0] === k)) bad.push([j.id, k, "added to the score, not in the table"]); else old++; } }
        for (const x of m.rows) if (x.e.gem && x.counted && !j.kw.some((c) => c.slice(3) === x.n) && j.kw.length < 40) bad.push([j.id, x.n, "added to the table, not in the score"]);
        for (const d of j.ck.d) if (tab.has(d)) bad.push([j.id, d, "removed but shown"]);
      }
      for (const j of few.slice(0, 5)) { if (needsText(j)) await ensureText(j); const s = mapData(j).rows.find((x) => x.kind === "skill"); if (!s) continue; const c = Object.assign({}, j, { ck: { d: [s.n], a: [] }, _map: null, _st: null, kw: null }); if (ensureKw(c).includes("Rs|" + s.n) || mapData(c).rows.some((x) => x.kind === "skill" && x.n === s.n)) bad.push([j.id, s.n, "still there"]); }
      return { n, bad: bad.slice(0, 6), k: bad.length, seen, gem, old, stored: withCk.length };
    });
    ok("a check changes the score's list and the table together", g.k === 0, g);
    ok("other differences between the two stay under 0.5%", g.old <= g.n * 0.005, g);
    console.log(`  (${g.seen} checked postings compared, ${g.n} skills; ${g.gem} show a skill added by the check)`);
    ok("no page errors", errs.length === 0, errs);
  } finally { await b.close(); srv.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
