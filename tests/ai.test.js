/* ai.test.js - the AI skill reader on the test site, in a real browser (Chromium, desktop and phone size).
 * Run: node tests/ai.test.js [folder]       (default folder: ai-after; serves the folder on a local port)
 * The CV is made up (no real person). Checks that:
 *   1. the two readers load and the page has no errors;
 *   2. the AI finds skills in the CV's work lines that the dictionary did not, each with its line as proof;
 *   3. it reads nothing in the top (name, contact), education, languages or hobbies;
 *   4. those finds count (the CV holds more skills with the AI than without) and postings label them;
 *   5. a "please confirm" skill does not count until ticked, counts once ticked, and is marked "you confirmed";
 *   6. unticking removes it again; the box works on a phone-size screen.
 */
const path = require("path");
const { spawn } = require("child_process");
const { chromium, devices } = require("playwright");
const dir = path.join(__dirname, "..", process.argv[2] || "ai-after");
const PORT = 8000 + (process.pid % 900);

const CV = `Alex Sample
alex.sample@example.com · 514-555-0199 · Montreal, QC

SUMMARY
Operations analyst with five years in manufacturing and logistics.

EXPERIENCE
Operations Analyst, Northfield Plastics, 2021 - present
- Built weekly reports on scrap and downtime for the plant manager
- Ran root cause investigations on line stoppages and wrote the corrective action plans
- Negotiated freight rates with carriers and tracked on-time delivery of every shipment
- Reconciled supplier invoices against purchase orders and flagged the differences
- Trained new operators on lockout procedures and safe forklift operation
- Worked cross-functionally with maintenance and quality to drive change on the floor
- Automated operational workflows and tasks for the shipping team
- Analyzed, troubleshot, and debugged scanner issues while collaborating within a team
Logistics Coordinator, Rivera Foods, 2019 - 2021
- Scheduled inbound trucks and kept the warehouse slotting plan up to date
- Counted stock every month and fixed inventory discrepancies in the system

EDUCATION
Bachelor of Engineering, Industrial Engineering, Concordia University, 2019
- Courses in operations research and quality control

LANGUAGES
English and French, fluent in both

INTERESTS
Running marathons and teaching chess to kids at the community centre
`;

let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (got !== undefined ? "   got: " + JSON.stringify(got).slice(0, 500) : "")); } };

