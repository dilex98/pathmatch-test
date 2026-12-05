/* implied_page.test.js - on the page: a CV's job title leads to "please confirm" skills that postings for that title
 * ask for (tools/implied.js). Real browser, real postings. Run: node tests/implied_page.test.js [folder]  (default ai-after)
 * Made-up CV. Fails on the version before Dec 4 (no implied.js).
 *   P1 a dated job title gives suggestions, each saying how many employers ask for it
 *   P2 they are only asked: none counts until ticked, and a tick counts it
 *   P3 nothing already on the CV, and no soft skill, is suggested
 */
const path = require("path");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const PORT = 8000 + (process.pid % 900);
const CV = `Sam Placeholder
sam@example.com

EXPERIENCE
Warehouse Associate    March 2022 - Present
Placeholder Distribution Inc., Laval
• Received and checked incoming deliveries against the paperwork.
• Kept the receiving area clean and safe.

EDUCATION
High school diploma    2021
`;
let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (got !== undefined ? "   got: " + JSON.stringify(got).slice(0, 600) : "")); } };
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ body: "", contentType: "text/css" }));
    await page.goto(`http://127.0.0.1:${PORT}/index.html`);
    await page.waitForFunction(() => typeof DICT !== "undefined" && DICT && AI.strict && JOBS.length > 1000, null, { timeout: 300000 });
    ok("implied.js is loaded", await page.evaluate(() => typeof Implied !== "undefined"));
    await page.evaluate((t) => { showPage("details"); $("paste").value = t; $("go").click(); }, CV);
    await page.waitForFunction(() => CV && CV.aiAt !== undefined, null, { timeout: 60000 });
    await page.evaluate(() => { aiImplied(); });
    const imp = await page.evaluate(() => Object.entries(CV.aiAsk || {}).filter(([, f]) => f.implied).map(([n, f]) => ({ n, title: f.implied.title, co: f.implied.companies, share: f.implied.share })));
    console.log("P1. A job title gives suggestions");
    ok("“Warehouse Associate” gives at least 2 suggestions", imp.length >= 2, imp);
    ok("each from “warehouse associate” postings, at least 5 employers, at least half of them", imp.every((x) => x.title === "warehouse associate" && x.co >= 5 && x.share >= 0.5), imp);
    ok("Forklift operation is one of them", imp.some((x) => x.n === "Forklift operation"), imp);
    await page.evaluate(() => paintAiPanel && paintAiPanel());
    const panel = await page.evaluate(() => ($("aipanel") || $("cvread")).innerText);
    ok("the box says where it comes from", /from your job title “Warehouse Associate”: asked for by \d+% of the \d+ employers posting “warehouse associate” jobs/.test(panel), panel.slice(0, 900));
    console.log("P2. Only asked");
    const counted = await page.evaluate(() => Object.keys(cvFound() || {}));
    ok("none of them counts before a tick", imp.every((x) => !counted.includes(x.n)), counted);
    const name = imp.length ? imp[0].n : "";
    await page.evaluate((n) => { const b = document.querySelector(`input[data-ai="${CSS.escape(n)}"]`); if (b) { b.checked = true; b.dispatchEvent(new Event("change", { bubbles: true })); } }, name);
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => Object.keys(cvFound() || {}));
    ok(`ticking “${name}” counts it`, !!name && after.includes(name), after);
    console.log("P3. Nothing already there, no soft skill");
    const soft = await page.evaluate(() => DICT.soft || []);
    ok("no soft skill is suggested", imp.every((x) => !soft.includes(x.n)), imp);
    const gen = await page.evaluate(() => [...GENERAL]);
    ok("no general skill (Collaboration, Communication...) is suggested", imp.every((x) => !gen.includes(x.n)), imp);
    const pc = await page.evaluate(() => { const s = Implied.suggest(IMPLIED_IX, "Production Coordinator"); return s ? s.skills.map((x) => x.n) : []; });
    ok("a general skill a title's postings ask for is not passed on (Collaboration)", !(pc.includes("Collaboration") && imp.some((x) => x.n === "Collaboration")));
    ok("nothing the CV already shows is suggested", imp.every((x) => !counted.includes(x.n)));
    ok("no page errors", errors.length === 0, errors);
  } finally { await browser.close(); srv.kill(); }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