(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();
  try {
    for (const [label, opts] of [["desktop", { viewport: { width: 1280, height: 900 } }], ["phone", devices["iPhone 13"]]]) {
      console.log(`\n== ${label}`);
      const ctx = await browser.newContext(opts);
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_|net::/.test(m.text())) errors.push(m.text()); });
      const sent = [];
      /* the site downloads its fonts and its PDF/Word readers; nothing may carry CV text out */
      page.on("request", (r) => { const u = decodeURIComponent(r.url()); if (r.method() !== "GET" || /Northfield|freight|scanner|alex/i.test(u)) sent.push(r.method() + " " + r.url()); });
      await page.goto(`http://127.0.0.1:${PORT}/index.html`);
      await page.waitForFunction(() => typeof DICT !== "undefined" && DICT && typeof AI !== "undefined" && AI.strict && AI.bold, null, { timeout: 120000 });

      console.log("1. Loading");
      const sizes = await page.evaluate(() => ({ strict: AI.strict.size, bold: AI.bold && AI.bold.size }));
      ok(`both readers load (${sizes.strict} strict skills, ${sizes.bold} bold)`, sizes.strict > 100 && sizes.bold > 100, sizes);

      /* the score without the AI first: the same page with the readers switched off */
      await page.evaluate((cv) => { showPage("details"); $("paste").value = cv; }, CV);
      const off = await page.evaluate(async () => {
        const keep = AI; AI = { strict: null, bold: null }; AI_CACHE.clear();
        $("go").click(); await new Promise((r) => setTimeout(r, 2500));
        const skills = Object.keys(DICT.findCv(CV.raw)).length;
        AI = keep; AI_CACHE.clear();
        return { skills };
      });
      await page.evaluate(() => { showPage("details"); $("go").click(); });
      await page.waitForFunction(() => CV && CV.aiAt !== undefined, null, { timeout: 60000 });
      await page.waitForTimeout(2500);

      console.log("2. What the AI finds");
      const r = await page.evaluate(() => ({
        found: Object.fromEntries(Object.entries(CV.ai).map(([n, f]) => [n, f.line])),
        ask: Object.fromEntries(Object.entries(CV.aiAsk).map(([n, f]) => [n, f.line])),
        dict: Object.keys(DICT.findCv(CV.base)),
        all: Object.keys(DICT.findCv(CV.raw)),
        lines: aiLines(CV.base),
        panel: $("cvread").innerText,
      }));
      console.log("     AI-found:", JSON.stringify(r.found).slice(0, 900));
      console.log("     please confirm:", Object.keys(r.ask).join(", "));
      ok("the AI finds at least 2 skills the dictionary missed", Object.keys(r.found).length >= 2, r.found);
      ok("no AI find is a skill the dictionary already found", Object.keys(r.found).every((n) => !r.dict.includes(n)));
      ok("every AI find is read back by the matcher (it counts)", Object.keys(r.found).every((n) => r.all.includes(n)), r.all);
      ok("each AI find comes with a line of the CV", Object.values(r.found).every((l) => CV.includes(l)));
      ok("the page shows the AI box with its finds", /Skills our AI found in your own words/.test(r.panel) && Object.keys(r.found).every((n) => r.panel.includes(n)));
      ok(`the AI adds skills to the CV (${off.skills} without, ${r.all.length} with)`, r.all.length > off.skills, [off.skills, r.all.length]);

      console.log("3. What the AI does not read");
      const bad = r.lines.filter((l) => /alex|@|514-|Bachelor|Concordia|operations research|English and French|marathon|chess/i.test(l));
      ok("no name, contact, education, language or hobby line is read", bad.length === 0, bad);
      ok("the work lines are read", r.lines.some((l) => /freight rates/.test(l)) && r.lines.some((l) => /inventory discrepancies/.test(l)), r.lines);

      console.log("4. AI finds are labelled on the postings");
      const lab = await page.evaluate(() => { run(); return document.body.innerText.includes("AI-found in:") || document.body.innerHTML.includes("AI-found in:"); });
      ok("at least one posting marks a skill “AI-found in: …”", lab);

      console.log("5. A “please confirm” skill");
      const asks = Object.keys(r.ask);
      if (!asks.length) { ok("the bold reader asks about something on this CV", false, r.ask); }
      else {
        const n = asks[0];
        ok(`"${n}" does not count before it is ticked`, !r.all.includes(n));
        await page.evaluate(() => showPage("details"));
        const box = page.locator(`input[data-ai="${n}"]`);
        await box.scrollIntoViewIfNeeded();
        await box.check();
        await page.waitForTimeout(1500);
        const t = await page.evaluate((n) => ({ all: Object.keys(DICT.findCv(CV.raw)), xtra: XTRA.map((x) => x.k + ":" + x.t), lab: xWho(DICT.findCv(CV.raw)[n], n), still: !!document.querySelector(`input[data-ai="${n}"]:checked`) }), n);
        ok(`once ticked, "${n}" counts`, t.all.includes(n), t);
        ok("it is saved as a confirmed skill and labelled “you confirmed”", t.xtra.includes("conf:" + n) && t.lab === "you confirmed", t);
        ok("the box stays ticked after the page redraws", t.still);
        await page.locator(`input[data-ai="${n}"]`).uncheck();
        await page.waitForTimeout(1500);
        const u = await page.evaluate((n) => ({ all: Object.keys(DICT.findCv(CV.raw)), xtra: XTRA.length }), n);
        ok("unticking removes it again", !u.all.includes(n) && u.xtra === 0, u);
      }

      console.log("6. Privacy and errors");
      ok("nothing is sent: no upload, and no request carries CV text", sent.length === 0, sent);
      ok("no error on the page", errors.length === 0, errors);
      if (label === "phone") {
        const wide = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
        ok("no sideways scrolling on a phone", wide);
        await page.locator("#cvread").screenshot({ path: path.join(require("os").tmpdir(), "ai_phone.png") }).catch(() => {});
      } else {
        await page.locator("#cvread").screenshot({ path: path.join(require("os").tmpdir(), "ai_desktop.png") }).catch(() => {});
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    srv.kill();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
